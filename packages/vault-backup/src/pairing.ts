import { toBase64Url } from "@herpages/vault-archive";
import { hexToBytes, KEY_LENGTH, type AeadProvider } from "@herpages/vault-native/crypto";
import { AEAD_AES_256_GCM, KDF_HKDF_SHA256, KEM_DHKEM_X25519_HKDF_SHA256 } from "@panva/hpke-noble";
import { CipherSuite } from "hpke";
import { fromBase64Url, publicKeysOf, type PhoneKeys } from "./phone.js";

/**
 * Passing the vault key from one phone to another with standard HPKE (RFC 9180) in PSK mode.
 *
 * The new phone shows a code. It holds that phone's receiving key and a random secret, and
 * the trusted phone reads it straight from the screen. The service never sees the secret, so:
 *  - it cannot swap in a key of its own, because the key comes from the screen;
 *  - it cannot hand the new phone a vault key it invented, because sealing needs the secret.
 */
const suite = new CipherSuite(KEM_DHKEM_X25519_HKDF_SHA256, KDF_HKDF_SHA256, AEAD_AES_256_GCM);
const PREFIX = "HP1";
const ENC_LENGTH = 32;
const utf8 = (text: string) => new TextEncoder().encode(text);

export interface Pairing {
  deviceId: string;
  receivingKey: string;
  secret: string;
}

export interface SealedFor {
  vaultId: string;
  keyEpoch: number;
}

const contextOf = (pairing: Pairing, sealed: SealedFor) => ({
  info: utf8(`herpages/vault-key/v1|${sealed.vaultId}|${sealed.keyEpoch}|${pairing.deviceId}`),
  psk: fromBase64Url(pairing.secret),
  pskId: utf8(pairing.deviceId),
});

export async function createPairing(deviceId: string, keys: PhoneKeys, aead: AeadProvider): Promise<Pairing> {
  return { deviceId, receivingKey: publicKeysOf(keys).receivingKey, secret: toBase64Url(await aead.randomBytes(KEY_LENGTH)) };
}

/** The text inside the QR code. Shown for a few minutes, never stored or sent. */
export const pairingToCode = (pairing: Pairing) =>
  [PREFIX, pairing.deviceId, pairing.receivingKey, pairing.secret].join(".");

export function pairingFromCode(code: string): Pairing | null {
  const [prefix, deviceId, receivingKey, secret, ...rest] = code.trim().split(".");
  const key = /^[A-Za-z0-9_-]{43}$/;
  if (prefix !== PREFIX || rest.length > 0 || !deviceId || !/^[0-9a-f-]{36}$/.test(deviceId) || !receivingKey || !key.test(receivingKey) || !secret || !key.test(secret)) return null;
  return { deviceId, receivingKey, secret };
}

export async function sealVaultKey(pairing: Pairing, rootKey: Uint8Array, sealed: SealedFor): Promise<string> {
  if (rootKey.length !== KEY_LENGTH) throw new Error("A vault key is 32 bytes");
  const recipient = await suite.DeserializePublicKey(fromBase64Url(pairing.receivingKey));
  const { encapsulatedSecret, ciphertext } = await suite.Seal(recipient, rootKey, contextOf(pairing, sealed));
  const out = new Uint8Array(encapsulatedSecret.length + ciphertext.length);
  out.set(encapsulatedSecret);
  out.set(ciphertext, encapsulatedSecret.length);
  return toBase64Url(out);
}

/** Throws unless this was sealed for this phone, vault and epoch by someone who saw the code. */
export async function openVaultKey(sealedKey: string, pairing: Pairing, keys: PhoneKeys, sealed: SealedFor): Promise<Uint8Array> {
  const bytes = fromBase64Url(sealedKey);
  const own = await suite.DeserializePrivateKey(hexToBytes(keys.receivingSecretHex));
  const rootKey = await suite.Open(own, bytes.slice(0, ENC_LENGTH), bytes.slice(ENC_LENGTH), contextOf(pairing, sealed));
  if (rootKey.length !== KEY_LENGTH) throw new Error("Unexpected key length");
  return rootKey;
}
