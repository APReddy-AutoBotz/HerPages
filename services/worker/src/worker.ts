import type { ServiceDatabase } from "@herpages/service-db";

/** Removes a sign-in at the sign-in provider. Asking twice has to be harmless. */
export interface SignInDirectory {
  remove(authUserId: string): Promise<void>;
}

/** Hands a notification to a push service. Resolving means "accepted", never "delivered". */
export interface PushTransport {
  send(token: string, message: { title: string; body: string }): Promise<void>;
}

/** Private storage for encrypted backups. Removing something already gone has to be harmless. */
export interface FileStore {
  remove(key: string): Promise<void>;
}

export interface WorkerServices {
  db: ServiceDatabase;
  signIns: SignInDirectory;
  /** Without one, notifications stay queued until they lapse. Nothing pretends to send. */
  push: { transport: PushTransport; openToken: (sealed: Buffer) => string } | null;
  /** Without storage there is nothing to erase; requests stay listed until there is. */
  files: FileStore | null;
  log: (line: { event: string; [detail: string]: string | number }) => void;
}

const TIDY_EVERY_MS = 10 * 60_000;

/** The only words that can appear on a locked screen. */
export const NOTIFICATION = { title: "HerPages", body: "There is an update for you. Open the app to see it." } as const;

interface ClaimedEvent {
  event_id: string;
  event_type: string;
  resource_ref: string;
  attempts: number;
  lease_token: string;
}

class HandlerError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export class Worker {
  readonly #services: WorkerServices;
  #tidiedAt = 0;

  constructor(services: WorkerServices) {
    this.#services = services;
  }

  /** One pass. Returns how much was done, so the caller knows whether to rest. */
  async runOnce(): Promise<number> {
    const { db } = this.#services;
    // First, so a missed check-in never waits behind a failure in other work.
    await db.asWorker((q) => q.rows("select hp.run_safety_work()"));
    await db.asWorker((q) => q.rows("select hp.run_due_work()"));
    const events = await db.asWorker((q) =>
      q.rows<ClaimedEvent>("select * from hp.claim_events(20, 120)"));
    for (const event of events) await this.#handle(event);
    const sent = await this.#sendNotifications();
    await db.asWorker((q) => q.rows("select hp.begin_due_transitions()"));
    if (Date.now() - this.#tidiedAt > TIDY_EVERY_MS) {
      this.#tidiedAt = Date.now();
      await db.asWorker((q) => q.rows("select hp.tidy_backups()"));
      await db.asWorker((q) => q.rows("select hp.run_community_work(), hp.run_plan_work(), hp.run_activity_work()"));
    }
    return events.length + sent + (await this.#eraseFiles());
  }

  async #handle(event: ClaimedEvent): Promise<void> {
    const { db, log } = this.#services;
    const id = event.resource_ref.slice(event.resource_ref.indexOf(":") + 1);
    try {
      switch (event.event_type) {
        case "deletion.requested":
          await this.#delete(id);
          break;
        case "consent.withdrawn":
          // Dependent records closed with the withdrawal itself; this stops queued messages.
          await db.asWorker((q) => q.rows("select hp.cancel_notifications_for($1)", [id]));
          break;
        default:
          // The state change already took effect. The event is there for later features.
          break;
      }
      await db.asWorker((q) => q.rows("select hp.finish_event($1, $2)", [event.event_id, event.lease_token]));
    } catch (error) {
      const code = error instanceof HandlerError ? error.code : "UNEXPECTED";
      const [row] = await db.asWorker((q) =>
        q.rows<{ state: string | null }>("select hp.fail_event($1, $2, $3) as state", [event.event_id, event.lease_token, code]));
      log({ event: "job_failed", type: event.event_type, code, attempt: event.attempts, state: row?.state ?? "lost_lease" });
    }
  }

  async #delete(requestId: string): Promise<void> {
    const { db, signIns } = this.#services;
    // The sign-in goes first. If that fails the job is retried and the account stays closed.
    const [found] = await db.asWorker((q) =>
      q.rows<{ auth_user: string | null }>("select hp.deletion_sign_in($1) as auth_user", [requestId]));
    if (found?.auth_user) {
      try {
        await signIns.remove(found.auth_user);
      } catch {
        throw new HandlerError("SIGN_IN_PROVIDER");
      }
    }
    const [result] = await db.asWorker((q) =>
      q.rows<{ outcome: string }>("select hp.process_deletion($1) as outcome", [requestId]));
    // "held" is a finished state for this event: lifting the hold queues a new one.
    if (result?.outcome === "failed") throw new HandlerError("UNSUPPORTED_SCOPE");
  }

  /** The list forgets a file only after storage confirmed it is gone. */
  async #eraseFiles(): Promise<number> {
    const { db, files, log } = this.#services;
    if (!files) return 0;
    const next = await db.asWorker((q) => q.rows<{ storage_key: string }>("select * from hp.next_erasures(100)"));
    let erased = 0;
    for (const { storage_key } of next) {
      try {
        await files.remove(storage_key);
      } catch {
        // Storage is probably down for all of them. They are tried again on the next pass.
        log({ event: "erase_failed", waiting: next.length - erased });
        break;
      }
      await db.asWorker((q) => q.rows("select hp.erased($1)", [storage_key]));
      erased += 1;
    }
    return erased;
  }

  async #sendNotifications(): Promise<number> {
    const { db, push, log } = this.#services;
    if (!push) return 0;
    let sent = 0;
    for (; sent < 100; sent++) {
      const [next] = await db.asWorker((q) =>
        q.rows<{ id: string; encrypted_token: Buffer }>("select id, encrypted_token from hp.next_notification()"));
      if (!next) break;
      try {
        await push.transport.send(push.openToken(next.encrypted_token), NOTIFICATION);
        await db.asWorker((q) => q.rows("select hp.notification_accepted($1)", [next.id]));
      } catch {
        log({ event: "push_failed" });
      }
    }
    return sent;
  }

  async health() {
    const [row] = await this.#services.db.asWorker((q) =>
      q.rows<{ health: { waiting: number; dead: number; oldest_waiting_seconds: number } }>("select hp.queue_health() as health"));
    return row!.health;
  }
}
