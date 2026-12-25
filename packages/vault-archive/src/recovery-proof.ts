import { ed25519 } from "@noble/curves/ed25519.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToBase64, bytesToHex } from "@herpages/vault-native/crypto";

/**
 * A signing key derived from the recovery words with HKDF-SHA256. The service stores only
 * its public half. Someone with the words can then prove it for one phone and one vault
 * without the words, or anything that could open the vault, leaving the phone.
 */
const INFO = "herpages/recovery-proof/v1";

const signingSeed = (secret: Uint8Array) => hkdf(sha256, secret, undefined, new TextEncoder().encode(INFO), 32);

export const toBase64Url = (bytes: Uint8Array) =>
  bytesToBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

export function recoveryKeyOf(secret: Uint8Array): string {
  const seed = signingSeed(secret);
  try {
    return toBase64Url(ed25519.getPublicKey(seed));
  } finally {
    seed.fill(0);
  }
}

const part = (value: object) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));

/** A compact EdDSA JSON Web Signature (RFC 7515, RFC 8037). */
export function signCompact(seed: Uint8Array, header: object, payload: object): string {
  const body = `${part({ alg: "EdDSA", ...header })}.${part(payload)}`;
  return `${body}.${toBase64Url(ed25519.sign(new TextEncoder().encode(body), seed))}`;
}

export function signRecoveryProof(
  secret: Uint8Array,
  subject: { vaultId: string; deviceId: string; proofId: Uint8Array; now: Date },
): string {
  const seed = signingSeed(secret);
  try {
    return signCompact(seed, { typ: "hp-recovery+jwt" }, {
      aud: subject.vaultId, sub: subject.deviceId, jti: bytesToHex(subject.proofId), iat: Math.floor(subject.now.getTime() / 1000),
    });
  } finally {
    seed.fill(0);
  }
}
