import { listingState, suggestActivities } from "@herpages/catalog";
import { addDays, civilDateOf, occurrences, type QuietHours } from "@herpages/domain";
import { kindOf, plantsOf } from "@herpages/plant";
import { getRecovery } from "@herpages/vault-archive";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { NEW_WORDS_SINCE } from "@/account/account";
import { copy, dayAndMonth, deadlineText } from "@/copy";
import { chapterLabel, suggestedChapter } from "@/features/personas";
import { NO_QUIET_HOURS } from "@/features/quiet-hours";
import { flowersIn, growthName } from "@/features/growth";
import { ActivityRow } from "@/features/activity-row";
import { useActivities } from "@/online/activities";
import { useListings } from "@/online/listings";
import { useTheme } from "@/theme/theme";
import { Button, Card, CheckRow, Group, Loading, RowLink, Screen, Txt } from "@/ui/kit";
import { Plant } from "@/ui/plant";
import { PageEntry } from "@/ui/page-sheet";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";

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
  const { activities } = useActivities();

  const data = useVaultData(async (store) => {
    const wordsSince = await store.getSetting<string>(NEW_WORDS_SINCE);
    const quiet = (await store.getSetting<QuietHours>("quiet_hours")) ?? NO_QUIET_HOURS;
    const routines = (await store.listRoutines(yesterday)).filter((r) => r.enabled);
    const saved = new Set((await store.listSavedOpportunities()).map((s) => s.opportunityId));
    return {
      needsNewWords: wordsSince !== null && ((await getRecovery(store))?.provedAt ?? "") <= wordsSince,
      draft: await store.findDraft(null),
      goal: (await store.listGoals()).find((g) => g.status === "active") ?? null,
      // Yesterday is included because quiet hours can move a late routine into this morning.
      due: routines
        .flatMap((routine) => occurrences(routine.rule, quiet, yesterday, 2).filter((o) => o.date === today).map((occurrence) => ({ routine, occurrence })))
        .sort((a, b) => a.occurrence.time.localeCompare(b.occurrence.time)),
      interests: await store.getInterests(),
      choices: await store.getActivityChoices(),
      saved,
      latest: await store.listPages({ limit: 1 }),
      grown: await store.listGrowth(),
      answered: await store.getSetting<string>("chapter_offer_answered"),
    };
  }, `${today}:${age}`);

  const words = (
    <>
      <Txt>{`${copy.routines.weekdaysLong[now.getDay()]}, ${dayAndMonth(today)}`}</Txt>
      <Txt variant="hersGreeting">{t.hello(profile.name)}</Txt>
    </>
  );
  if (!data || !activities) return <Screen tab head={words}><Loading /></Screen>;
  const latest = data.latest[0];
  const suggested = suggestActivities(activities, { interests: data.interests, age }, data.choices)[0];
  const { grown } = data, flowers = flowersIn(grown), newest = grown.at(-1);
  const plant = plantsOf(kindOf(preferences.matters), grown.map((one) => ({ ...one, title: growthName(one) }))).at(-1)!;
  const label = copy.plant.label(grown.length, flowers);
  const head = (
    <>
      {words}
      <View style={{ alignItems: "center" }}>
        <Plant kind={plant.kind} leaves={plant.leaves} numbered named={grown.length} onChoose={(leaf) => router.push(`/plant?leaf=${leaf}`)} label={label} width={Math.min(480, width - 32)} height={Math.max(210, Math.min(350, height * (scale > 1 ? 0.28 : 0.37)))} />
      </View>
      {newest ? (
        <RowLink label={copy.plant.count(grown.length, flowers)} detail={copy.plant.newest(grown.length, growthName(newest))} onPress={() => router.push("/plant")} />
      ) : <Txt style={{ textAlign: "center" }}>{copy.plant.none}</Txt>}
    </>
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

      {data.needsNewWords ? (
        <Card>
          <Txt variant="heading">{copy.family.takeOver.newWords}</Txt>
          <Txt>{copy.family.takeOver.newWordsBody}</Txt>
          <Button kind="secondary" label={copy.family.takeOver.newWordsAction} onPress={() => router.push("/encrypted-copy")} style={{ alignSelf: "flex-start" }} />
        </Card>
      ) : null}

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
        {suggested ? (
          <ActivityRow activity={suggested.activity} shared={suggested.shared} onPress={() => router.push(`/activity/${suggested.activity.id}`)} />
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
