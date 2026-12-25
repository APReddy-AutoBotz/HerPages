import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy, dayOf } from "@/copy";
import { WithOthers } from "@/online/circles";
import type { Mentorship, MentorProgram } from "@/online/mentoring";
import type { Allowed } from "@/online/permission";
import { get, post, Trouble, useCommand, useRemote } from "@/online/requests";
import { Button, Card, Dialog, Loading, RowLink, Screen, Txt } from "@/ui/kit";

const t = copy.online.mentoring;

export default function Mentoring() {
  return <WithOthers mentoring title={t.title}>{(allowed) => <List {...allowed} />}</WithOthers>;
}

function List({ account, signInAgain }: Allowed) {
  const router = useRouter();
  const { data, problem, reload } = useRemote(async () => {
    const [programs, mentorships] = await Promise.all([get<{ items: MentorProgram[] }>(account, "/v1/mentor-programs"), get<{ items: Mentorship[] }>(account, "/v1/mentorships")]);
    return { programs: programs.items.filter((p) => p.state === "open"), mentorships: mentorships.items };
  });
  const { act, busy, problem: failed } = useCommand(reload, { CONFLICT: t.askRefused });
  const [ending, setEnding] = useState<Mentorship | null>(null);
  return (
    <Screen back title={t.title}>
      <Trouble problem={failed ?? problem} onSignIn={signInAgain} onRetry={failed ? undefined : () => void reload()} />
      {!data ? (problem ? null : <Loading />) : (
        <>
          {data.mentorships.length > 0 ? (
            <View style={{ gap: 12 }}>
              <Txt variant="heading">{t.yours}</Txt>
              {data.mentorships.map((m) => {
                const other = m.you_asked ? m.mentor_name : m.alias;
                const answer = (accept: boolean) => void act(m.id, () => post(account, `/v1/mentorships/${m.id}/answer`, { accept }));
                return (
                  <Card key={m.id}>
                    <Txt variant="strong">{m.state === "requested" && !m.you_asked ? t.wants(other) : t.with(other)}</Txt>
                    <Txt tone="mutedText">{`${m.program_title}, ${m.organizer}`}</Txt>
                    <Txt>{[t.states[m.state] ?? m.state, m.state === "active" && m.ends_at ? t.until(dayOf(m.ends_at)) : null].filter(Boolean).join(", ")}</Txt>
                    {m.state === "requested" && !m.you_asked ? (
                      <>
                        <Button label={t.accept} accessibilityLabel={`${t.accept}: ${other}`} busy={busy === m.id} onPress={() => answer(true)} />
                        <Button kind="secondary" label={t.decline} accessibilityLabel={`${t.decline}: ${other}`} disabled={busy !== null} onPress={() => answer(false)} />
                      </>
                    ) : null}
                    {m.state === "active" && m.circle_id ? <Button label={t.open} accessibilityLabel={`${t.open}: ${other}`} onPress={() => router.push(`/online/circle/${m.circle_id}`)} /> : null}
                    {m.state === "active" || (m.state === "requested" && m.you_asked) ? <Button kind="danger" label={t.end} accessibilityLabel={`${t.end}: ${other}`} onPress={() => setEnding(m)} /> : null}
                  </Card>
                );
              })}
            </View>
          ) : null}
          <View style={{ gap: 4 }}>
            <Txt variant="heading">{t.programs}</Txt>
            {data.programs.length === 0 ? <Txt tone="mutedText">{t.none}</Txt> : null}
            {data.programs.map((p) => <RowLink key={p.id} label={p.title} detail={`${copy.online.programs.by(p.organizer)}. ${t.weeks(p.weeks)}.`} onPress={() => router.push(`/online/mentoring/${p.id}`)} />)}
          </View>
        </>
      )}
      <Dialog open={ending !== null} danger title={t.endTitle} body={t.endBody} confirm={t.end} onClose={() => setEnding(null)}
        onConfirm={() => { const { id } = ending!; setEnding(null); void act(id, () => post(account, `/v1/mentorships/${id}/end`)); }} />
    </Screen>
  );
}
