import { useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { copy, dayOf } from "@/copy";
import { useActivities } from "@/online/activities";
import { Button, Empty, Loading, Notice, Screen, Txt } from "@/ui/kit";
import { useStore, useVaultData } from "@/vault/vault-provider";

export default function ActivityDetail() {
  const t = copy.activity;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { run } = useStore();
  const choice = useVaultData(async (store) => (await store.getActivityChoices()).get(id) ?? null, id);
  const { activities, find } = useActivities();
  if (!activities) return <Screen back><Loading /></Screen>;
  const activity = find(id);
  if (!activity) return <Screen back><Empty title={t.missing} body="" /></Screen>;
  const choose = (value: "done" | "skipped" | null) => void run((store) => store.setActivityChoice(id, value));

  return (
    <Screen back title={activity.title}>
      <Txt>{activity.purpose}</Txt>
      <Txt tone="mutedText">{`${t.minutes(activity.minutes)}. ${t.ages(activity.minAge, activity.maxAge)}.`}</Txt>
      <View style={{ gap: 4 }}>
        <Txt variant="heading">{t.need}</Txt>
        <Txt>{activity.materials}</Txt>
      </View>
      <View style={{ gap: 8 }}>
        <Txt variant="heading">{t.steps}</Txt>
        {activity.steps.map((step, index) => (
          <View key={step} style={{ flexDirection: "row", gap: 12 }}>
            <Txt variant="strong">{`${index + 1}`}</Txt>
            <Txt style={{ flex: 1 }}>{step}</Txt>
          </View>
        ))}
      </View>
      <View style={{ gap: 4 }}>
        <Txt variant="heading">{t.adapt}</Txt>
        <Txt>{activity.adaptations}</Txt>
      </View>
      {activity.safety ? <Notice tone="warning">{`${t.safety}: ${activity.safety}`}</Notice> : null}
      <View>
        <Txt variant="small" tone="mutedText">{`${t.source}: ${activity.source}`}</Txt>
        <Txt variant="small" tone="mutedText">{activity.review.state === "demo" ? t.unreviewed : t.reviewed(dayOf(activity.review.reviewedOn))}</Txt>
      </View>
      {choice ? (
        <Notice tone={choice === "done" ? "success" : "info"} action={<Button kind="secondary" label={t.again} onPress={() => choose(null)} />}>{choice === "done" ? t.doneNote : t.skipNote}</Notice>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Button style={{ flexGrow: 1 }} icon="check" label={t.did} onPress={() => choose("done")} />
          <Button style={{ flexGrow: 1 }} kind="secondary" label={t.skip} onPress={() => choose("skipped")} />
        </View>
      )}
      {choice === "done" ? <Button label={t.reflect} onPress={() => router.push({ pathname: "/page/new", params: { activity: activity.id } })} /> : null}
    </Screen>
  );
}
