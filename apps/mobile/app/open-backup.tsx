import { listBackups, recoverWithWords, restoreBackup, ServiceRefusal } from "@herpages/vault-backup";
import { useState } from "react";
import { accountProblem, accountWith, memoryKeeper, vaultKeeper } from "@/account/account";
import { serviceSettings } from "@/account/settings";
import { SignInForm } from "@/account/sign-in-form";
import { PairingCode } from "@/account/pairing-code";
import { WordsForm } from "@/account/words-form";
import { copy } from "@/copy";
import { Group, Loading, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { deps, useVault } from "@/vault/vault-provider";

const t = copy.openBackup;

/** A new phone: sign in, prove the words, and everything comes back. */
export default function OpenBackup() {
  return serviceSettings ? <Steps /> : <Screen back title={t.title}><Txt>{copy.privacy.backupOff}</Txt></Screen>;
}

function Steps() {
  const { bringBack, storageKind } = useVault();
  const [account] = useState(() => accountWith(memoryKeeper()));
  const [vault, setVault] = useState<{ vault_id: string; current_sequence: number } | "loading" | "none" | null>(null);
  const [way, setWay] = useState<"ask" | "phone" | "words">("ask");
  const [otherPhone, setOtherPhone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const look = async () => {
    setVault("loading");
    try {
      const { vaults, phones } = await account.overview();
      // Without another phone the words are the only way.
      const another = phones.some((phone) => phone.state === "active");
      setOtherPhone(another);
      setWay(another ? "ask" : "words");
      setVault(vaults.find((v) => v.current_sequence > 0) ?? "none");
    } catch (problem) {
      setError(accountProblem(problem).message);
      setVault(null);
    }
  };
  const openWithWords = async (words: string) => {
    if (!vault || typeof vault === "string") return;
    const deviceId = await account.registerPhone();
    if (!(await recoverWithWords(words, vault.vault_id, deviceId, await account.service(), deps))) throw new ServiceRefusal("FORBIDDEN", "Not her words");
    await open(words);
  };
  const open = async (key: string | Uint8Array) => {
    if (!vault || typeof vault === "string") return;
    const service = await account.service();
    const [snapshot] = await listBackups(service, vault.vault_id);
    if (!snapshot) return setVault("none");
    await bringBack(async (target) => {
      const { store } = await restoreBackup(service, { vaultId: vault.vault_id, snapshot, key }, target, deps);
      // Now that there is a notebook, the sign-in is kept inside it.
      await vaultKeeper(store).write(await account.record());
      await store.setSetting("daily_backup", true);
    });
  };
  const explain = (problem: unknown) => {
    const { code, message } = accountProblem(problem);
    if (code === "FORBIDDEN") return t.wrong;
    return message === copy.account.problems.other ? t.failed : message;
  };

  return (
    <Screen title={t.title} {...(otherPhone && way !== "ask" ? { onBack: () => setWay("ask") } : { back: true })}>
      {storageKind === "demo_memory" ? <Notice tone="warning">{copy.setup.storageDemo}</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {vault === null ? <SignInForm account={account} onDone={() => { setError(null); void look(); }} />
        : vault === "loading" ? <Loading />
        : vault === "none" ? <Notice tone="info">{t.none}</Notice>
        : way === "ask" ? (
          <Group title={t.how}>
            <RowLink icon="device" label={t.withPhone} detail={t.withPhoneHint} onPress={() => setWay("phone")} />
            <RowLink icon="key" label={t.withWords} detail={t.withWordsHint} onPress={() => setWay("words")} />
          </Group>
        ) : way === "phone" ? <PairingCode account={account} vaultId={vault.vault_id} onKey={open} /> : (
          <>
            <Txt>{t.body}</Txt>
            <WordsForm action={t.open} busyLabel={t.opening} explain={explain} onSubmit={openWithWords} />
          </>
        )}
    </Screen>
  );
}
