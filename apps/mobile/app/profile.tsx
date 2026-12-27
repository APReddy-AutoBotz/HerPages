import { ageOn, civilDateOf } from "@herpages/domain";
import { useState } from "react";
import { copy } from "@/copy";
import { Button, DateField, Field, Notice, readDate, Screen, Txt } from "@/ui/kit";
import { MattersPicker } from "@/ui/matters-picker";
import { useVault } from "@/vault/vault-provider";

export default function Profile() {
  const t = copy.profile;
  const { profile, setProfile, persona, child, preferences, setPreferences } = useVault();
  const [name, setName] = useState(profile.name);
  const [birth, setBirth] = useState(profile.birthDate ?? "");
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "saved" | "failed">("idle");
  const words = child ? { name: copy.family.name, nameHint: copy.family.nameHint, birth: copy.family.birth, birthHint: copy.family.birthHint } : copy.setup;
  const submit = async () => {
    setState("idle");
    const birthDate = readDate(birth);
    const age = birthDate ? ageOn(birthDate, civilDateOf(new Date())) : null;
    if (birthDate === undefined || (birthDate && age === null)) return setError(copy.setup.badDate);
    if (child && !name.trim()) return setError(copy.family.needName);
    if (child && age === null) return setError(copy.family.needBirth);
    if (child && age !== null && age >= 18) return setError(copy.family.tooOld);
    // Changing a birthday must not turn an adult vault into an under-18 one. Samples are invented people.
    if (!persona && !child && age !== null && age < 18) return setError(copy.setup.minor);
    setError(null);
    try {
      await setProfile({ name: name.trim(), birthDate });
      setState("saved");
    } catch {
      setState("failed");
    }
  };
  return (
    <Screen back title={t.title}>
      <Field label={words.name} hint={words.nameHint} optional={!child} value={name} onChangeText={setName} maxLength={60} autoCapitalize="words" />
      <DateField label={words.birth} hint={words.birthHint} optional={!child} value={birth} onChange={setBirth} error={error} />
      {birth && !child ? <Button kind="quiet" label={t.clearBirth} onPress={() => setBirth("")} style={{ alignSelf: "flex-start" }} /> : null}
      {state === "saved" ? <Notice tone="success">{persona ? copy.labelDemo : t.saved}</Notice> : null}
      {state === "failed" ? <Notice tone="danger">{copy.common.somethingFailed}</Notice> : null}
      <Button label={copy.common.save} onPress={() => void submit()} />
      <Txt variant="heading" style={{ marginTop: 14 }}>{copy.matters.title}</Txt>
      <Txt>{copy.matters.body}</Txt>
      <MattersPicker label={copy.matters.title} value={preferences.matters} onChange={(matters) => void setPreferences({ matters })} />
    </Screen>
  );
}
