import { ageOn, civilDateOf } from "@herpages/domain";
import type { Account, ChildStanding, FamilyOverview } from "@herpages/vault-backup";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { accountFor, noticeFingerprint, saveBackup } from "@/account/account";
import { WordsForm } from "@/account/words-form";
import { copy, dayOf } from "@/copy";
import { bringBackChild, type ChildHere, readChild, subjectOf, useFamily } from "@/family/family";
import { post, Trouble, useCommand, useRemote } from "@/online/requests";
import { NoticeText } from "@/online/permission";
import { Button, DateField, Dialog, Field, Loading, Notice, readDate, Screen, Txt } from "@/ui/kit";
import { forgetChild, keepChild, withChild } from "@/vault/children";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";

const t = copy.family;
type Inside = Awaited<ReturnType<typeof readChild>>;

/** One child: from the agreement to the day her Pages become hers. */
export default function ChildScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { accountAllowed } = useVault();
  const { store } = useStore();
  const inside = useVaultData((own) => readChild(own, id), `child:${id}`);
  if (!accountAllowed) return <Screen back title={t.title}><Txt>{t.notHere}</Txt></Screen>;
  if (!store || !inside) return <Screen back title={t.title}><Loading /></Screen>;
  return <Loaded id={id} account={accountFor(store)} inside={inside} />;
}

interface PartProps { id: string; account: Account; standing: ChildStanding; family: FamilyOverview; reload: () => Promise<void>; onSignIn: () => void }

function Loaded({ id, account, inside }: { id: string; account: Account; inside: Inside }) {
  const router = useRouter();
  const { child } = inside;
  const { data, problem, reload } = useFamily(account);
  const standing = data?.children.find((c) => subjectOf(c) === id);
  const onSignIn = () => router.push("/account");
  const part = data && standing ? { id, account, standing, family: data, reload, onSignIn } : null;
  const over = child?.grown || Boolean(standing?.handover);
  return (
    <Screen back title={child?.name ?? t.setUp}>
      {over && child ? <Grown child={child} inside={inside} part={part} /> : (
        <>
          {child?.closed ? <Lost child={child} /> : null}
          {child?.here && !child.closed ? <Opening child={child} /> : null}
          {part && standing?.state === "active" ? (
            !standing.historyConsentId ? <Agree {...part} />
              : !child?.here ? <Begin {...part} child={child} />
              : <><Backup {...part} inside={inside} /><Stop {...part} /></>
          ) : null}
        </>
      )}
      <Trouble problem={problem} onSignIn={onSignIn} onRetry={() => void reload()} />
      {!data && !problem ? <Loading /> : null}
    </Screen>
  );
}

