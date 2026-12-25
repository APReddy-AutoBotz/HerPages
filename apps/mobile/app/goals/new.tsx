import { useRouter } from "expo-router";
import { copy } from "@/copy";
import { GoalForm } from "@/features/goal-form";
import { Screen } from "@/ui/kit";
import { useStore } from "@/vault/vault-provider";

export default function NewGoal() {
  const router = useRouter();
  const { run } = useStore();
  return (
    <Screen back title={copy.goals.add}>
      <GoalForm goal={null} onSave={async (input) => router.replace(`/goals/${(await run((s) => s.createGoal(input))).id}`)} />
    </Screen>
  );
}
