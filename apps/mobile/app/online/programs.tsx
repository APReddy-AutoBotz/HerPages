import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy, dayOf } from "@/copy";
import { type Allowed, Permission } from "@/online/permission";
import { ageText, type Application, type Program } from "@/online/programs";
import { get, post, Trouble, useCommand, useRemote } from "@/online/requests";
import { Button, Card, Dialog, Group, Loading, Notice, RowLink, Screen, Txt } from "@/ui/kit";

const t = copy.online.programs;

export default function Programs() {
  return <Permission title={t.title} purpose="program_application" capability={null} notice={t.notice}>{(allowed) => <List {...allowed} />}</Permission>;
}

function List({ account, signInAgain }: Allowed) {
  const router = useRouter();
  const { data, problem, reload } = useRemote(async () => {
    const [programs, applications] = await Promise.all([get<{ items: Program[] }>(account, "/v1/programs"), get<{ items: Application[] }>(account, "/v1/applications")]);
    const applied = new Set(applications.items.filter((a) => a.state !== "withdrawn").map((a) => a.program_id));
    return { open: programs.items.filter((p) => p.state === "open" && !applied.has(p.id)), applications: applications.items };
  });
  const { act, busy, problem: failed, done } = useCommand(reload);
  const [asking, setAsking] = useState<Application | null>(null);
  return (
    <Screen back title={t.title}>
      <Trouble problem={failed ?? problem} onSignIn={signInAgain} onRetry={failed ? undefined : () => void reload()} />
      {done ? <Notice tone="success">{done}</Notice> : null}
      {!data ? (problem ? null : <Loading />) : (
        <>
          {data.applications.length > 0 ? (
            <View style={{ gap: 12 }}>
              <Txt variant="heading">{t.yours}</Txt>
              {data.applications.map((a) => (
                <Card key={a.id}>
                  <Txt variant="strong">{a.program_title}</Txt>
                  <Txt tone="mutedText">{t.by(a.organizer)}</Txt>
                  <Txt>{a.state === "submitted" ? t.sentOn(dayOf(a.submitted_at)) : `${t.states[a.state] ?? a.state}, ${t.sent(dayOf(a.submitted_at))}`}</Txt>
                  {a.state === "withdrawn" ? null : (
                    <>
                      <Txt variant="small" tone="mutedText">{t.until(dayOf(a.retention_until))}</Txt>
                      <Button kind="secondary" label={t.follow} accessibilityLabel={`${t.follow}: ${a.program_title}`} onPress={() => router.push(`/online/helpers?application=${a.id}`)} />
                      <Button kind="danger" label={t.takeBack} accessibilityLabel={`${t.takeBack}: ${a.program_title}`} busy={busy === a.id} onPress={() => setAsking(a)} />
                    </>
                  )}
                </Card>
              ))}
            </View>
          ) : null}
          <Group title={t.open}>
            {data.open.length === 0 ? <Txt tone="mutedText" style={{ paddingVertical: 12 }}>{t.none}</Txt> : null}
            {data.open.map((p) => <RowLink key={p.id} label={p.title} detail={`${t.by(p.organizer)}. ${ageText(p)}.`} onPress={() => router.push(`/online/program/${p.id}`)} />)}
          </Group>
        </>
      )}
      <Dialog open={asking !== null} danger title={t.takeBackTitle} body={t.takeBackBody(asking?.organizer ?? "")} confirm={t.takeBack} onClose={() => setAsking(null)}
        onConfirm={() => { const { id } = asking!; setAsking(null); void act(id, async () => { await post(account, `/v1/applications/${id}/withdraw`); return t.tookBack; }); }} />
    </Screen>
  );
}
