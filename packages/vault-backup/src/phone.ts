import { recoveryKeyOf, signCompact, toBase64Url } from "@herpages/vault-archive";
import { base64ToBytes, bytesToHex, hexToBytes, KEY_LENGTH, type AeadProvider } from "@herpages/vault-native/crypto";
import { ed25519, x25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";

export { recoveryKeyOf };

export function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error("Not base64url");
  return base64ToBytes(text.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(text.length / 4) * 4, "="));
}

/** Two separate keys that belong to one phone. Kept inside the encrypted vault or key store. */
export interface PhoneKeys {
  /** Receives a vault key from another phone (X25519). */
  receivingSecretHex: string;
  /** Proves which phone sent a request (Ed25519). */
  signingSeedHex: string;
}

export async function createPhoneKeys(aead: AeadProvider): Promise<PhoneKeys> {
  return {
    receivingSecretHex: bytesToHex(await aead.randomBytes(KEY_LENGTH)),
    signingSeedHex: bytesToHex(await aead.randomBytes(KEY_LENGTH)),
  };
}

export const publicKeysOf = (keys: PhoneKeys) => ({
  receivingKey: toBase64Url(x25519.getPublicKey(hexToBytes(keys.receivingSecretHex))),
  signingKey: toBase64Url(ed25519.getPublicKey(hexToBytes(keys.signingSeedHex))),
});

/** A one-time signed statement for one request, in the format of RFC 9449 (DPoP). */
export async function signRequest(
  keys: PhoneKeys,
  aead: AeadProvider,
  request: { method: string; url: string; accessToken: string; now: Date },
): Promise<string> {
  return signCompact(
    hexToBytes(keys.signingSeedHex),
    { typ: "dpop+jwt", jwk: { kty: "OKP", crv: "Ed25519", x: publicKeysOf(keys).signingKey } },
    {
      jti: bytesToHex(await aead.randomBytes(16)),
      htm: request.method,
      htu: request.url.split("?")[0],
      iat: Math.floor(request.now.getTime() / 1000),
      ath: toBase64Url(sha256(new TextEncoder().encode(request.accessToken))),
    },
  );
}
