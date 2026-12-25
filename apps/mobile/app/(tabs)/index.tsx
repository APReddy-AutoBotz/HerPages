import { DEMO_ACTIVITIES, listingState, suggestActivities } from "@herpages/catalog";
import { addDays, civilDateOf, occurrences, type QuietHours } from "@herpages/domain";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy, deadlineText, longDate } from "@/copy";
import { chapterLabel, suggestedChapter } from "@/features/personas";
import { NO_QUIET_HOURS } from "@/features/quiet-hours";
import { useListings } from "@/online/listings";
import { Button, Card, CheckRow, Loading, RowLink, Screen, Txt } from "@/ui/kit";
import { PageCard, RuledSheet } from "@/ui/page-sheet";
import { useTheme } from "@/theme/theme";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";

export default function Today() {
  const t = copy.today;
  const router = useRouter();
  const { run } = useStore();
  const { simpleNavigation } = useTheme();
  const { profile, age, preferences, setPreferences, persona } = useVault();
  const [now] = useState(() => new Date());
  const today = civilDateOf(now);
  const yesterday = addDays(today, -1);
  const { listings } = useListings();

  const data = useVaultData(async (store) => {
    const quiet = (await store.getSetting<QuietHours>("quiet_hours")) ?? NO_QUIET_HOURS;
    const routines = (await store.listRoutines(yesterday)).filter((r) => r.enabled);
    const saved = new Set((await store.listSavedOpportunities()).map((s) => s.opportunityId));
    return {
      draft: await store.findDraft(null),
      goal: (await store.listGoals()).find((g) => g.status === "active") ?? null,
      // Yesterday is included because quiet hours can move a late routine into this morning.
      due: routines
        .flatMap((routine) => occurrences(routine.rule, quiet, yesterday, 2).filter((o) => o.date === today).map((occurrence) => ({ routine, occurrence })))
        .sort((a, b) => a.occurrence.time.localeCompare(b.occurrence.time)),
      activity: suggestActivities(DEMO_ACTIVITIES, { interests: await store.getInterests(), age }, await store.getActivityChoices())[0] ?? null,
      saved,
      latest: (await store.listPages({ limit: 1 }))[0] ?? null,
      answered: await store.getSetting<string>("chapter_offer_answered"),
    };
  }, `${today}:${age}`);

  if (!data) return <Screen tab><Loading /></Screen>;

  const closing = (listings ?? []).filter((l) => data.saved.has(l.id) && listingState(l, now) === "closing_soon");
  const suggestion = suggestedChapter(age);
  const offer = !persona && suggestion && suggestion !== preferences.chapter && data.answered !== suggestion ? suggestion : null;
  const answerOffer = (accept: boolean) =>
    run(async (store) => {
      await store.setSetting("chapter_offer_answered", offer);
      if (accept) await setPreferences({ chapter: offer });
    });
  const step = data.goal?.steps.find((s) => !s.doneAt);

  return (
    <Screen tab>
      <View>
        <Txt variant="title">{t.hello(profile.name)}</Txt>
        <Txt tone="mutedText">{`${copy.routines.weekdaysLong[now.getDay()]}, ${longDate(today)}`}</Txt>
      </View>

      <RuledSheet lines={2}>
        <Txt variant="heading" style={{ paddingRight: 44 }}>{data.draft ? t.draft : t.prompt}</Txt>
        <Button label={data.draft ? t.draftAction : t.write} onPress={() => router.push("/page/new")} style={{ alignSelf: "flex-start" }} />
      </RuledSheet>

      {offer ? (
        <Card style={{ marginTop: 8 }}>
          <Txt variant="heading">{t.chapterOffer(chapterLabel(offer))}</Txt>
          <Txt>{t.chapterBody}</Txt>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Button label={t.chapterTry} onPress={() => void answerOffer(true)} />
            <Button kind="secondary" label={t.chapterKeep} onPress={() => void answerOffer(false)} />
            <Button kind="quiet" label={t.chapterOther} onPress={() => router.push("/appearance")} />
          </View>
        </Card>
      ) : null}

      <View style={{ gap: 8, marginTop: 8 }}>
        <Txt variant="heading">{t.goal}</Txt>
        {data.goal ? (
          <>
            {step ? <CheckRow key={step.id} label={step.title} checked={false} onChange={() => void run((s) => s.setStepDone(step.id, true))} /> : <Txt>{t.goalNoSteps}</Txt>}
            <RowLink label={data.goal.title} detail={data.goal.reason || undefined} onPress={() => router.push(`/goals/${data.goal?.id}`)} />
          </>
        ) : (
          <>
            <Txt tone="mutedText">{t.goalNone}</Txt>
            <Button kind="secondary" label={t.goalAdd} onPress={() => router.push("/goals/new")} style={{ alignSelf: "flex-start" }} />
          </>
        )}
      </View>

      {data.due.length > 0 ? (
        <View style={{ gap: 12 }}>
          <Txt variant="heading">{t.routines}</Txt>
          {data.due.map(({ routine, occurrence }) => {
            const answer = routine.answers[occurrence.key];
            const respond = (value: "done" | "skipped" | null) => void run((s) => s.answerRoutine(routine.id, occurrence.key, value));
            return (
              <Card key={`${routine.id}:${occurrence.key}`}>
                <Txt variant="strong">{`${occurrence.time}  ${routine.title}`}</Txt>
                {occurrence.movedFrom ? <Txt variant="small" tone="mutedText">{copy.routines.moved(occurrence.time)}</Txt> : null}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
                  {answer ? (
                    <>
                      <Txt live>{answer === "done" ? copy.routines.did : copy.routines.skip}</Txt>
                      <Button kind="quiet" label={copy.routines.undo} onPress={() => respond(null)} />
                    </>
                  ) : (
                    <>
                      <Button label={copy.routines.did} icon="check" accessibilityLabel={`${copy.routines.did}: ${routine.title}`} onPress={() => respond("done")} />
                      <Button kind="secondary" label={copy.routines.skip} accessibilityLabel={`${copy.routines.skip}: ${routine.title}`} onPress={() => respond("skipped")} />
                    </>
                  )}
                </View>
              </Card>
            );
          })}
        </View>
      ) : null}

      <View style={{ gap: 4 }}>
        <Txt variant="heading">{t.activity}</Txt>
        {data.activity ? (
          <RowLink label={data.activity.activity.title} detail={[copy.activity.minutes(data.activity.activity.minutes), data.activity.reason].filter(Boolean).join(". ")} onPress={() => router.push(`/activity/${data.activity?.activity.id}`)} />
        ) : <Txt tone="mutedText">{t.activityNone}</Txt>}
      </View>

      {closing.length > 0 ? (
        <View style={{ gap: 4 }}>
          <Txt variant="heading">{t.deadlines}</Txt>
          {closing.map((l) => <RowLink key={l.id} label={l.title} detail={l.deadline ? deadlineText(l.deadline, l.timezone) : undefined} onPress={() => router.push(`/opportunity/${l.id}`)} />)}
        </View>
      ) : null}

      {data.latest ? (
        <View style={{ gap: 10 }}>
          <Txt variant="heading">{t.recent}</Txt>
          <PageCard page={data.latest} onPress={() => router.push(`/page/${data.latest?.id}`)} />
        </View>
      ) : null}

      {simpleNavigation ? (
        <View>
          <Txt variant="heading">{copy.appearance.moreOnToday}</Txt>
          <RowLink icon="discover" label={copy.tabs.discover} onPress={() => router.push("/discover")} />
          <RowLink icon="you" label={copy.tabs.you} onPress={() => router.push("/you")} />
        </View>
      ) : null}
    </Screen>
  );
}
