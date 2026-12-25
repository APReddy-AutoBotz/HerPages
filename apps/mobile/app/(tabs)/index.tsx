import { DEMO_ACTIVITIES, listingState, suggestActivities } from "@herpages/catalog";
import { addDays, civilDateOf, occurrences, type QuietHours } from "@herpages/domain";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy, dayAndMonth, deadlineText } from "@/copy";
import { chapterLabel, suggestedChapter } from "@/features/personas";
import { NO_QUIET_HOURS } from "@/features/quiet-hours";
import { ActivityRow } from "@/features/activity-row";
import { useListings } from "@/online/listings";
import { useTheme } from "@/theme/theme";
import { Button, Card, CheckRow, Loading, RowLink, Screen, Txt } from "@/ui/kit";
import { PageEdges, Paper, RuledLines } from "@/ui/book";
import { PageEntry } from "@/ui/page-sheet";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";

/** Enough to draw the thickness of the book; the exact count is asked for separately. */
const BOOK_LIMIT = 200;
/** Open ink above the greeting, where her Pages fall as drops. */
const INK = 170;

export default function Today() {
  const t = copy.today;
  const router = useRouter();
  const { run } = useStore();
  const { simpleNavigation, line } = useTheme();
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
      pages: await store.listPages({ limit: BOOK_LIMIT }),
      total: await store.countPages(),
      answered: await store.getSetting<string>("chapter_offer_answered"),
    };
  }, `${today}:${age}`);

  const cover = (
    <>
      <Txt tone="onCover">{`${copy.routines.weekdaysLong[now.getDay()]}, ${dayAndMonth(today)}`}</Txt>
      <Txt variant="hersGreeting" tone="onCover">{t.hello(profile.name)}</Txt>
    </>
  );
  if (!data) return <Screen tab marble={{ space: INK }} cover={cover}><Loading /></Screen>;
  const latest = data.pages[0];
  const book = [...data.pages].reverse();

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
    <Screen tab marble={{ space: INK, pages: book, total: data.total }} cover={cover} underCover={<PageEdges pages={book} total={data.total} onOpen={(id) => router.push(`/page/${id}`)} />}>
      <Paper>
        <Txt variant="hersTitle">{data.draft ? t.draft : t.prompt}</Txt>
        <RuledLines count={2} />
        <Button icon="pen" label={data.draft ? t.draftAction : t.write} onPress={() => router.push("/page/new")} style={{ alignSelf: "flex-start", marginTop: 6 }} />
      </Paper>

      {offer ? (
        <Card>
          <Txt variant="heading">{t.chapterOffer(chapterLabel(offer))}</Txt>
          <Txt>{t.chapterBody}</Txt>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Button label={t.chapterTry} onPress={() => void answerOffer(true)} />
            <Button kind="secondary" label={t.chapterKeep} onPress={() => void answerOffer(false)} />
            <Button kind="quiet" label={t.chapterOther} onPress={() => router.push("/appearance")} />
          </View>
        </Card>
      ) : null}

      <View style={{ gap: 6, marginTop: 12 }}>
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
        <View style={{ gap: 2, marginTop: 12 }}>
          <Txt variant="heading">{t.routines}</Txt>
          {data.due.map(({ routine, occurrence }) => {
            const answer = routine.answers[occurrence.key];
            const respond = (value: "done" | "skipped" | null) => void run((s) => s.answerRoutine(routine.id, occurrence.key, value));
            return (
              <View key={`${routine.id}:${occurrence.key}`} style={{ gap: 10, paddingVertical: 14, borderBottomWidth: 1, borderColor: line }}>
                <View style={{ flexDirection: "row", gap: 14 }}>
                  <Txt variant="heading" plain>{occurrence.time}</Txt>
                  <Txt variant="strong" style={{ flex: 1, paddingTop: 2 }}>{routine.title}</Txt>
                </View>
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
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={{ gap: 2, marginTop: 12 }}>
        <Txt variant="heading">{t.activity}</Txt>
        {data.activity ? (
          <ActivityRow activity={data.activity.activity} reason={data.activity.reason} onPress={() => router.push(`/activity/${data.activity?.activity.id}`)} />
        ) : <Txt tone="mutedText">{t.activityNone}</Txt>}
      </View>

      {closing.length > 0 ? (
        <View style={{ gap: 2, marginTop: 12 }}>
          <Txt variant="heading">{t.deadlines}</Txt>
          {closing.map((l) => <RowLink key={l.id} label={l.title} detail={l.deadline ? deadlineText(l.deadline, l.timezone) : undefined} onPress={() => router.push(`/opportunity/${l.id}`)} />)}
        </View>
      ) : null}

      {latest ? (
        <View style={{ marginTop: 12 }}>
          <Txt variant="heading">{t.recent}</Txt>
          <PageEntry alone page={latest} onPress={() => router.push(`/page/${latest.id}`)} />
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