function Opening({ child }: { child: ChildHere }) {
  const router = useRouter();
  const { openChild } = useVault();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const open = async () => {
    setState("busy");
    try {
      await openChild(child);
      router.dismissTo("/");
    } catch {
      setState("failed");
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <Txt>{t.openBody}</Txt>
      {state === "failed" ? <Notice tone="danger">{t.openFailed}</Notice> : null}
      <Button label={t.open} busy={state === "busy"} onPress={() => void open()} />
    </View>
  );
}

function Agree({ account, standing, family, reload, onSignIn }: PartProps) {
  const { act, busy, problem } = useCommand(reload);
  const { data: noticeOk } = useRemote(async () => family.historyNotice?.text_sha256 === (await noticeFingerprint(t.notice)));
  return (
    <View style={{ gap: 12 }}>
      <NoticeText notice={t.notice} />
      <Trouble problem={problem} onSignIn={onSignIn} />
      {noticeOk === undefined ? <Loading /> : noticeOk ? (
        <Button label={t.agree} busy={busy !== null} onPress={() => void act("agree", () => account.agree("child_history", { me: standing.backup.me, notice: family.historyNotice }))} />
      ) : <Notice tone="warning">{copy.online.updateFirst}</Notice>}
    </View>
  );
}

/** Her Pages are not on this phone: the first ones, or on a new phone the ones from her backup. */
function Begin({ id, account, standing, child }: PartProps & { child: ChildHere | null }) {
  const { run } = useStore();
  const { createChild } = useVault();
  const [empty, setEmpty] = useState(false);
  const [name, setName] = useState(child?.name ?? "");
  const [birth, setBirth] = useState<string>(child?.birthDate ?? "");
  const [errors, setErrors] = useState<{ name?: string; birth?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const saved = standing.backup.vaults.find((v) => v.current_sequence > 0);

  if (child && saved && !empty) {
    return (
      <View style={{ gap: 12 }}>
        <Txt>{t.away}</Txt>
        <Txt>{t.bringBack}</Txt>
        <WordsForm action={t.bringBackAction} busyLabel={t.bringingBack} onSubmit={(words) => run(() => bringBackChild(account, id, saved.vault_id, words))} />
        <Button kind="quiet" label={t.startEmpty} onPress={() => setEmpty(true)} />
      </View>
    );
  }
  const create = async () => {
    const birthDate = readDate(birth);
    const age = birthDate ? ageOn(birthDate, civilDateOf(new Date())) : null;
    const wrong = {
      ...(name.trim() ? {} : { name: t.needName }),
      ...(birthDate === undefined ? { birth: copy.setup.badDate } : birthDate === null ? { birth: t.needBirth } : age === null ? { birth: copy.setup.badDate } : age >= 18 ? { birth: t.tooOld } : {}),
    };
    setErrors(wrong);
    if (Object.keys(wrong).length > 0 || !birthDate) return;
    setBusy(true);
    try {
      const next = { id, name: name.trim(), birthDate };
      await run(async (own) => {
        await createChild(next);
        await keepChild(own, next);
      });
    } catch {
      setErrors({ form: copy.common.somethingFailed });
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 12 }}>
      {child ? <Txt>{t.away}</Txt> : null}
      <Field label={t.name} hint={t.nameHint} value={name} onChangeText={setName} error={errors.name} maxLength={60} autoCapitalize="words" />
      <DateField label={t.birth} hint={t.birthHint} value={birth} onChange={setBirth} error={errors.birth} />
      {errors.form ? <Notice tone="danger">{errors.form}</Notice> : null}
      <Button label={busy ? t.creating : t.create} busy={busy} onPress={() => void create()} />
    </View>
  );
}

function Backup({ id, account, standing, family, reload, onSignIn, inside: { recovery, last } }: PartProps & { inside: Inside }) {
  const router = useRouter();
  const { run } = useStore();
  const { act, busy, problem, done } = useCommand(reload);
  const { data: noticeOk } = useRemote(async () => standing.backup.backupNotice?.text_sha256 === (await noticeFingerprint(copy.account.notice)));
  const [conflict, setConflict] = useState(false);
  const [asking, setAsking] = useState(false);
  const { backup } = standing;
  const vault = backup.vaults.find((v) => v.vault_id === recovery?.vaultId);

  const save = (afterOtherPhone = false) => run(() => withChild(id, async (hers) => {
    setConflict(false);
    const { state } = await saveBackup(hers.store, hers.photoFiles, { account, afterOtherPhone });
    if (state === "conflict") return setConflict(true);
    return state === "saved" ? copy.account.saved : t.newWordsFirst;
  }));
  const turnOn = async () => {
    await run(() => withChild(id, async ({ store }) => {
      await account.turnOnBackup(store, backup);
      await store.setSetting("daily_backup", true);
    }));
    return save();
  };
  const turnOff = () => run(() => withChild(id, async ({ store }) => {
    await account.turnOffBackup(backup);
    await store.setSetting("daily_backup", false);
  }));
  return (
    <View style={{ gap: 12 }}>
      <Txt variant="heading">{t.backup}</Txt>
      <Trouble problem={problem} onSignIn={onSignIn} />
      {done ? <Notice tone="success">{done}</Notice> : null}
      {!family.backupAllowed ? <Txt>{t.backupNotOpen}</Txt>
        : !vault && backup.vaults.length > 0 ? (
          <>
            <Txt>{t.otherBackup}</Txt>
            <Button kind="quiet" label={t.turnOff} onPress={() => setAsking(true)} />
          </>
        )
        : !recovery ? (
          <>
            <Txt>{t.needWords}</Txt>
            <Button kind="secondary" label={t.makeWords} onPress={() => router.push(`/family/copy/${id}`)} />
          </>
        ) : !vault || !backup.backupConsentId ? (
          <>
            <NoticeText notice={copy.account.notice} />
            {noticeOk === false ? <Notice tone="warning">{copy.account.updateFirst}</Notice> : <Button kind="secondary" label={t.turnOn} busy={busy === "on"} disabled={!noticeOk} onPress={() => void act("on", turnOn)} />}
          </>
        ) : (
          <>
            <Txt>{last ? copy.account.last(dayOf(last.savedAt)) : t.noBackupYet}</Txt>
            {conflict ? <Notice tone="warning" action={<Button kind="secondary" label={t.saveAnyway} onPress={() => void act("save", () => save(true))} />}>{copy.account.conflict}</Notice> : null}
            <Button kind="secondary" label={busy === "save" ? copy.account.saving : copy.account.now} busy={busy === "save"} onPress={() => void act("save", () => save())} />
            <Button kind="quiet" label={t.turnOff} onPress={() => setAsking(true)} />
          </>
        )}
      <Dialog open={asking} danger title={t.turnOffTitle} body={t.turnOffBody} confirm={t.turnOff} onClose={() => setAsking(false)} onConfirm={() => { setAsking(false); void act("off", turnOff); }} />
    </View>
  );
}

function Stop({ id, account, standing, reload, onSignIn }: PartProps) {
  const router = useRouter();
  const { store } = useStore();
  const { act, busy, problem } = useCommand(reload);
  const [asking, setAsking] = useState(false);
  // Repeating every step is harmless, so an interruption can be continued. The phone's own copy goes last.
  const stop = async () => {
    await account.turnOffBackup({ vaults: standing.backup.vaults, backupConsentId: null });
    await post(account, `/v1/relationships/${standing.relationshipId}/suspend`, { permanently: true });
    if (store) await forgetChild(store, id);
  };
  return (
    <View style={{ gap: 12 }}>
      <Button kind="secondary" label={t.makeCopy} onPress={() => router.push(`/family/copy/${id}`)} />
      <Trouble problem={problem} onSignIn={onSignIn} />
      <Button kind="danger" label={t.stop} busy={busy !== null} onPress={() => setAsking(true)} />
      <Dialog open={asking} danger title={t.stopTitle} body={t.stopBody} confirm={t.stop} onClose={() => setAsking(false)}
        onConfirm={() => { setAsking(false); void act("stop", stop).then((stopped) => stopped && router.dismissTo("/family")); }} />
    </View>
  );
}

function Lost({ child }: { child: ChildHere }) {
  return (
    <>
      <Notice tone="warning">{t.lost}</Notice>
      <Remove child={child} />
    </>
  );
}

function Remove({ child, early = false }: { child: ChildHere; early?: boolean }) {
  const router = useRouter();
  const { run } = useStore();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button kind="danger" label={t.remove} onPress={() => setAsking(true)} />
      <Dialog open={asking} danger title={t.removeTitle} body={early ? t.removeEarly : t.removeBody} confirm={t.remove} onClose={() => setAsking(false)}
        onConfirm={() => { setAsking(false); void run((own) => forgetChild(own, child.id)).then(() => router.dismissTo("/family")); }} />
    </>
  );
}

