import { listingState, suggestActivities } from "@herpages/catalog";
import { addDays, civilDateOf, occurrences, type QuietHours } from "@herpages/domain";
import { kindOf, plantsOf } from "@herpages/plant";
import { getRecovery } from "@herpages/vault-archive";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NEW_WORDS_SINCE } from "@/account/account";
import { copy, dayAndMonth, deadlineText } from "@/copy";
import { chapterLabel, suggestedChapter } from "@/features/personas";
import { NO_QUIET_HOURS } from "@/features/quiet-hours";
import { flowersIn, growthName } from "@/features/growth";
import { ActivityRow } from "@/features/activity-row";
import { useActivities } from "@/online/activities";
import { useListings } from "@/online/listings";
import { useTheme } from "@/theme/theme";
import { Between, Button, Card, CheckRow, Glass, Group, Loading, RowLink, Screen, Txt, UNDER_POT, useFocusRing } from "@/ui/kit";
import { Flower, Plant, useStanding } from "@/ui/plant";
import { PageEntry } from "@/ui/page-sheet";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";

export default function Today() {
  const t = copy.today;
  const router = useRouter();
  const { run } = useStore();
  const { simpleNavigation, scale } = useTheme();
  const { width, height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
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
  // Her plant takes what the greeting above it and the glass below it leave, so that she can write without scrolling.
  const room = { width: Math.min(480, width - 32), height: Math.round(Math.max(200, Math.min(480, height - top - bottom - 345 - (scale - 1) * 360))) };
  const grown = data?.grown ?? [];
  const plant = plantsOf(kindOf(preferences.matters), grown.map((one) => ({ ...one, title: growthName(one) }))).at(-1)!;
  const stand = useStanding(plant.kind, plant.leaves.length, room.width, room.height);
  if (!data || !activities) return <Screen tab head={words} plant={<View style={{ height: room.height }} />} stand={stand}><Loading /></Screen>;
  const latest = data.latest[0];
  const suggested = suggestActivities(activities, { interests: data.interests, age }, data.choices)[0];
  const flowers = flowersIn(grown);
  const hers = (
    <Plant
      kind={plant.kind} leaves={plant.leaves} dew="pass" label={copy.plant.label(grown.length, flowers)} empty={copy.plant.none}
      onOpen={(leaf) => router.push(`/plant?leaf=${leaf}`)} width={room.width} height={room.height}
    />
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
    <Screen tab head={words} plant={hers} stand={stand}>
      {/* The glass stands on the table in front of the pot. */}
      <Glass rises style={{ marginTop: -(UNDER_POT + stand + 6) }}>
        <Txt variant="hersAsk" level={2}>{data.draft ? t.draft : t.prompt}</Txt>
        {/* Where the two do not fit side by side, the button comes first: writing must never need scrolling. */}
        <View style={{ flexDirection: "row", flexWrap: "wrap-reverse", alignItems: "center", justifyContent: "space-between", columnGap: 12, rowGap: 8 }}>
          {grown.length > 0 ? <Count leaves={grown.length} flowers={flowers} onPress={() => router.push("/plant")} /> : <View />}
          <Button icon="pen" label={data.draft ? t.draftAction : t.write} onPress={() => router.push("/page/new")} style={{ flexGrow: grown.length > 0 ? 0 : 1 }} />
        </View>
      </Glass>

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

/** How many leaves she has, large on the glass. It opens her whole plant, where every leaf is named. */
function Count({ leaves, flowers, onPress }: { leaves: number; flowers: number; onPress: () => void }) {
  const { ring, handlers } = useFocusRing();
  return (
    <Pressable role="link" aria-label={copy.plant.opens(leaves, flowers)} onPress={onPress} {...handlers} style={({ pressed }) => [{ flexDirection: "row", alignItems: "baseline", gap: 7, minHeight: 48, paddingRight: 6, borderRadius: 12, opacity: pressed ? 0.7 : 1 }, ring]}>
      <Txt variant="score" plain>{leaves}</Txt>
      <Between />
      <Txt variant="onGlass">{copy.plant.leavesWord(leaves)}</Txt>
      {flowers > 0 ? (
        <>
          <Between />
          <View style={{ marginLeft: 5, marginBottom: -3 }}><Flower size={24} /></View>
          <Txt variant="onGlass">{flowers}</Txt>
        </>
      ) : null}
    </Pressable>
  );
}
