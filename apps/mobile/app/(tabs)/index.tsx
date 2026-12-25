import { DEMO_ACTIVITIES, listingState, suggestActivities } from "@herpages/catalog";
import { addDays, civilDateOf, occurrences, type QuietHours } from "@herpages/domain";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { copy, dayAndMonth, deadlineText } from "@/copy";
import { chapterLabel, suggestedChapter } from "@/features/personas";
import { NO_QUIET_HOURS } from "@/features/quiet-hours";
import { ActivityRow } from "@/features/activity-row";
import { useListings } from "@/online/listings";
import { useTheme } from "@/theme/theme";
import { Button, Card, CheckRow, Group, Loading, RowLink, Screen, Txt } from "@/ui/kit";
import { Beside, Plant } from "@/ui/plant";
import { PageEntry } from "@/ui/page-sheet";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";

/** Enough for the fullest plant; the exact count is asked for separately. */
const PLANT_LIMIT = 200;

export default function Today() {
  const t = copy.today;
  const router = useRouter();
  const { run } = useStore();
  const { simpleNavigation, scale } = useTheme();
  const { width, height } = useWindowDimensions();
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
      pages: await store.listPages({ limit: PLANT_LIMIT }),
      total: await store.countPages(),
      answered: await store.getSetting<string>("chapter_offer_answered"),
    };
  }, `${today}:${age}`);

  const words = (
    <>
      <Txt>{`${copy.routines.weekdaysLong[now.getDay()]}, ${dayAndMonth(today)}`}</Txt>
      <Txt variant="hersGreeting">{t.hello(profile.name)}</Txt>
    </>
  );
  if (!data) return <Screen tab head={words}><Loading /></Screen>;
  const latest = data.pages[0];
  const book = [...data.pages].reverse();
  // A long name or large letters need the whole width, so the plant then stands below them.
  const room = scale === 1 && width >= 350 && profile.name.split(" ").every((part) => part.length <= 8);
  const across = Math.min(width, 640);
  const size = room ? { width: Math.min(260, across * 0.56), height: Math.max(230, Math.min(330, height * 0.36)) } : { width: Math.min(280, across - 40), height: scale > 1 ? 150 : Math.max(170, Math.min(280, height * 0.3)) };
  const head = (
    <Beside room={room} plant={<Plant pages={book} label={copy.plant.label(data.total)} {...size} />}>
      <View style={[{ gap: 6 }, room && { minHeight: size.height, paddingRight: size.width - 34 }]}>
        {words}
        <View style={{ marginTop: 6 }}>
          {data.total > 0 ? <Txt variant="strong">{copy.pages.count(data.total)}</Txt> : null}
          <Txt variant="small">{data.total > 0 ? copy.plant.each : copy.plant.none}</Txt>
        </View>
      </View>
    </Beside>
  );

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
    <Screen tab rooted head={head}>
      <Card style={{ gap: 16 }}>
        <Txt variant="hersAsk" level={2}>{data.draft ? t.draft : t.prompt}</Txt>
        <Button icon="pen" label={data.draft ? t.draftAction : t.write} onPress={() => router.push("/page/new")} />
      </Card>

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

      {data.goal ? (
        <Group title={t.goal}>
          {step ? <View style={{ paddingVertical: 8 }}><CheckRow key={step.id} label={step.title} checked={false} onChange={() => void run((s) => s.setStepDone(step.id, true))} /></View> : <Txt style={{ paddingVertical: 12 }}>{t.goalNoSteps}</Txt>}
          <RowLink icon="goal" label={data.goal.title} detail={data.goal.reason || undefined} onPress={() => router.push(`/goals/${data.goal?.id}`)} />
        </Group>
      ) : (
        <Card title={t.goal}>
          <Txt>{t.goalNone}</Txt>
          <Button kind="secondary" label={t.goalAdd} onPress={() => router.push("/goals/new")} style={{ alignSelf: "flex-start" }} />
        </Card>
      )}

      {data.due.length > 0 ? (
        <Group title={t.routines}>
          {data.due.map(({ routine, occurrence }) => {
            const answer = routine.answers[occurrence.key];
            const respond = (value: "done" | "skipped" | null) => void run((s) => s.answerRoutine(routine.id, occurrence.key, value));
            return (
              <View key={`${routine.id}:${occurrence.key}`} style={{ gap: 10, paddingVertical: 14 }}>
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
        </Group>
      ) : null}

      <Group title={t.activity}>
        {data.activity ? (
          <ActivityRow activity={data.activity.activity} reason={data.activity.reason} onPress={() => router.push(`/activity/${data.activity?.activity.id}`)} />
        ) : <Txt tone="mutedText" style={{ paddingVertical: 12 }}>{t.activityNone}</Txt>}
      </Group>

      {closing.length > 0 ? (
        <Group title={t.deadlines}>
          {closing.map((l) => <RowLink icon="clock" key={l.id} label={l.title} detail={l.deadline ? deadlineText(l.deadline, l.timezone) : undefined} onPress={() => router.push(`/opportunity/${l.id}`)} />)}
        </Group>
      ) : null}

      {latest ? (
        <Group title={t.recent}>
          <PageEntry alone page={latest} onPress={() => router.push(`/page/${latest.id}`)} />
        </Group>
      ) : null}

      {simpleNavigation ? (
        <Group title={copy.appearance.moreOnToday}>
          <RowLink icon="discover" label={copy.tabs.discover} onPress={() => router.push("/discover")} />
          <RowLink icon="you" label={copy.tabs.you} onPress={() => router.push("/you")} />
        </Group>
      ) : null}
    </Screen>
  );
}
