import { getRecovery, rootKeyOf, signRecoveryProof, wordsToSecret } from "@herpages/vault-archive";
import type { VaultStore } from "@herpages/vault-core";
import type { AeadProvider } from "@herpages/vault-native/crypto";
import { openVaultKey, type Pairing, sealVaultKey } from "./pairing.js";
import { type PhoneKeys, publicKeysOf } from "./phone.js";
import type { BackupService } from "./service.js";

export interface EnrolledPhone {
  device_id: string;
  /** `pending` until another phone approves it or the recovery words are proved. */
  state: "active" | "pending";
}

export async function enrollPhone(keys: PhoneKeys, service: BackupService): Promise<EnrolledPhone> {
  const { receivingKey, signingKey } = publicKeysOf(keys);
  return service.call({ method: "POST", path: "/v1/devices", body: { receiving_key: receivingKey, signing_key: signingKey } });
}

/** On the trusted phone, after reading the code from the new phone's screen. */
export async function approvePhone(store: VaultStore, pairing: Pairing, service: BackupService): Promise<void> {
  const { vaultId, sealedKey } = await sealFor(store, pairing);
  await service.call({ method: "POST", path: `/v1/devices/${pairing.deviceId}/approve`, body: { vault_id: vaultId, sealed_key: sealedKey } });
}

/** On the guardian's phone: offers a child's vault to that child, now a confirmed adult. */
export async function offerTransfer(store: VaultStore, pairing: Pairing, service: BackupService): Promise<void> {
  const { vaultId, sealedKey } = await sealFor(store, pairing);
  await service.call({ method: "POST", path: `/v1/vaults/${vaultId}/transfer/offer`, body: { recipient_device_id: pairing.deviceId, sealed_key: sealedKey } });
}

/** On the new phone, once approved. Fails if the key was not sealed by whoever saw the code. */
export async function receiveVaultKey(vaultId: string, pairing: Pairing, keys: PhoneKeys, service: BackupService): Promise<Uint8Array> {
  const grant = await service.call<{ key_epoch: number; sealed_key: string | null }>({ method: "GET", path: `/v1/vaults/${vaultId}/key` });
  if (!grant.sealed_key) throw new Error("No key was passed to this phone");
  return openVaultKey(grant.sealed_key, pairing, keys, { vaultId, keyEpoch: grant.key_epoch });
}

/** On a new phone when no other phone is left: proves the words without sending them. */
export async function recoverWithWords(
  typed: string, vaultId: string, deviceId: string, service: BackupService, deps: { aead: AeadProvider; now: () => Date },
): Promise<boolean> {
  const words = wordsToSecret(typed);
  if (!("secret" in words)) return false;
  const recovery_proof = signRecoveryProof(words.secret, { vaultId, deviceId, proofId: await deps.aead.randomBytes(16), now: deps.now() });
  words.secret.fill(0);
  await service.call({ method: "POST", path: `/v1/devices/${deviceId}/recover`, signed: false, body: { vault_id: vaultId, recovery_proof } });
  return true;
}

async function sealFor(store: VaultStore, pairing: Pairing) {
  const recovery = await getRecovery(store);
  if (!recovery) throw new Error("This phone has no vault key to pass on");
  const rootKey = rootKeyOf(recovery);
  try {
    return { vaultId: recovery.vaultId, sealedKey: await sealVaultKey(pairing, rootKey, { vaultId: recovery.vaultId, keyEpoch: recovery.epoch }) };
  } finally {
    rootKey.fill(0);
  }
}
