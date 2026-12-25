/**
 * Encryption, envelopes and recovery without the native database or key store,
 * so archive code and the browser demo cannot pull those in by accident.
 */
export type { AeadProvider, AeadResult } from "./crypto/aead.js";
export { encodeAad, bytesToHex, hexToBytes, bytesToBase64, base64ToBytes, CRYPTO_PROFILE, FORMAT_VERSION, NONCE_LENGTH, KEY_LENGTH } from "./crypto/aead.js";
export { ExpoCryptoAeadProvider } from "./crypto/expo-crypto-aead.js";
export { NonceGenerator } from "./crypto/nonce.js";
export { buildEnvelope, parseEnvelope, verifyEnvelopeDigest, verifyEnvelopeAad } from "./crypto/envelope.js";
export type { EnvelopeParams, ParsedEnvelope } from "./crypto/envelope.js";
export { RecoveryProviderImpl } from "./recovery/recovery-provider.js";
export type { RecoveryPackage } from "./recovery/recovery-provider.js";
