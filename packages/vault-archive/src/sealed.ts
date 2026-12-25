import type { VaultEnvelope } from "@herpages/contracts";
import { base64ToBytes, buildEnvelope, encodeAad, FORMAT_VERSION, parseEnvelope, verifyEnvelopeAad, verifyEnvelopeDigest, type AeadProvider } from "@herpages/vault-native/crypto";

export interface SealContext {
  vaultId: string;
  objectId: string;
  keyEpoch: number;
  purpose: string;
}

/** Encrypts bytes and binds them to one vault, object, key epoch and purpose. */
export async function seal(aead: AeadProvider, key: Uint8Array, plaintext: Uint8Array, context: SealContext): Promise<VaultEnvelope> {
  const result = await aead.encrypt(key, plaintext, encodeAad({ ...context, formatVersion: FORMAT_VERSION }));
  return buildEnvelope(context, result, aead);
}

export async function unseal(aead: AeadProvider, key: Uint8Array, envelope: VaultEnvelope, context: Omit<SealContext, "objectId">): Promise<Uint8Array> {
  const bound = envelope.vault_id === context.vaultId && envelope.key_epoch === context.keyEpoch && verifyEnvelopeAad(envelope, context.purpose);
  if (!bound || !(await verifyEnvelopeDigest(envelope, aead))) throw new Error("Sealed object does not belong here");
  const { ciphertext, nonce, aad, tag } = parseEnvelope(envelope);
  return aead.decrypt(key, ciphertext, nonce, aad, tag);
}

/** The purpose is the last length-prefixed field of the authenticated data. */
export function purposeOf(envelope: VaultEnvelope): string {
  const aad = base64ToBytes(envelope.aad_b64);
  let offset = 0;
  let last = new Uint8Array();
  while (offset + 2 <= aad.length) {
    const length = (aad[offset]! << 8) | aad[offset + 1]!;
    last = aad.slice(offset + 2, offset + 2 + length);
    offset += 2 + length;
  }
  return new TextDecoder().decode(last);
}