/** From her 18th birthday on, everything here serves one thing: that she gets her Pages. */
function Grown({ child, inside, part }: { child: ChildHere; inside: Inside; part: PartProps | null }) {
  const router = useRouter();
  const { act, busy, problem, done } = useCommand(part?.reload);
  const [asking, setAsking] = useState(false);
  const handover = part?.standing.handover ?? null;
  const vault = part?.standing.backup.vaults.find((v) => v.vault_id === inside.recovery?.vaultId && v.current_sequence > 0);
  const state = handover?.state;
  const ready = state === "key_transfer_pending";
  return (
    <View style={{ gap: 12 }}>
      <Txt variant="heading">{t.grown}</Txt>
      <Txt>{t.grownBody}</Txt>
      {part ? <Txt>{t.handovers[state ?? "none"]}</Txt> : null}
      {part && !vault && child.here && state !== "adult_independent" ? <Txt>{t.withoutBackup}</Txt> : null}
      {done ? <Notice tone="success">{done}</Notice> : null}
      <Trouble problem={problem} onSignIn={() => router.push("/account")} />
      {ready && vault && child.here ? <Button label={t.handOver} onPress={() => router.push(`/family/hand-over/${child.id}`)} /> : null}
      {child.here && state !== "adult_independent" ? <Button kind="secondary" label={t.copyForHer} onPress={() => router.push(`/family/copy/${child.id}`)} /> : null}
      {part && handover && (ready || state === "transition_due") ? <Button kind="secondary" label={t.dispute} busy={busy !== null} onPress={() => setAsking(true)} /> : null}
      <Remove child={child} early={child.here && state !== "adult_independent"} />
      <Dialog open={asking} danger title={t.disputeTitle} body={t.disputeBody} confirm={t.disputeConfirm} onClose={() => setAsking(false)}
        onConfirm={() => { setAsking(false); void act("dispute", async () => { await post(part!.account, `/v1/transitions/${handover!.id}/dispute`); return t.disputed; }); }} />
    </View>
  );
}
