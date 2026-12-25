import { useRouter } from "expo-router";
import { View } from "react-native";
import type { Goal } from "@herpages/vault-core";
import { copy, longDate } from "@/copy";
import { Button, Empty, Loading, RowLink, Screen } from "@/ui/kit";
import { useVaultData } from "@/vault/vault-provider";

function detail(goal: Goal): string {
  const next = goal.steps.find((step) => !step.doneAt);
  return [copy.goals.status[goal.status], goal.targetDate ? longDate(goal.targetDate) : null, goal.status === "active" ? next?.title : null].filter(Boolean).join(". ");
}

export default function Goals() {
  const t = copy.goals;
  const router = useRouter();
  const goals = useVaultData((store) => store.listGoals(), "goals");
  const add = <Button icon="plus" label={t.add} onPress={() => router.push("/goals/new")} />;
  return (
    <Screen back title={t.title}>
      {!goals ? <Loading /> : goals.length === 0 ? <Empty title={t.empty} body={t.emptyBody}>{add}</Empty> : (
        <>
          <View>{goals.map((goal) => <RowLink key={goal.id} label={goal.title} detail={detail(goal)} onPress={() => router.push(`/goals/${goal.id}`)} />)}</View>
          {add}
        </>
      )}
    </Screen>
  );
}
