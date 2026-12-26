import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { verifyNewDeviceProof, verifyRecoveryProof } from "../device-proof.js";
import { ApiError } from "../errors.js";
import { type Guard, Id, parse } from "../http.js";
import { GRANT_SECONDS } from "../object-store.js";

const Key = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const SealedKey = z.string().regex(/^[A-Za-z0-9_-]{40,1000}$/);
const SnapshotPath = z.object({ id: z.uuid(), snapshotId: z.uuid() });
const Descriptor = z.strictObject({
  object_id: z.uuid(),
  byte_length: z.number().int().min(1).max(10_485_760),
  ciphertext_sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
const RECEIPT = "snapshot_id, sequence, state";
const VAULT = `vault_id, subject_id, key_epoch, must_rotate, current_sequence, current_snapshot_id, quota_bytes::float8 as quota_bytes`;

/** How many new files one finalize call reads back and hashes. The phone calls again for more. */
const CHECKS_PER_CALL = 40;

interface StoredObject {
  object_id: string;
  storage_key: string;
  byte_length: number;
  ciphertext_sha256: string;
}

export function backupRoutes(app: FastifyInstance, guard: Guard) {
  const { db, objects } = guard.services;
  const on = () => guard.requireFlag("cloud_vault_backup");
  const store = () => {
    if (!objects) throw new ApiError("DEPENDENCY_UNAVAILABLE");
    return objects;
  };
  const expiry = () => new Date(Date.now() + GRANT_SECONDS * 1000).toISOString();

  // ------------------------------------------------------------ phones
  app.post("/v1/devices", async (request, reply) => {
    on();
    const body = parse(z.strictObject({ receiving_key: Key, signing_key: Key }), request.body);
    const proof = guard.proofHeader(request);
    await guard.useProof(await verifyNewDeviceProof(proof, body.signing_key, guard.proofContext(request)));
    const made = await guard.command(request, (q) =>
      q.one("select device_id, enrollment_state as state from hp.enroll_device($1, $2)", [body.receiving_key, body.signing_key]),
      { fresh: true });
    return reply.status(201).send(made);
  });

  app.post("/v1/devices/:id/approve", async (request, reply) => {
    on();
    const { id } = parse(Id, request.params);
    const body = parse(z.strictObject({ vault_id: z.uuid(), sealed_key: SealedKey }), request.body);
    await guard.deviceCommand(request, (q) => q.rows("select hp.approve_device($1, $2, $3)", [id, body.vault_id, body.sealed_key]));
    return reply.status(204).send();
  });

  app.post("/v1/devices/:id/recover", async (request, reply) => {
    on();
    const { id } = parse(Id, request.params);
    const body = parse(z.strictObject({ vault_id: z.uuid(), recovery_proof: z.string().max(2000) }), request.body);
    const me = await guard.principal(request, { fresh: true });
    // Slow on purpose. The words cannot be guessed, but nobody needs many tries.
    await guard.limit("recover", me, 10, 3600);
    const { key } = await db.asUser(me, (q) =>
      q.one<{ key: string | null }>("select hp.recovery_key_of($1) as key", [body.vault_id]));
    if (!key) throw new ApiError("FORBIDDEN");
    await guard.useProof(await verifyRecoveryProof(body.recovery_proof, key, { vaultId: body.vault_id, deviceId: id }));
    await guard.command(request, (q) => q.rows("select hp.recover_device($1, $2, $3)", [id, body.vault_id, key]), { fresh: true });
    return reply.status(204).send();
  });

  // ------------------------------------------------------------ vaults
  // The list needs only the account, so someone who lost every phone can find what to recover.
  app.get("/v1/vaults", (request) =>
    guard.read(request, async (q) => ({
      items: await q.rows(`select ${VAULT} from hp.vaults where status = 'active' order by created_at`),
    })));

  app.post("/v1/vaults", async (request, reply) => {
    on();
    const body = parse(z.strictObject({ vault_id: z.uuid(), subject_id: z.uuid(), recovery_key: Key, key_epoch: z.number().int().min(1).max(1000).default(1) }), request.body);
    const made = await guard.deviceCommand(request, (q) =>
      q.one(`select ${VAULT} from hp.create_vault($1, $2, $3, $4)`, [body.vault_id, body.subject_id, body.recovery_key, body.key_epoch]));
    return reply.status(201).send(made);
  });

  app.post("/v1/vaults/:id/rotate", (request) => {
    on();
    const { id } = parse(Id, request.params);
    const body = parse(z.strictObject({ key_epoch: z.number().int().min(2), recovery_key: Key }), request.body);
    return guard.deviceCommand(request, (q) =>
      q.one(`select ${VAULT} from hp.rotate_vault($1, $2, $3)`, [id, body.key_epoch, body.recovery_key]));
  });

  app.get("/v1/vaults/:id/key", (request) => {
    on();
    const { id } = parse(Id, request.params);
    return guard.deviceRead(request, (q) =>
      q.one("select epoch as key_epoch, wrapped_key as sealed_key from hp.vault_grants where vault_id = $1", [id]));
  });

  // --------------------------------------------------------- snapshots
  app.get("/v1/vaults/:id/snapshots", (request) => {
    on();
    const { id } = parse(Id, request.params);
    return guard.deviceRead(request, async (q) => {
      await q.one("select 1 from hp.vault_grants where vault_id = $1", [id]);
      return {
        items: await q.rows(
          `select ${RECEIPT}, parent_id, key_epoch, bytes::float8 as bytes, finalized_at from hp.snapshots
           where vault_id = $1 and state in ('finalized', 'conflict') order by finalized_at desc limit 100`, [id]),
        next_cursor: null,
      };
    });
  });

  app.post("/v1/vaults/:id/snapshots", async (request, reply) => {
    on();
    const { id } = parse(Id, request.params);
    const body = parse(z.strictObject({
      snapshot_id: z.uuid(), device_id: z.uuid(), expected_sequence: z.number().int().min(0) }), request.body);
    const made = await guard.deviceCommand(request, (q) =>
      q.one(`select ${RECEIPT} from hp.create_snapshot($1, $2, $3)`, [id, body.snapshot_id, body.expected_sequence]), body.device_id);
    return reply.status(201).send(made);
  });

  app.post("/v1/vaults/:id/snapshots/:snapshotId/upload-grants", async (request) => {
    on();
    const { id, snapshotId } = parse(SnapshotPath, request.params);
    const body = parse(z.strictObject({ objects: z.array(Descriptor).min(1).max(100) }), request.body);
    let missing: StoredObject[];
    try {
      missing = await guard.deviceCommand(request, (q) =>
        q.rows<StoredObject>("select * from hp.expect_objects($1, $2, $3)", [id, snapshotId, JSON.stringify(body.objects)]));
    } catch (error) {
      if ((error as { code?: string }).code !== "RATE_LIMITED" || error instanceof ApiError) throw error;
      throw new ApiError("CONFLICT", { message: "The backup space is full. Everything on this phone and every earlier backup is unchanged." });
    }
    // Links are made fresh each time and are never stored with the command.
    return {
      grants: await Promise.all(missing.map(async (o) => ({
        object_id: o.object_id, url: await store().uploadUrl(o.storage_key, o.byte_length), expires_at: expiry() }))),
    };
  });

  app.post("/v1/vaults/:id/snapshots/:snapshotId/finalize", async (request, reply) => {
    on();
    const { id, snapshotId } = parse(SnapshotPath, request.params);
    const body = parse(z.strictObject({
      expected_sequence: z.number().int().min(0), encrypted_manifest_object_id: z.uuid() }), request.body);

    // Reading the files back happens outside any transaction, so no lock is held for long.
    const device = await guard.device(request);
    const unchecked = await db.asUser(device.principal, (q) =>
      q.rows<StoredObject>("select * from hp.unchecked_objects($1, $2, $3)", [id, snapshotId, CHECKS_PER_CALL + 1]), device.id);
    for (const object of unchecked.slice(0, CHECKS_PER_CALL)) {
      const found = await store().inspect(object.storage_key, object.byte_length);
      if (!found) throw new ApiError("INTEGRITY_FAILURE");
      await db.asUser(device.principal, (q) =>
        q.rows("select hp.object_checked($1, $2, $3, $4, $5)", [id, snapshotId, object.object_id, found.sha256, found.byteLength]), device.id);
    }
    if (unchecked.length > CHECKS_PER_CALL) {
      return { snapshot_id: snapshotId, sequence: body.expected_sequence + 1, state: "uploading" };
    }
    const receipt = await guard.deviceCommand(request, (q) =>
      q.one<{ state: string }>(`select ${RECEIPT} from hp.finalize_snapshot($1, $2, $3, $4)`,
        [id, snapshotId, body.expected_sequence, body.encrypted_manifest_object_id]), undefined, device);
    if (receipt.state === "conflict") {
      return reply.status(409).send({
        code: "CONFLICT", request_id: request.id,
        message: "Another phone saved a newer backup first. Both copies are kept.",
      });
    }
    return receipt;
  });

  app.post("/v1/vaults/:id/snapshots/:snapshotId/download-grants", async (request) => {
    on();
    const { id, snapshotId } = parse(SnapshotPath, request.params);
    const files = await guard.deviceRead(request, (q) =>
      q.rows<StoredObject & { is_manifest: boolean }>("select * from hp.readable_objects($1, $2)", [id, snapshotId]));
    return {
      grants: await Promise.all(files.map(async (o) => ({
        object_id: o.object_id, url: await store().downloadUrl(o.storage_key), expires_at: expiry(),
        byte_length: o.byte_length, ciphertext_sha256: o.ciphertext_sha256, is_manifest: o.is_manifest }))),
    };
  });

  // --------------------------------------------------------- adulthood
  app.get("/v1/transitions", (request) =>
    guard.read(request, async (q) => ({
      items: await q.rows("select id, subject_id, state, updated_at, hp.is_taking_over(id) as you_take_over, hp.vault_to_take_over(id) as vault_to_take_over from hp.transitions order by updated_at desc limit 50"),
    })));

  app.post("/v1/vaults/:id/transfer/offer", async (request, reply) => {
    on();
    const { id } = parse(Id, request.params);
    const body = parse(z.strictObject({ recipient_device_id: z.uuid(), sealed_key: SealedKey }), request.body);
    await guard.deviceCommand(request, (q) =>
      q.rows("select hp.offer_vault_transfer($1, $2, $3)", [id, body.recipient_device_id, body.sealed_key]));
    return reply.status(204).send();
  });

  app.post("/v1/vaults/:id/transfer/accept", async (request, reply) => {
    on();
    const { id } = parse(Id, request.params);
    await guard.deviceCommand(request, (q) => q.rows("select hp.accept_vault_transfer($1)", [id]));
    return reply.status(204).send();
  });

  app.post("/v1/transitions/:id/dispute", async (request, reply) => {
    const { id } = parse(Id, request.params);
    await guard.command(request, async (q) => {
      const { subject_id } = await q.one<{ subject_id: string }>("select subject_id from hp.transitions where id = $1", [id]);
      await q.rows("select hp.dispute_transition($1)", [subject_id]);
    });
    return reply.status(204).send();
  });

  // -------------------------------------------------------- delegation
  app.get("/v1/delegations", (request: FastifyRequest) =>
    guard.read(request, async (q) => ({
      items: await q.rows(
        // Which application it is stays with the person whose application it is.
        `select id, scope, state, expires_at, principal_id = hp.principal_id() as you_gave_it,
           case when principal_id = hp.principal_id() then resource_id end as application_id
         from hp.delegations order by created_at desc limit 100`),
      progress: await q.rows("select delegation_id, application_state from hp.delegated_progress()"),
    })));

  app.post("/v1/delegations", async (request, reply) => {
    guard.requireFlag("partner_applications");
    const body = parse(z.strictObject({
      delegate_id: z.uuid(), application_id: z.uuid(), days: z.number().int().min(1).max(180) }), request.body);
    const made = await guard.command(request, (q) =>
      q.one("select hp.invite_delegate($1, 'application_progress', $2, $3) as id", [body.delegate_id, body.application_id, body.days]));
    return reply.status(201).send(made);
  });

  app.post("/v1/delegations/:id/answer", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const { accept } = parse(z.strictObject({ accept: z.boolean() }), request.body);
    await guard.command(request, (q) => q.rows("select hp.answer_delegation($1, $2)", [id, accept]));
    return reply.status(204).send();
  });
}
