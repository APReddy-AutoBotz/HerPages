/**
 * @herpages/vault-native — PROVISIONAL native vault implementation.
 * Independent review and real-device verification remain required before G2.
 */

export * from "./portable-crypto.js";
export { SecureStoreAdapter, SecureStoreUnavailableError } from "./keystore/secure-keystore.js";
export { SqlCipherAdapter, SqlCipherUnavailableError } from "./database/sqlcipher-adapter.js";
export { KeyRotationStateMachine } from "./rotation/key-rotation.js";
export type { KeyEpoch, RotationState, RotationStatus } from "./rotation/key-rotation.js";

// Test doubles are deliberately NOT exported from the package root. Tests import
// their internal paths directly so production code cannot select them accidentally.
