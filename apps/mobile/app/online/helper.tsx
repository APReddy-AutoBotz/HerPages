import { CONSTRAINTS, QUESTIONS } from "@herpages/assistance/request";
import { DEMO_ACTIVITIES } from "@herpages/catalog";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy, deadlineText } from "@/copy";
import { useListings } from "@/online/listings";
import { AgreeFirst, type Allowed, Permission, StopUsing } from "@/online/permission";
import { post, Trouble, useCommand } from "@/online/requests";
import { Button, Card, Chip, ChipRow, Field, Loading, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { useStore, useVaultData } from "@/vault/vault-provider";

const t = copy.online.helper;
type Question = keyof typeof QUESTIONS;
type Constraint = keyof typeof CONSTRAINTS;
type Ask = { purpose: "explain_opportunity"; opportunity_id: string; question: Question } | { purpose: "plan_goal"; goal: string; constraints: Constraint[] };
type Preview = { state: string; text?: string; provider?: string; model?: string; provider_keeps?: string; approval?: string };
type Draft =
  | { purpose: "explain_opportunity"; summary: string; known: string[]; unknown: string[]; next_steps: string[]; deadline: string | null; timezone: string }
  | { purpose: "plan_goal"; steps: { text: string; why: string }[]; activity_ids: string[]; unknown: string[] };
type Answer = { state: string; draft?: Draft; written_by?: string; sources?: { id: string; title: string; url: string }[]; limitations?: string[] };

export default function Helper() {
  return (
    <Permission title={t.title} purpose="adult_ai_selected" capability="adult_ai_selected" notice={t.notice} stopBody={t.stopBody}>
      {(allowed) => allowed.standing.consentId ? <Asking {...allowed} /> : (
        <Screen back title={t.title}>
          <Txt>{t.intro}</Txt>
          <AgreeFirst allowed={allowed} purpose="adult_ai_selected" notice={t.notice} />
        </Screen>
      )}
    </Permission>
  );
}

/** The goal and the listing arrive by id. Their text is read here and nothing is sent until she has seen it. */
function Asking(allowed: Allowed) {
  const { goal: goalId, listing: listingId } = useLocalSearchParams<{ goal?: string; listing?: string }>();
  const goal = useVaultData(async (store) => ({ of: goalId ? ((await store.listGoals()).find((g) => g.id === goalId) ?? null) : null }), `helper:${goalId ?? ""}`);
  const { listings } = useListings();
  if (!goal || !listings) return <Screen back title={t.title}><Loading /></Screen>;
  return <Conversation allowed={allowed} goal={goal.of} listing={listings.find((l) => l.id === listingId) ?? null} />;
}

function Conversation({ allowed, goal, listing }: { allowed: Allowed; goal: { id: string; title: string } | null; listing: { id: string; title: string } | null }) {
  const { account, signInAgain } = allowed;
  const router = useRouter();
  const { run } = useStore();
  const { act, busy, problem } = useCommand(undefined, { RATE_LIMITED: t.limit, CONFLICT: t.changed });
  const [wish, setWish] = useState(goal?.title ?? "");
  const [constraints, setConstraints] = useState<Constraint[]>([]);
  const [question, setQuestion] = useState<Question>("who_can_apply");
  const [missing, setMissing] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ ask: Ask; shown: Preview } | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [added, setAdded] = useState<number[]>([]);
  const [refused, setRefused] = useState<string | null>(null);

  const look = () => {
    if (!listing && wish.trim().length < 3) return setMissing(t.needGoal);
    setMissing(null);
    setRefused(null);
    const ask: Ask = listing ? { purpose: "explain_opportunity", opportunity_id: listing.id, question } : { purpose: "plan_goal", goal: wish.trim(), constraints };
    void act("look", async () => {
      const shown = await post<Preview>(account, "/v1/ai/previews", ask);
      if (shown.state === "ready") setPreview({ ask, shown });
      else setRefused(shown.state);
    });
  };
  const send = () => {
    const { ask, shown } = preview!;
    void act("send", async () => {
      // Once only: the service never sends the same question twice, so a repeat could not bring the answer.
      const result = await post<Answer>(account, "/v1/ai/requests", { ask, approval: shown.approval }, 1);
      setPreview(null);
      if (result.state === "answered") setAnswer(result);
      else setRefused(result.state);
    });
  };
  const add = (index: number, text: string) => act(`add-${index}`, async () => {
    await run((store) => store.addGoalStep(goal!.id, text));
    setAdded((now) => [...now, index]);
  });

  if (answer?.draft) {
    const { draft } = answer;
    const lines = (title: string, items: string[]) => items.length > 0 ? (
      <View style={{ gap: 6 }}>
        <Txt variant="heading">{title}</Txt>
        {items.map((item) => <Txt key={item}>{item}</Txt>)}
      </View>
    ) : null;
    return (
      <Screen key="answer" title={t.answer} onBack={() => setAnswer(null)}>
        <Notice tone="info">{t.notKept}</Notice>
        <Trouble problem={problem} onSignIn={signInAgain} />
        {draft.purpose === "plan_goal" ? (
          <>
            {draft.steps.map((step, index) => (
              <Card key={step.text}>
                <Txt variant="strong">{step.text}</Txt>
                <Txt tone="mutedText">{t.why(step.why)}</Txt>
                {goal ? (added.includes(index) ? <Txt live>{t.added}</Txt> : <Button kind="secondary" icon="plus" label={t.add} accessibilityLabel={`${t.add}: ${step.text}`} onPress={() => void add(index, step.text)} />) : null}
              </Card>
            ))}
            {draft.activity_ids.length > 0 ? (
              <View style={{ gap: 4 }}>
                <Txt variant="heading">{t.activities}</Txt>
                {DEMO_ACTIVITIES.filter((a) => draft.activity_ids.includes(a.id)).map((a) => <RowLink key={a.id} label={a.title} detail={a.purpose} onPress={() => router.push(`/activity/${a.id}`)} />)}
              </View>
            ) : null}
          </>
        ) : (
          <>
            <Txt>{draft.summary}</Txt>
            {lines(t.known, draft.known)}
            {lines(t.deadline, draft.deadline ? [deadlineText(draft.deadline, draft.timezone)] : [])}
            {lines(t.next, draft.next_steps)}
            {lines(t.source, (answer.sources ?? []).map((s) => `${s.title}. ${s.url}`))}
          </>
        )}
        {lines(t.unknown, draft.unknown)}
        <View style={{ gap: 4 }}>
          <Txt variant="small" tone="mutedText">{t.writtenBy(answer.written_by ?? "")}</Txt>
          {(answer.limitations ?? []).map((line) => <Txt key={line} variant="small" tone="mutedText">{line}</Txt>)}
        </View>
        <Button label={t.again} onPress={() => setAnswer(null)} />
      </Screen>
    );
  }

  if (preview) {
    const { ask, shown } = preview;
    const provider = shown.provider ?? "";
    return (
      <Screen key="preview" title={t.previewTitle} onBack={() => setPreview(null)}>
        <Txt>{t.previewBody(provider)}</Txt>
        <Card>
          <View style={{ gap: 2 }}>
            <Txt variant="small" tone="mutedText">{t.fromYou}</Txt>
            {(ask.purpose === "plan_goal" ? [ask.goal, ...ask.constraints.map((c) => CONSTRAINTS[c])] : [QUESTIONS[ask.question]]).map((line) => <Txt key={line}>{line}</Txt>)}
          </View>
          <View style={{ gap: 2 }}>
            <Txt variant="small" tone="mutedText">{t.fromUs}</Txt>
            <Txt>{ask.purpose === "plan_goal" ? t.ourActivities : t.theListing(listing?.title ?? "")}</Txt>
          </View>
        </Card>
        <View style={{ gap: 2 }}>
          <Txt variant="strong">{t.keeps}</Txt>
          <Txt>{shown.provider_keeps ?? ""}</Txt>
          <Txt variant="small" tone="mutedText">{t.model(shown.model ?? "")}</Txt>
        </View>
        <View style={{ gap: 6 }}>
          <Txt variant="strong">{t.exact}</Txt>
          <Card><Txt variant="small" selectable testID="disclosed">{shown.text ?? ""}</Txt></Card>
        </View>
        <Trouble problem={problem} onSignIn={signInAgain} />
        <Button label={busy === "send" ? t.asking : t.send(provider)} busy={busy === "send"} onPress={send} />
        <Button kind="secondary" label={t.change} onPress={() => setPreview(null)} />
      </Screen>
    );
  }

  return (
    <Screen back title={t.title}>
      <Txt>{t.intro}</Txt>
      {refused ? (
        <Notice tone={refused === "help_first" ? "warning" : "info"} action={refused === "help_first" ? <Button label={t.openHelp} onPress={() => router.push("/help")} /> : undefined}>
          {t.states[refused] ?? copy.common.somethingFailed}
        </Notice>
      ) : null}
      {listing ? (
        <>
          <Txt variant="heading">{listing.title}</Txt>
          <Txt variant="strong">{t.about}</Txt>
          <ChipRow radio label={t.about}>
            {(Object.keys(QUESTIONS) as Question[]).map((q) => <Chip key={q} radio label={QUESTIONS[q]} selected={question === q} onPress={() => setQuestion(q)} />)}
          </ChipRow>
        </>
      ) : (
        <>
          <Field label={t.goal} hint={t.goalHint} value={wish} onChangeText={setWish} error={missing} maxLength={200} />
          <View style={{ gap: 8 }}>
            <Txt variant="strong">{t.constraints}</Txt>
            <Txt variant="small" tone="mutedText">{t.most}</Txt>
            <ChipRow label={t.constraints}>
              {(Object.keys(CONSTRAINTS) as Constraint[]).map((c) => (
                <Chip key={c} label={CONSTRAINTS[c]} selected={constraints.includes(c)}
                  onPress={() => setConstraints((now) => (now.includes(c) ? now.filter((x) => x !== c) : now.length < 3 ? [...now, c] : now))} />
              ))}
            </ChipRow>
          </View>
        </>
      )}
      <Trouble problem={problem} onSignIn={signInAgain} />
      <Button label={t.look} busy={busy === "look"} onPress={look} />
      {listing ? null : <Txt tone="mutedText">{t.explainHow}</Txt>}
      <StopUsing allowed={allowed} body={t.stopBody} />
    </Screen>
  );
}
