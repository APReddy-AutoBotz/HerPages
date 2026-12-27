import { type Account, type AccountOverview, listBackups, recoverWithWords, restoreBackup, ServiceRefusal } from "@herpages/vault-backup";
import { useState } from "react";
import { accountProblem, accountWith, memoryKeeper, NEW_WORDS_SINCE, noticeFingerprint, vaultKeeper } from "@/account/account";
import { serviceSettings } from "@/account/settings";
import { SignInForm } from "@/account/sign-in-form";
import { PairingCode, untilHandedOver } from "@/account/pairing-code";
import { WordsForm } from "@/account/words-form";
import { copy } from "@/copy";
import { NoticeText } from "@/online/permission";
import { useCommand } from "@/online/requests";
import { Button, Dialog, Group, Loading, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { isGrown } from "@/vault/children";
import { deps, type Profile, useVault } from "@/vault/vault-provider";

const t = copy.openBackup;
const takeOver = copy.family.takeOver;

/** A new phone: sign in, prove the words, and everything comes back. */
export default function OpenBackup() {
  return serviceSettings ? <Steps /> : <Screen back title={t.title}><Txt>{copy.privacy.backupOff}</Txt></Screen>;
}

function Steps() {
  const { bringBack, storageKind } = useVault();
  const [account] = useState(() => accountWith(memoryKeeper()));
  const [vault, setVault] = useState<{ vault_id: string; current_sequence: number } | "loading" | "none" | null>(null);
  const [handover, setHandover] = useState<{ id: string; vaultId: string; overview: AccountOverview; noticeOk: boolean } | "already" | "stopped" | null>(null);
  const [way, setWay] = useState<"ask" | "phone" | "words">("ask");
  const [otherPhone, setOtherPhone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const look = async () => {
    setVault("loading");
    try {
      const overview = await account.overview();
      const { vaults, phones } = overview;
      const waiting = await account.waitingHandover();
      if (waiting?.stopped) setHandover("stopped");
      else if (waiting?.vaultId) setHandover(vaults.length > 0 ? "already" : { id: waiting.id, vaultId: waiting.vaultId, overview, noticeOk: overview.backupNotice?.text_sha256 === (await noticeFingerprint(copy.account.notice)) });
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
  /** Everything is opened first and her account takes over last, so an interruption in between loses nothing. */
  const receive = async (vaultId: string, key: Uint8Array) => {
    const service = await account.service();
    const [snapshot] = await listBackups(service, vaultId);
    if (!snapshot) throw new ServiceRefusal("CONFLICT", "There is no backup to hand over");
    await bringBack(async (target) => {
      const { store } = await restoreBackup(service, { vaultId, snapshot, key }, target, deps);
      await vaultKeeper(store).write(await account.record());
      await store.setSetting("daily_backup", true);
      await store.setSetting(NEW_WORDS_SINCE, deps.now().toISOString());
      // HerPages confirmed that she is an adult. A birthday somebody else mistyped must not keep her from her own account.
      const profile = await store.getSetting<Profile>("profile");
      if (profile?.birthDate && !isGrown(profile.birthDate)) await store.setSetting("profile", { ...profile, birthDate: null });
      await service.call({ method: "POST", path: `/v1/vaults/${vaultId}/transfer/accept` });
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
      {handover === "already" ? <Notice tone="warning">{takeOver.already}</Notice> : null}
      {handover === "stopped" ? <Notice tone="warning">{takeOver.stopped}</Notice> : null}
      {vault === null ? <SignInForm account={account} onDone={() => { setError(null); void look(); }} />
        : vault === "loading" ? <Loading />
        : handover && typeof handover !== "string" ? (
          <>
            <Txt variant="heading">{takeOver.title}</Txt>
            <Txt>{takeOver.body}</Txt>
            {handover.overview.backupConsentId ? (
              <PairingCode account={account} vaultId={handover.vaultId} words={takeOver.code} wait={untilHandedOver} onKey={(key) => receive(handover.vaultId, key)} />
            ) : <AgreeToBackup account={account} overview={handover.overview} noticeOk={handover.noticeOk} onDone={look} />}
            <StopHandover account={account} id={handover.id} onStopped={() => setHandover("stopped")} />
          </>
        ) : vault === "none" ? (handover === "stopped" ? null : <Notice tone="info">{t.none}</Notice>)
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

/** For the case that these aren't her Pages, or that somebody presses her. */
function StopHandover({ account, id, onStopped }: { account: Account; id: string; onStopped: () => void }) {
  const [asking, setAsking] = useState(false);
  const { act, busy, problem } = useCommand();
  return (
    <>
      {problem ? <Notice tone="danger">{problem.message}</Notice> : null}
      <Button kind="secondary" label={takeOver.stop} busy={busy !== null} onPress={() => setAsking(true)} />
      <Dialog open={asking} danger title={takeOver.stopTitle} body={takeOver.stopBody} confirm={takeOver.stopConfirm} onClose={() => setAsking(false)}
        onConfirm={() => { setAsking(false); void act("stop", async () => { await account.stopHandover(id); onStopped(); }); }} />
    </>
  );
}

/** The backup is stored under her own account from now on, so it needs her own agreement. */
function AgreeToBackup({ account, overview, noticeOk, onDone }: { account: Account; overview: AccountOverview; noticeOk: boolean; onDone: () => Promise<void> }) {
  const { act, busy, problem } = useCommand();
  return (
    <>
      <NoticeText notice={copy.account.notice} />
      {problem ? <Notice tone="danger">{problem.message}</Notice> : null}
      {noticeOk ? (
        <Button label={copy.online.agree} busy={busy !== null} onPress={() => void act("agree", async () => {
          await account.agree("encrypted_backup", { me: overview.me, notice: overview.backupNotice });
          await onDone();
        })} />
      ) : <Notice tone="warning">{copy.account.updateFirst}</Notice>}
    </>
  );
}
