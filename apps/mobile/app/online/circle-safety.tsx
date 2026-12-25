import { useState } from "react";
import { View } from "react-native";
import { copy, dayOf } from "@/copy";
import { type Allowed, Permission } from "@/online/permission";
import { get, post, Trouble, useCommand, useRemote } from "@/online/requests";
import { Button, Card, Field, Loading, Notice, Screen, Txt } from "@/ui/kit";

const t = copy.online.circles;

interface Decision {
  id: string; circle: string; your_words: string; action: string; reason: string; decided_at: string; suspended_until: string | null;
  appeal_until: string; state: string; appeal_outcome: string | null; appeal_reason: string | null;
}

/** Open whatever is switched on, and after she stopped: a decision can still be questioned and a person unblocked. */
export default function CircleSafety() {
  return <Permission title={t.safety} purpose="adult_community" capability={null} notice={t.notice}>{(allowed) => <Loaded {...allowed} />}</Permission>;
}

function Loaded({ account, signInAgain }: Allowed) {
  const { data, problem, reload } = useRemote(async () => {
    const [reports, blocks, decisions] = await Promise.all([
      get<{ items: { category: string; created_at: string; looked_at: boolean }[] }>(account, "/v1/reports"),
      get<{ items: { member_id: string; alias: string }[] }>(account, "/v1/blocks"),
      get<{ items: Decision[] }>(account, "/v1/moderation/decisions")]);
    return { reports: reports.items, blocks: blocks.items, decisions: decisions.items };
  });
  const { act, busy, problem: failed } = useCommand(reload);
  return (
    <Screen back title={t.safety}>
      <Trouble problem={failed ?? problem} onSignIn={signInAgain} onRetry={failed ? undefined : () => void reload()} />
      {!data ? (problem ? null : <Loading />) : (
        <>
          <View style={{ gap: 12 }}>
            <Txt variant="heading">{t.decisions}</Txt>
            {data.decisions.length === 0 ? <Txt tone="mutedText">{t.noDecisions}</Txt> : null}
            {data.decisions.map((d) => <DecisionCard key={d.id} decision={d} busy={busy === d.id} onAppeal={(text) => act(d.id, () => post(account, `/v1/moderation/decisions/${d.id}/appeal`, { text }))} />)}
          </View>
          <View style={{ gap: 12 }}>
            <Txt variant="heading">{t.blocks}</Txt>
            {data.blocks.length === 0 ? <Txt tone="mutedText">{t.noBlocks}</Txt> : null}
            {data.blocks.map((b) => (
              <View key={b.member_id} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Txt variant="strong" style={{ flex: 1 }}>{b.alias}</Txt>
                <Button kind="quiet" label={t.unblock} accessibilityLabel={`${t.unblock}: ${b.alias}`} busy={busy === b.member_id} onPress={() => void act(b.member_id, () => post(account, `/v1/members/${b.member_id}/unblock`))} />
              </View>
            ))}
          </View>
          <View style={{ gap: 12 }}>
            <Txt variant="heading">{t.reports}</Txt>
            {data.reports.length === 0 ? <Txt tone="mutedText">{t.noReports}</Txt> : null}
            {data.reports.map((r) => (
              <View key={r.created_at}>
                <Txt variant="strong">{`${t.concerns[r.category] ?? t.concerns.other}, ${dayOf(r.created_at)}`}</Txt>
                <Txt variant="small" tone="mutedText">{r.looked_at ? t.looked : t.notLooked}</Txt>
              </View>
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

function DecisionCard({ decision: d, busy, onAppeal }: { decision: Decision; busy: boolean; onAppeal: (text: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const mayAppeal = d.state === "actioned" && Date.parse(d.appeal_until) > Date.now();
  return (
    <Card>
      <Txt variant="strong">{t.actions[d.action] ?? d.action}</Txt>
      <Txt variant="small" tone="mutedText">{t.inCircle(d.circle, dayOf(d.decided_at))}</Txt>
      {d.suspended_until ? <Txt>{t.suspendedUntil(dayOf(d.suspended_until))}</Txt> : null}
      <Txt variant="small" tone="mutedText">{t.reason}</Txt>
      <Txt>{d.reason}</Txt>
      <Txt variant="small" tone="mutedText">{t.youWrote}</Txt>
      <Txt>{d.your_words}</Txt>
      {d.state === "appealed" ? <Notice tone="info">{t.appealed}</Notice> : null}
      {d.appeal_outcome ? <Notice tone="info">{`${t.outcome[d.appeal_outcome] ?? ""} ${d.appeal_reason ?? ""}`.trim()}</Notice> : null}
      {!mayAppeal ? null : open ? (
        <>
          <Field label={t.appealText} hint={t.appealHint} value={text} onChangeText={setText} multiline minHeight={96} maxLength={2000} />
          <Button label={t.appealSend} busy={busy} disabled={text.trim().length < 3} onPress={() => void onAppeal(text.trim())} />
        </>
      ) : (
        <>
          <Button kind="secondary" label={t.appeal} onPress={() => setOpen(true)} />
          <Txt variant="small" tone="mutedText">{t.appealUntil(dayOf(d.appeal_until))}</Txt>
        </>
      )}
    </Card>
  );
}
