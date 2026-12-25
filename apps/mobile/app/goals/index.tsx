import { kindOf } from "@herpages/plant";
import { useRouter } from "expo-router";
import type { Goal } from "@herpages/vault-core";
import { copy, longDate } from "@/copy";
import { goalLeaves } from "@/features/growth";
import { Button, Empty, Group, Loading, RowLink, Screen } from "@/ui/kit";
import { SmallPlant } from "@/ui/plant";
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
          <Group>{goals.map((goal) => <RowLink key={goal.id} lead={<SmallPlant kind={kindOf(goal.area)} count={goalLeaves(goal).length} flower={goal.reachedAt !== null} size={76} />} label={goal.title} detail={detail(goal)} onPress={() => router.push(`/goals/${goal.id}`)} />)}</Group>
          {add}
        </>
      )}
    </Screen>
  );
}
