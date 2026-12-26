import type { Account } from "@herpages/vault-backup";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy, dayOf } from "@/copy";
import { CodeField, NameField, Person, readCode, Request, useNames, YourCode } from "@/online/people";
import { type Allowed, Permission } from "@/online/permission";
import type { Application } from "@/online/programs";
import { get, post, Trouble, useCommand, useRemote } from "@/online/requests";
import { Button, Card, Chip, ChipRow, Loading, Notice, Screen, Txt } from "@/ui/kit";

const t = copy.online.helpers;
const words = copy.online.people;
const DAYS = [30, 90, 180];

interface Help { id: string; state: "invited" | "active" | "revoked"; expires_at: string; you_gave_it: boolean; application_id: string | null }

/** Seeing how one application is going is all that can be shared. The database allows no other kind of help. */
export default function Helpers() {
  return <Permission title={t.title} purpose="service_account" capability={null} notice={[]}>{(allowed) => <Loaded {...allowed} />}</Permission>;
}

function Loaded({ account, standing, signInAgain }: Allowed) {
  const { names, rename } = useNames("helper_names");
  const { data, problem, reload } = useRemote(async () => {
    const [help, applications] = await Promise.all([
      get<{ items: Help[]; progress: { delegation_id: string; application_state: string }[] }>(account, "/v1/delegations"), get<{ items: Application[] }>(account, "/v1/applications")]);
    const running = help.items.filter((h) => h.state !== "revoked" && Date.parse(h.expires_at) > Date.now());
    return {
      mine: running.filter((h) => h.you_gave_it), others: running.filter((h) => !h.you_gave_it),
      progress: new Map(help.progress.map((p) => [p.delegation_id, p.application_state])), applications: applications.items,
    };
  });
  const { act, busy, problem: failed, done } = useCommand(reload);
  if (!data || !names) return <Screen back title={t.title}>{problem ? <Trouble problem={problem} onSignIn={signInAgain} onRetry={() => void reload()} /> : <Loading />}</Screen>;

  const answer = (id: string, accept: boolean, name?: string) => void act(id, async () => {
    await post(account, `/v1/delegations/${id}/answer`, { accept });
    if (accept && name) await rename(id, name);
    return accept ? undefined : t.stopped;
  });
  const stateOf = (id: string) => {
    const state = data.progress.get(id);
    return t.progress((state && copy.online.programs.states[state]) ?? t.unknown);
  };
  return (
    <Screen back title={t.title}>
      <Txt>{t.intro}</Txt>
      <Trouble problem={failed ?? problem} onSignIn={signInAgain} onRetry={failed ? undefined : () => void reload()} />
      {done ? <Notice tone="success">{done}</Notice> : null}
      <View style={{ gap: 12 }}>
        <Txt variant="heading">{t.yours}</Txt>
        {data.mine.length === 0 ? <Txt tone="mutedText">{t.none}</Txt> : null}
        {data.mine.map((h) => {
          const title = data.applications.find((a) => a.id === h.application_id)?.program_title;
          return (
            <Person key={h.id} name={names[h.id] ?? words.unnamed} detail={`${title ? t.for(title) : t.someApplication}. ${t.states[h.state]}, ${t.until(dayOf(h.expires_at))}.`}
              action={t.stop} title={t.stopTitle} body={t.stopBody} onConfirm={() => answer(h.id, false)} />
          );
        })}
        <Ask account={account} applications={data.applications.filter((a) => a.state !== "withdrawn")} rename={rename} act={act} busy={busy === "ask"} />
      </View>
      <View style={{ gap: 12 }}>
        <Txt variant="heading">{t.others}</Txt>
        {data.others.length === 0 ? <Txt tone="mutedText">{t.noOthers}</Txt> : null}
        {data.others.map((h) => h.state === "invited" ? (
          <Request key={h.id} busy={busy === h.id} onAnswer={(accept, name) => answer(h.id, accept, name)}>{t.request}</Request>
        ) : (
          <Person key={h.id} name={names[h.id] ?? words.unnamed} detail={`${stateOf(h.id)}. ${t.states.active}, ${t.until(dayOf(h.expires_at))}.`}
            action={t.stopHelping} title={t.stopTitle} body={t.stopHelpingBody} onConfirm={() => answer(h.id, false)} />
        ))}
        <YourCode id={standing.me.id} />
      </View>
    </Screen>
  );
}

interface AskProps { account: Account; applications: Application[]; rename: (id: string, name: string) => Promise<void>; act: ReturnType<typeof useCommand>["act"]; busy: boolean }

function Ask({ account, applications, rename, act, busy }: AskProps) {
  // Coming from one application, that one is already chosen.
  const { application } = useLocalSearchParams<{ application?: string }>();
  const [open, setOpen] = useState(application !== undefined);
  const [which, setWhich] = useState(application ?? (applications.length === 1 ? applications[0]!.id : ""));
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [days, setDays] = useState(DAYS[0]!);
  const [errors, setErrors] = useState<{ which?: string; code?: string; name?: string }>({});
  if (applications.length === 0) return <Txt tone="mutedText">{t.noApplications}</Txt>;
  if (!open) return <Button kind="secondary" icon="plus" label={t.add} onPress={() => setOpen(true)} />;

  const ask = async () => {
    const person = readCode(code);
    const chosen = applications.some((a) => a.id === which);
    const wrong = { ...(chosen ? {} : { which: t.needWhich }), ...(person ? {} : { code: words.badCode }), ...(name.trim() ? {} : { name: words.needName }) };
    setErrors(wrong);
    if (Object.keys(wrong).length > 0) return;
    const asked = await act("ask", async () => {
      const { id } = await post<{ id: string }>(account, "/v1/delegations", { delegate_id: person, application_id: which, days });
      await rename(id, name);
      return t.asked;
    }, { VALIDATION_ERROR: words.refused });
    if (!asked) return;
    setCode("");
    setName("");
    setOpen(false);
  };
  return (
    <Card>
      <Txt variant="strong">{t.which}</Txt>
      <ChipRow radio label={t.which}>{applications.map((a) => <Chip key={a.id} radio label={a.program_title} selected={which === a.id} onPress={() => setWhich(a.id)} />)}</ChipRow>
      {errors.which ? <Notice tone="danger">{errors.which}</Notice> : null}
      <Txt>{t.codeBody}</Txt>
      <CodeField value={code} onChange={setCode} error={errors.code} />
      <NameField value={name} onChange={setName} error={errors.name} />
      <Txt variant="strong">{t.howLong}</Txt>
      <ChipRow radio label={t.howLong}>{DAYS.map((n) => <Chip key={n} radio label={t.days(n)} selected={days === n} onPress={() => setDays(n)} />)}</ChipRow>
      <Button label={t.ask} busy={busy} onPress={() => void ask()} />
      <Button kind="quiet" label={copy.common.cancel} onPress={() => setOpen(false)} />
    </Card>
  );
}
