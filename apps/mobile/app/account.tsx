import { civilDateOf } from "@herpages/domain";
import { getRecovery } from "@herpages/vault-archive";
import { type Account, type AccountOverview, getBackupState, recoverWithWords, ServiceRefusal } from "@herpages/vault-backup";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { accountFor, accountProblem, noticeFingerprint, saveBackup } from "@/account/account";
import { SignInForm } from "@/account/sign-in-form";
import { WordsForm } from "@/account/words-form";
import { copy, longDate } from "@/copy";
import { ConfirmDelete } from "@/ui/confirm-delete";
import { Button, Dialog, Loading, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { deliveryWays, startCopy } from "@/vault/archive-files";
import { deps, useStore, useVault, useVaultData } from "@/vault/vault-provider";

const t = copy.account;
const dateOf = (iso: string) => longDate(civilDateOf(new Date(iso)));

export default function AccountScreen() {
  const { accountAllowed } = useVault();
  const { store } = useStore();
  const record = useVaultData(async (s) => ({ of: await accountFor(s).record() }), "account");
  const [askAgain, setAskAgain] = useState(false);
  if (!accountAllowed) return <Screen back title={t.title}><Txt>{copy.privacy.backupOff}</Txt></Screen>;
  if (!store || !record) return <Screen back title={t.title}><Loading /></Screen>;
  return <Loaded account={accountFor(store)} email={record.of?.email} signedIn={Boolean(record.of?.tokens)} askAgain={askAgain} setAskAgain={setAskAgain} />;
}

interface LoadedProps { account: Account; email: string | undefined; signedIn: boolean; askAgain: boolean; setAskAgain: (ask: boolean) => void }

function Loaded({ account, email, signedIn, askAgain, setAskAgain }: LoadedProps) {
  const { run } = useStore();
  if (signedIn && !askAgain) return <SignedIn account={account} email={email ?? ""} onSignIn={() => setAskAgain(true)} />;
  return (
    <Screen title={t.title} {...(askAgain ? { onBack: () => setAskAgain(false) } : { back: true })}>
      {askAgain ? null : <Txt>{t.why}</Txt>}
      <SignInForm account={account} known={email} onDone={() => { setAskAgain(false); void run(async () => undefined); }} />
    </Screen>
  );
}

type Asking = { what: "remove"; deviceId: string } | { what: "turn_off" } | { what: "delete" } | null;

function SignedIn({ account, email, onSignIn }: { account: Account; email: string; onSignIn: () => void }) {
  const router = useRouter();
  const { photoFiles, run } = useStore();
  const { withPicker } = useVault();
  const local = useVaultData(async (s) => ({ recovery: await getRecovery(s), last: await getBackupState(s) }), "backup");
  const [overview, setOverview] = useState<AccountOverview | null>(null);
  const [noticeOk, setNoticeOk] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ code: string; message: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);

  const load = useCallback(async () => {
    const next = await account.overview();
    setNoticeOk(next.backupNotice?.text_sha256 === (await noticeFingerprint(t.notice)));
    setOverview(next);
  }, [account]);

  /** One thing at a time. Afterwards the screen shows what the service says, not what was hoped for. */
  const act = async (name: string, work: () => Promise<string | void>) => {
    if (busy) return;
    setBusy(name);
    setProblem(null);
    setDone(null);
    try {
      setDone((await run(work)) ?? null);
    } catch (error) {
      setProblem(accountProblem(error));
    }
    if ((await account.record().catch(() => null))?.tokens) await load().catch((error: unknown) => setProblem((earlier) => earlier ?? accountProblem(error)));
    setBusy(null);
  };
  useEffect(() => {
    load().catch((error: unknown) => setProblem(accountProblem(error)));
  }, [load]);

  const trouble = problem ? (
    <Notice tone="danger" action={problem.code === "UNAUTHENTICATED" ? <Button kind="secondary" label={t.signInAgain} onPress={onSignIn} />
      : overview ? undefined : <Button kind="secondary" label={t.tryAgain} onPress={() => void act("load", async () => undefined)} />}>
      {problem.message}
    </Notice>
  ) : null;
  const signOut = <Button kind="secondary" label={t.signOut} busy={busy === "out"} onPress={() => void act("out", () => account.signOut())} />;
  if (!overview || !local) {
    return (
      <Screen back title={t.title}>
        <Txt tone="mutedText">{t.signedInAs(email)}</Txt>
        {trouble ?? <Loading />}
        {trouble ? signOut : null}
      </Screen>
    );
  }

  const { recovery, last } = local;
  const vault = recovery ? overview.vaults.find((v) => v.vault_id === recovery.vaultId) : undefined;
  const thisPhone = overview.phones.find((phone) => phone.device_id === overview.thisPhone);
  const allowed = overview.capabilities.includes("vault_backup");
  const on = Boolean(vault && overview.backupConsentId && thisPhone && thisPhone.state !== "revoked");
  const phones = overview.phones.filter((phone) => phone.state !== "revoked");

  const saveNow = async (afterOtherPhone = false) => {
    if (!photoFiles) return;
    setConflict(false);
    const result = await run((store) => saveBackup(store, photoFiles, { afterOtherPhone }));
    if (result.state === "saved") return t.saved;
    if (result.state === "conflict") setConflict(true);
    else throw new ServiceRefusal("CONFLICT", "New recovery words come first");
  };
  const save = (afterOtherPhone?: boolean) => act("save", () => saveNow(afterOtherPhone));
  const turnOn = () => act("on", async () => {
    await run(async (store) => {
      await account.turnOnBackup(store, overview);
      await store.setSetting("daily_backup", true);
    });
    return saveNow();
  });
  const exportAll = () => act("export", async () => {
    const file = startCopy("herpages-account.json");
    try {
      await file.write(await account.exportAccount());
      const [how] = deliveryWays;
      if (how && (await withPicker(() => file.deliver(how)))) return t.exported;
    } finally {
      file.discard();
    }
  });
  const close = () => setAsking(null);

  return (
    <Screen back title={t.title}>
      <Txt tone="mutedText">{t.signedInAs(email)}</Txt>
      {trouble}
      {done ? <Notice tone="success">{done}</Notice> : null}

      <View style={{ gap: 12 }}>
        <Txt variant="heading">{t.backup}</Txt>
        {!allowed ? (
          <Txt>{overview.me.assurance_status === "adult" ? t.notOpen : t.needsAdult}</Txt>
        ) : !vault && overview.vaults.length > 0 ? (
          <Txt>{t.otherVault}</Txt>
        ) : !recovery ? (
          <>
            <Txt>{t.needWords}</Txt>
            <Button label={t.makeWords} onPress={() => router.push("/encrypted-copy")} />
          </>
        ) : !on ? (
          <>
            <Txt variant="strong">{t.noticeTitle}</Txt>
            {t.notice.map((line) => <Txt key={line}>{line}</Txt>)}
            <Txt variant="small" tone="mutedText">{t.draftNotice}</Txt>
            {noticeOk ? <Button label={busy === "on" ? t.turningOn : t.turnOn} busy={busy === "on"} onPress={() => void turnOn()} /> : <Notice tone="warning">{t.updateFirst}</Notice>}
          </>
        ) : thisPhone?.state === "pending" ? (
          <>
            <Txt>{t.waiting}</Txt>
            <WordsForm action={t.approve} busyLabel={t.approve} onSubmit={async (words) => {
              if (!(await recoverWithWords(words, vault!.vault_id, thisPhone.device_id, await account.service(), deps))) return;
              await load();
            }} />
          </>
        ) : vault?.must_rotate && recovery.epoch <= vault.key_epoch ? (
          <>
            <Txt>{copy.family.takeOver.newWordsBody}</Txt>
            <Button label={copy.family.takeOver.newWordsAction} onPress={() => router.push("/encrypted-copy")} />
          </>
        ) : (
          <>
            <Txt>{last ? t.last(dateOf(last.savedAt)) : t.none}</Txt>
            {conflict ? <Notice tone="warning" action={<Button kind="secondary" label={t.saveAnyway} onPress={() => void save(true)} />}>{t.conflict}</Notice> : null}
            <Button label={busy === "save" ? t.saving : t.now} busy={busy === "save"} onPress={() => void save()} />
          </>
        )}
        {overview.vaults.length > 0 || overview.backupConsentId ? <Button kind="quiet" label={t.turnOff} onPress={() => setAsking({ what: "turn_off" })} /> : null}
      </View>

      {phones.length > 0 ? (
        <View style={{ gap: 12 }}>
          <Txt variant="heading">{t.phones}</Txt>
          {phones.map((phone) => {
            const name = phone.device_id === overview.thisPhone ? t.thisPhone : t.otherPhone;
            return (
              <View key={phone.device_id} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Txt variant="strong">{name}</Txt>
                  <Txt variant="small" tone="mutedText">{`${t.phoneState[phone.state]}${phone.enrolled_at ? ` ${t.since(dateOf(phone.enrolled_at))}` : ""}`}</Txt>
                </View>
                <Button kind="quiet" label={t.remove} accessibilityLabel={`${t.remove}: ${name}`} onPress={() => setAsking({ what: "remove", deviceId: phone.device_id })} />
              </View>
            );
          })}
          {on && thisPhone?.state === "active" ? <Button kind="secondary" label={t.addPhone} onPress={() => router.push("/add-phone")} /> : null}
        </View>
      ) : null}

      <View style={{ gap: 12 }}>
        <Txt variant="heading">{t.yours}</Txt>
        <Button kind="secondary" label={t.export} busy={busy === "export"} onPress={() => void exportAll()} />
        {signOut}
        <Button kind="secondary" label={t.everywhere} busy={busy === "everywhere"} onPress={() => void act("everywhere", () => account.signOut({ everywhere: true }))} />
        <Button kind="danger" label={t.deleteLink} onPress={() => setAsking({ what: "delete" })} />
      </View>

      <Dialog open={asking?.what === "remove"} danger title={t.removeTitle} body={t.removeBody} confirm={t.remove} onClose={close}
        onConfirm={() => { const { deviceId } = asking as { deviceId: string }; close(); void act("remove", () => account.removePhone(deviceId)); }} />
      <Dialog open={asking?.what === "turn_off"} danger title={t.turnOffTitle} body={t.turnOffBody} confirm={t.turnOff} onClose={close}
        onConfirm={() => { close(); void act("off", () => run(async (store) => { await account.turnOffBackup(overview); await store.setSetting("daily_backup", false); })); }} />
      {asking?.what === "delete" ? (
        <ConfirmDelete open title={t.deleteTitle} body={t.deleteBody} action={t.deleteAction} onClose={close} onConfirm={async () => { close(); await act("delete", () => account.deleteAccount()); }} />
      ) : null}
    </Screen>
  );
}
