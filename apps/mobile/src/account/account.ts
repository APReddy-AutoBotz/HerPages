import { ArchiveError, getRecovery, type PhotoFiles } from "@herpages/vault-archive";
import { Account, type AccountKeeper, type AccountRecord, backUp, type BackupResult, getBackupState, ServiceRefusal, SignInProblem } from "@herpages/vault-backup";
import type { VaultStore } from "@herpages/vault-core";
import { copy } from "@/copy";
import { deps } from "@/vault/vault-provider";
import { serviceSettings } from "./settings";

const RECORD = "account";
/** Set when somebody else knows the recovery words of her Pages. Today asks for new ones until they are newer than this. */
export const NEW_WORDS_SINCE = "new_words_since";
const wait = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/** The sign-in lives in the encrypted notebook, so it is locked and deleted together with it. */
export const vaultKeeper = (store: VaultStore): AccountKeeper => ({
  read: () => store.getMeta<AccountRecord>(RECORD),
  write: (record) => store.setMeta(RECORD, record),
});

/** On a new phone there is no notebook yet, so the sign-in waits in memory. */
export function memoryKeeper(): AccountKeeper {
  let kept: AccountRecord | null = null;
  return { read: async () => kept, write: async (record) => { kept = record; } };
}

export function accountWith(keeper: AccountKeeper): Account {
  if (!serviceSettings) throw new Error("This app has no service to connect to");
  return new Account({ settings: serviceSettings, keeper, aead: deps.aead, now: deps.now, wait });
}

const accounts = new WeakMap<VaultStore, Account>();
/** One per notebook, so that two screens never renew the same sign-in at once. */
export function accountFor(store: VaultStore): Account {
  const known = accounts.get(store) ?? accountWith(vaultKeeper(store));
  accounts.set(store, known);
  return known;
}

export function accountProblem(error: unknown): { code: string; message: string } {
  const t = copy.account;
  if (error instanceof SignInProblem) return { code: error.code, message: t.signIns[error.code] };
  if (error instanceof ArchiveError) return { code: error.problem, message: copy.openCopy.problems[error.problem] };
  const code = error instanceof ServiceRefusal ? error.code : error instanceof Error ? error.name : "other";
  return { code, message: code in t.problems ? t.problems[code as keyof typeof t.problems] : t.problems.other };
}

const running = new WeakMap<VaultStore, Promise<BackupResult>>();
/** One backup of a notebook at a time, whoever asks. A child's is saved with her guardian's `account`. */
export function saveBackup(store: VaultStore, photos: PhotoFiles, { account = accountFor(store), ...options }: { afterOtherPhone?: boolean; account?: Account } = {}): Promise<BackupResult> {
  const already = running.get(store);
  if (already) return already;
  const next = (async () => {
    const deviceId = (await account.record())?.phone?.deviceId;
    if (!deviceId) throw new ServiceRefusal("UNAUTHENTICATED", "Sign in to continue.");
    return backUp(store, photos, await account.service(), deps, deviceId, options);
  })().finally(() => running.delete(store));
  running.set(store, next);
  return next;
}

const DAY_MS = 24 * 60 * 60_000;
/** Backup was turned on here, she is signed in, and the last one is a day old. */
export async function backupIsDue(store: VaultStore, account = accountFor(store)): Promise<boolean> {
  if (!serviceSettings || !(await store.getSetting<boolean>("daily_backup"))) return false;
  if (!(await account.record())?.tokens || !(await getRecovery(store))) return false;
  const last = await getBackupState(store);
  return !last || deps.now().getTime() - new Date(last.savedAt).getTime() > DAY_MS;
}

/** The fingerprint of the words on the screen, to compare with what the service expects. */
export async function noticeFingerprint(notice: readonly string[]): Promise<string> {
  const hash = await deps.aead.sha256(new TextEncoder().encode(notice.join("\n")));
  return [...hash].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
