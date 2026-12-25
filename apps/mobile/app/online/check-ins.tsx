import type { Account } from "@herpages/vault-backup";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { copy, momentOf } from "@/copy";
import { AgreeFirst, type Allowed, Permission, StopUsing } from "@/online/permission";
import { get, post, type Problem, onlineProblem, Trouble, useCommand, useRemote } from "@/online/requests";
import { Button, Card, Chip, ChipRow, Dialog, Field, Loading, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { useStore, useVaultData } from "@/vault/vault-provider";

const t = copy.online.checkIns;
const NAMES = "check_in_names";
const LOOK_AGAIN_MS = 20_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

interface Contact { id: string; state: "invited" | "accepted"; yours: boolean }
interface Session {
  id: string;
  state: "active" | "awaiting_response" | "contacts_alerted";
  check_in_due: string;
  ends_at: string;
  watched: boolean;
  contacts: { contact: string; message: string }[] | null;
}
interface Alert { id: string; contact: string; alerted_at: string | null; ends_at: string; acknowledged: boolean }
type Phone = "ready" | "pending" | "missing";

/** Who needs her is shown only to a phone she registered, so a stolen sign-in alone sees nothing. */
async function alertsFor(account: Account): Promise<{ phone: Phone; alerts: Alert[] }> {
  const deviceId = (await account.record())?.phone?.deviceId;
  const { items } = await get<{ items: { device_id: string; state: string }[] }>(account, "/v1/devices");
  const state = items.find((phone) => phone.device_id === deviceId)?.state;
  if (state !== "active") return { phone: state === "pending" ? "pending" : "missing", alerts: [] };
  return { phone: "ready", alerts: (await (await account.service({ attempts: 2 })).call<{ items: Alert[] }>({ method: "GET", path: "/v1/safety/shared" })).items };
}

/** Reached whatever is switched on, so that a running check-in can always be ended. Starting one needs the switch. */
export default function CheckIns() {
  return <Permission title={t.title} purpose="adult_safety_session" capability={null} notice={t.notice}>{(allowed) => <Loaded {...allowed} />}</Permission>;
}

function Loaded(allowed: Allowed) {
  const { account, standing, signInAgain } = allowed;
  const open = standing.capabilities.includes("adult_safety_sessions");
  const router = useRouter();
  const { run } = useStore();
  const names = useVaultData(async (store) => (await store.getMeta<Record<string, string>>(NAMES)) ?? {}, "check-in-names");
  const { data, problem, reload } = useRemote(async () => {
    const [contacts, { session }, shared] = await Promise.all([
      get<{ items: Contact[] }>(account, "/v1/safety/contacts"), get<{ session: Session | null }>(account, "/v1/safety/session"), alertsFor(account)]);
    return { contacts: contacts.items, session, ...shared };
  });
  const command = useCommand(reload);
  useFocusEffect(useCallback(() => {
    const timer = setInterval(() => void reload(), LOOK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [reload]));

  if (!data || !names) return <Screen back title={t.title}>{problem ? <Trouble problem={problem} onSignIn={signInAgain} onRetry={() => void reload()} /> : <Loading />}</Screen>;
  const rename = (id: string, name: string) => run(async (store) => store.setMeta(NAMES, { ...(await store.getMeta<Record<string, string>>(NAMES)), [id]: name.trim() }));
  const mine = data.contacts.filter((c) => c.yours);
  const others = data.contacts.filter((c) => !c.yours);
  const nameOf = (id: string) => names[id] ?? t.unnamed;

  return (
    <Screen back title={t.title}>
      <Notice tone="warning" action={<Button kind="secondary" label={t.help} onPress={() => router.push("/help")} />}>{t.limits}</Notice>
      <Trouble problem={command.problem ?? problem} onSignIn={signInAgain} onRetry={command.problem ? undefined : () => void reload()} />
      {command.done ? <Notice tone="success">{command.done}</Notice> : null}

      {data.alerts.map((alert) => (
        <Card key={alert.id}>
          <Txt variant="heading">{t.alert(names[alert.contact] ?? t.somebody)}</Txt>
          <Txt>{t.alertBody(momentOf(alert.alerted_at ?? alert.ends_at))}</Txt>
          {alert.acknowledged ? <Txt live>{t.seenDone}</Txt>
            : <Button label={t.seen} busy={command.busy === alert.id} onPress={() => void command.act(alert.id, () => post(account, `/v1/safety/shared/${alert.id}/acknowledge`))} />}
        </Card>
      ))}

      {data.session ? <Running session={data.session} nameOf={nameOf} account={account} command={command} />
        : !open ? <Txt>{copy.online.notOpen}</Txt>
        : standing.consentId === null ? <AgreeFirst allowed={allowed} purpose="adult_safety_session" notice={t.notice} />
        : <Start contacts={mine.filter((c) => c.state === "accepted")} nameOf={nameOf} account={account} command={command} />}

      <View style={{ gap: 12 }}>
        <Txt variant="heading">{t.people}</Txt>
        {mine.map((c) => (
          <Person key={c.id} name={nameOf(c.id)} detail={c.state === "accepted" ? t.accepted : t.invited} action={t.removePerson} title={t.removeTitle} body={t.removeBody}
            onConfirm={() => void command.act(c.id, () => post(account, `/v1/safety/contacts/${c.id}/answer`, { accept: false }))} />
        ))}
        {standing.consentId === null || !open ? null : <Invite account={account} reload={reload} rename={rename} signInAgain={signInAgain} />}
      </View>

      <View style={{ gap: 12 }}>
        <Txt variant="heading">{t.youFor}</Txt>
        {data.phone === "pending" ? <Notice tone="warning">{t.phoneWaiting}</Notice> : null}
        {data.phone === "missing" && others.length > 0 ? (
          <Notice tone="warning" action={<Button kind="secondary" label={t.register} busy={command.busy === "register"} onPress={() => void command.act("register", async () => { await account.registerPhone(); })} />}>{t.phoneMissing}</Notice>
        ) : null}
        {others.map((c) => c.state === "invited" ? (
          <Request key={c.id} busy={command.busy === c.id} onAnswer={(accept, name) => void command.act(c.id, async () => {
            // Before she accepts, so that this phone can show it when somebody needs her.
            if (accept) await account.registerPhone();
            await post(account, `/v1/safety/contacts/${c.id}/answer`, { accept });
            if (accept) await rename(c.id, name);
          })} />
        ) : (
          <Person key={c.id} name={nameOf(c.id)} detail={t.accepted} action={t.stopFor} title={t.removeTitle} body={t.removeBody}
            onConfirm={() => void command.act(c.id, () => post(account, `/v1/safety/contacts/${c.id}/answer`, { accept: false }))} />
        ))}
        {data.phone === "ready" && data.alerts.length === 0 && others.some((c) => c.state === "accepted") ? <Txt tone="mutedText">{t.noAlert}</Txt> : null}
        <Card>
          <Txt variant="strong">{t.yourCode}</Txt>
          <Txt selectable testID="your-code">{standing.me.id}</Txt>
          <Txt variant="small" tone="mutedText">{t.yourCodeBody}</Txt>
        </Card>
      </View>
      <StopUsing allowed={allowed} body={t.stopBody} />
    </Screen>
  );
}

type Command = ReturnType<typeof useCommand>;

function Running({ session, nameOf, account, command: { act, busy } }: { session: Session; nameOf: (id: string) => string; account: Account; command: Command }) {
  const [asking, setAsking] = useState<"tell" | "end" | null>(null);
  const due = momentOf(session.check_in_due);
  const path = `/v1/safety/sessions/${session.id}`;
  const told = session.state === "contacts_alerted";
  return (
    <Card>
      <Txt variant="heading">{t.session}</Txt>
      <Txt variant="strong" live>{told ? t.told : session.state === "active" ? t.running(due) : t.late(due)}</Txt>
      {Date.parse(session.ends_at) > Date.now() ? <Txt tone="mutedText">{t.ends(momentOf(session.ends_at))}</Txt> : null}
      {session.watched ? null : <Notice tone="danger">{t.notWatched}</Notice>}
      <View style={{ gap: 6 }}>
        {(session.contacts ?? []).map((c) => (
          <View key={c.contact}>
            <Txt variant="strong">{nameOf(c.contact)}</Txt>
            <Txt variant="small" tone="mutedText">{t.message[c.message] ?? t.message.failed}</Txt>
          </View>
        ))}
      </View>
      <Button label={t.ok} icon="check" busy={busy === "ok"} onPress={() => void act("ok", async () => {
        const { check_in_due: next } = await post<{ check_in_due: string | null }>(account, `${path}/check-in`);
        return next ? t.okDone(momentOf(next)) : t.okLast;
      })} />
      {told ? null : <Button kind="danger" label={t.tell} busy={busy === "tell"} onPress={() => setAsking("tell")} />}
      <Button kind="secondary" label={t.end} busy={busy === "end"} onPress={() => setAsking("end")} />
      <Txt variant="small" tone="mutedText">{t.noReminder}</Txt>
      <Dialog open={asking === "tell"} title={t.tellTitle} body={t.tellBody} confirm={t.tell} onClose={() => setAsking(null)}
        onConfirm={() => { setAsking(null); void act("tell", async () => { await post(account, `${path}/alert`); return t.telling; }); }} />
      <Dialog open={asking === "end"} title={t.endTitle} body={t.endBody} confirm={t.end} onClose={() => setAsking(null)}
        onConfirm={() => { setAsking(null); void act("end", async () => { await post(account, `${path}/end`, { all_right: true }); return t.ended; }); }} />
    </Card>
  );
}

function Start({ contacts, nameOf, account, command: { act, busy } }: { contacts: Contact[]; nameOf: (id: string) => string; account: Account; command: Command }) {
  const [who, setWho] = useState<string[]>([]);
  const [minutes, setMinutes] = useState(60);
  const [every, setEvery] = useState(30);
  const [missing, setMissing] = useState(false);
  // Somebody she removed in the meantime is not sent along.
  const chosen = who.filter((id) => contacts.some((c) => c.id === id));
  const start = () => {
    setMissing(chosen.length === 0);
    if (chosen.length === 0) return;
    void act("start", async () => {
      await post(account, "/v1/safety/sessions", { contacts: chosen, minutes, check_in_every_minutes: Math.min(every, minutes), share_position: false });
      return t.started;
    }, { DEPENDENCY_UNAVAILABLE: t.notWatched });
  };
  return (
    <View style={{ gap: 12 }}>
      <Txt variant="heading">{t.start}</Txt>
      {contacts.length === 0 ? <Txt>{t.needPeople}</Txt> : (
        <>
          <Txt variant="strong">{t.who}</Txt>
          <ChipRow label={t.who}>
            {contacts.map((c) => <Chip key={c.id} label={nameOf(c.id)} selected={who.includes(c.id)} onPress={() => setWho((now) => (now.includes(c.id) ? now.filter((id) => id !== c.id) : [...now, c.id]))} />)}
          </ChipRow>
          <Txt variant="strong">{t.howLong}</Txt>
          <ChipRow radio label={t.howLong}>{[30, 60, 120, 240, 480].map((n) => <Chip key={n} radio label={t.minutes(n)} selected={minutes === n} onPress={() => setMinutes(n)} />)}</ChipRow>
          <Txt variant="strong">{t.howOften}</Txt>
          <ChipRow radio label={t.howOften}>{[15, 30, 60].map((n) => <Chip key={n} radio label={t.minutes(n)} selected={every === n} onPress={() => setEvery(n)} />)}</ChipRow>
          <Txt variant="small" tone="mutedText">{t.noReminder}</Txt>
          {missing ? <Notice tone="danger">{t.needWho}</Notice> : null}
          <Button label={t.startNow} busy={busy === "start"} onPress={start} />
        </>
      )}
    </View>
  );
}

function Person({ name, detail, action, title, body, onConfirm }: { name: string; detail: string; action: string; title: string; body: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Txt variant="strong">{name}</Txt>
        <Txt variant="small" tone="mutedText">{detail}</Txt>
      </View>
      <Button kind="quiet" label={action} accessibilityLabel={`${action}: ${name}`} onPress={() => setAsking(true)} />
      <Dialog open={asking} danger title={title} body={body} confirm={action} onClose={() => setAsking(false)} onConfirm={() => { setAsking(false); onConfirm(); }} />
    </View>
  );
}

function Request({ busy, onAnswer }: { busy: boolean; onAnswer: (accept: boolean, name: string) => void }) {
  const [name, setName] = useState("");
  const [missing, setMissing] = useState<string | null>(null);
  return (
    <Card>
      <Txt>{t.request}</Txt>
      <Field label={t.name} hint={t.nameHint} value={name} onChangeText={setName} error={missing} maxLength={40} />
      <Button label={t.accept} busy={busy} onPress={() => (name.trim() ? onAnswer(true, name) : setMissing(t.needName))} />
      <Button kind="secondary" label={t.decline} disabled={busy} onPress={() => onAnswer(false, "")} />
    </Card>
  );
}

function Invite({ account, reload, rename, signInAgain }: { account: Account; reload: () => Promise<void>; rename: (id: string, name: string) => Promise<void>; signInAgain: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ code?: string; name?: string }>({});
  const [failed, setFailed] = useState<Problem | null>(null);
  const [asked, setAsked] = useState(false);
  const ask = async () => {
    const tidy = code.replace(/\s/g, "").toLowerCase();
    const wrong = { ...(UUID.test(tidy) ? {} : { code: t.badCode }), ...(name.trim() ? {} : { name: t.needName }) };
    setErrors(wrong);
    if (Object.keys(wrong).length > 0) return;
    setBusy(true);
    setFailed(null);
    try {
      const { id } = await post<{ id: string }>(account, "/v1/safety/contacts", { account_id: tidy });
      await rename(id, name);
      [setCode, setName].forEach((clear) => clear(""));
      setOpen(false);
      setAsked(true);
      await reload();
    } catch (error) {
      setFailed(onlineProblem(error, { VALIDATION_ERROR: t.refused, CONFLICT: t.twice }));
    }
    setBusy(false);
  };
  if (!open) {
    return (
      <>
        {asked ? <Notice tone="success">{t.asked}</Notice> : null}
        <Button kind="secondary" icon="plus" label={t.add} onPress={() => { setAsked(false); setOpen(true); }} />
      </>
    );
  }
  return (
    <Card>
      <Txt>{t.addBody}</Txt>
      <Field label={t.code} value={code} onChangeText={setCode} error={errors.code ?? null} autoCapitalize="none" autoCorrect={false} maxLength={60} />
      <Field label={t.name} hint={t.nameHint} value={name} onChangeText={setName} error={errors.name ?? null} maxLength={40} />
      <Trouble problem={failed} onSignIn={signInAgain} />
      <Button label={t.ask} busy={busy} onPress={() => void ask()} />
      <Button kind="quiet" label={copy.common.cancel} onPress={() => setOpen(false)} />
    </Card>
  );
}
