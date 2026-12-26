import { kindOf, plantsOf } from "@herpages/plant";
import { ValidationError } from "@herpages/vault-core";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { copy, longDate } from "@/copy";
import { GoalForm } from "@/features/goal-form";
import { goalLeaves } from "@/features/growth";
import { Button, Card, CheckRow, Dialog, Empty, Field, Loading, Notice, Screen, Txt } from "@/ui/kit";
import { nameOf, Plant, useStanding } from "@/ui/plant";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";

export default function GoalDetail() {
  const t = copy.goals;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { run } = useStore();
  const { accountAllowed } = useVault();
  const goal = useVaultData(async (store) => (await store.listGoals()).find((g) => g.id === id) ?? null, id);
  const { width, height } = useWindowDimensions();
  const [named, setNamed] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [step, setStep] = useState("");
  const [error, setError] = useState<string | null>(null);
  const room = { width: Math.min(420, width - 32), height: Math.round(Math.max(230, Math.min(330, height * 0.36))) };
  const grown = goal ? goalLeaves(goal) : [];
  const plant = plantsOf(kindOf(goal?.area ?? null), grown.map((leaf) => leaf.item)).at(-1)!;
  const stand = useStanding(plant.kind, plant.leaves.length, room.width, room.height);
  if (!goal) return <Screen back>{goal === undefined ? <Loading /> : <Empty title={t.missing} body="" />}</Screen>;

  if (editing) {
    return (
      <Screen title={copy.common.edit} onBack={() => setEditing(false)}>
        <GoalForm goal={goal} onSave={async (input) => { await run((s) => s.updateGoal(id, input)); setEditing(false); }} />
      </Screen>
    );
  }

  const act = (work: Parameters<typeof run>[0]) => {
    setError(null);
    return run(work).then(() => true, (e: unknown) => {
      setError(e instanceof ValidationError && e.code === "too_many" ? t.tooManySteps : copy.common.somethingFailed);
      return false;
    });
  };
  const flowers = goal.reachedAt ? 1 : 0;
  const addStep = async () => {
    if (step.trim() && (await act((s) => s.addGoalStep(id, step)))) setStep("");
  };

  return (
    <Screen
      back
      head={
        <>
          <Txt variant="title">{goal.title}</Txt>
          <Txt variant="strong" live>{t.grown(grown.length, flowers)}</Txt>
        </>
      }
      plant={<Plant motion="goal" dew="stay" kind={plant.kind} leaves={plant.leaves} named={named ?? (grown.length || null)} onChoose={setNamed} label={copy.plant.label(grown.length, flowers)} width={room.width} height={room.height} />}
      stand={stand}
    >
      <Card>
        {goal.reason ? <Txt variant="hersBody">{goal.reason}</Txt> : null}
        <Txt tone="mutedText">{[t.status[goal.status], goal.targetDate ? `${t.target} ${longDate(goal.targetDate)}` : null].filter(Boolean).join(". ")}</Txt>
      </Card>
      <Card title={t.steps}>
        {goal.steps.map((s) => (
          <View key={s.id} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <CheckRow label={s.title} checked={s.doneAt !== null} onChange={(done) => void act((store) => store.setStepDone(s.id, done))} />
            <Button kind="quiet" label={copy.common.remove} accessibilityLabel={`${copy.common.remove}: ${s.title}`} onPress={() => void act((store) => store.deleteStep(s.id))} />
          </View>
        ))}
        <Field label={t.stepName} value={step} onChangeText={setStep} maxLength={200} onSubmitEditing={() => void addStep()} />
        <Button kind="secondary" icon="plus" label={t.stepAdd} disabled={!step.trim()} onPress={() => void addStep()} />
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {accountAllowed ? <Button kind="quiet" label={copy.online.helper.forGoal} onPress={() => router.push(`/online/helper?goal=${id}`)} /> : null}
      </Card>
      <Card style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {goal.status === "active" ? (
          <>
            <Button icon="check" label={t.finish} onPress={() => void act((s) => s.setGoalStatus(id, "done"))} />
            <Button kind="secondary" label={t.pause} onPress={() => void act((s) => s.setGoalStatus(id, "paused"))} />
          </>
        ) : (
          <Button label={goal.status === "paused" ? t.resume : t.reopen} onPress={() => void act((s) => s.setGoalStatus(id, "active"))} />
        )}
        <Button kind="secondary" label={copy.common.edit} onPress={() => setEditing(true)} />
        <Button kind="danger" label={copy.common.delete} onPress={() => setAsking(true)} />
      </Card>
      <Dialog
        open={asking} danger title={t.deleteTitle} body={t.deleteBody} confirm={copy.common.delete}
        onClose={() => setAsking(false)}
        onConfirm={() => void act((s) => s.deleteGoal(id)).then((ok) => { setAsking(false); if (ok) router.canGoBack() ? router.back() : router.replace("/goals"); })}
      />
    </Screen>
  );
}
