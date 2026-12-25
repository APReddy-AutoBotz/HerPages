import type { VaultEnvelope } from "@herpages/contracts";
import { bytesToHex, hexToBytes, KEY_LENGTH, RecoveryProviderImpl, type AeadProvider } from "@herpages/vault-native/crypto";
import type { VaultStore } from "@herpages/vault-core";
import { recoveryKeyOf } from "./recovery-proof.js";
import { secretToWords } from "./recovery-words.js";

const META_KEY = "recovery";

/** Kept inside the encrypted vault. The words themselves are never stored anywhere. */
export interface RecoveryRecord {
  vaultId: string;
  epoch: number;
  rootKeyHex: string;
  /** The root key locked with the recovery words. Travels with every archive. */
  package: VaultEnvelope;
  /** Public half of the key that proves someone has the words. Safe to share. */
  recoveryKey: string;
  /** When the person last proved they have the words. */
  provedAt: string;
}

export interface PendingRecovery {
  words: string[];
  /** Positions, from 1, of the words to ask for. */
  ask: number[];
  record: Omit<RecoveryRecord, "provedAt">;
}

export async function getRecovery(store: VaultStore): Promise<RecoveryRecord | null> {
  return store.getMeta<RecoveryRecord>(META_KEY);
}

/** Nothing is saved until `confirmRecovery` proves the words were written down. */
export async function beginRecovery(store: VaultStore, aead: AeadProvider, newId: () => string): Promise<PendingRecovery> {
  const current = await getRecovery(store);
  const vaultId = current?.vaultId ?? newId();
  const epoch = (current?.epoch ?? 0) + 1;
  const [secret, rootKey] = [await aead.randomBytes(KEY_LENGTH), await aead.randomBytes(KEY_LENGTH)];
  try {
    const { envelope } = await new RecoveryProviderImpl(aead, vaultId).createPackage(rootKey, secret, epoch, newId());
    const words = secretToWords(secret);
    return { words, ask: await pickPositions(aead, words.length, 3), record: { vaultId, epoch, rootKeyHex: bytesToHex(rootKey), package: envelope, recoveryKey: recoveryKeyOf(secret) } };
  } finally {
    secret.fill(0);
    rootKey.fill(0);
  }
}

export async function confirmRecovery(store: VaultStore, pending: PendingRecovery, answers: string[], now: Date): Promise<boolean> {
  const right = pending.ask.every((position, i) => answers[i]?.trim().toLowerCase() === pending.words[position - 1]);
  if (right) await saveRecovery(store, { ...pending.record, provedAt: now.toISOString() });
  return right;
}

export async function saveRecovery(store: VaultStore, record: RecoveryRecord): Promise<void> {
  await store.setMeta(META_KEY, record);
}

export async function unlockRootKey(aead: AeadProvider, envelope: VaultEnvelope, secret: Uint8Array): Promise<Uint8Array> {
  const provider = new RecoveryProviderImpl(aead, envelope.vault_id);
  provider.setStoredPackage({ envelope });
  await provider.restoreFromRecovery(bytesToHex(secret));
  const root = provider.getRecoveredRootKey();
  if (!root) throw new Error("No root key recovered");
  return root;
}

export const rootKeyOf = (record: RecoveryRecord) => hexToBytes(record.rootKeyHex);

async function pickPositions(aead: AeadProvider, total: number, count: number): Promise<number[]> {
  const chosen = new Set<number>();
  // Bytes at or above the largest multiple are skipped so every position is equally likely.
  const limit = 256 - (256 % total);
  while (chosen.size < count) {
    for (const byte of await aead.randomBytes(16)) if (byte < limit && chosen.size < count) chosen.add((byte % total) + 1);
  }
  return [...chosen].sort((a, b) => a - b);
}
