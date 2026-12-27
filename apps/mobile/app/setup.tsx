import { ageOn, civilDateOf } from "@herpages/domain";
import type { GoalArea } from "@herpages/vault-core";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy } from "@/copy";
import { suggestedChapter } from "@/features/personas";
import { DEFAULT_PREFERENCES, ThemeProvider, useTheme, type ChapterId } from "@/theme/theme";
import { ChapterPicker } from "@/ui/chapter-picker";
import { Button, Card, CheckRow, DateField, Disc, Field, Notice, readDate, Screen, Txt } from "@/ui/kit";
import { MattersPicker } from "@/ui/matters-picker";
import { useVault } from "@/vault/vault-provider";

const STEPS = ["storage", "about", "matters", "look"] as const;
type Step = (typeof STEPS)[number];
const STORAGE_ICONS = ["device", "key", "shield"] as const;

function Bar({ done }: { done: boolean }) {
  const { colors } = useTheme();
  return <View style={{ flex: 1, maxWidth: 90, height: 6, borderRadius: 3, backgroundColor: done ? colors.action : colors.surface }} />;
}

export default function Setup() {
  const t = copy.setup;
  const router = useRouter();
  const { create, storageKind, opensForAnyone, preferences } = useVault();
  const { language } = preferences;
  const [step, setStep] = useState<Step>("storage");
  const [name, setName] = useState("");
  const [birth, setBirth] = useState("");
  const [adult, setAdult] = useState(false);
  const [errors, setErrors] = useState<{ birth?: string; adult?: string }>({});
  const [chapter, setChapter] = useState<ChapterId | null>(null);
  const [matters, setMatters] = useState<GoalArea | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  const birthDate = readDate(birth);
  const age = birthDate ? ageOn(birthDate, civilDateOf(new Date())) : null;

  const checkAbout = () => {
    if (birthDate === undefined || (birthDate && age === null)) return setErrors({ birth: t.badDate });
    if (age !== null && age < 18) return setErrors({ birth: t.minor });
    if (!adult) return setErrors({ adult: t.adultRequired });
    setErrors({});
    setStep("matters");
  };

  const finish = async () => {
    setState("busy");
    try {
      await create({ name: name.trim(), birthDate: birthDate ?? null }, { ...DEFAULT_PREFERENCES, language, chapter, matters });
    } catch {
      setState("failed");
    }
  };

  const back = () => (step !== "storage" ? setStep(STEPS[STEPS.indexOf(step) - 1]!) : router.canGoBack() ? router.back() : router.replace("/welcome"));

  return (
    <ThemeProvider preferences={{ ...DEFAULT_PREFERENCES, language, chapter }}>
    <Screen
      key={step}
      head={
        <>
          <Txt>{t.step(STEPS.indexOf(step) + 1, STEPS.length)}</Txt>
          <View aria-hidden style={{ flexDirection: "row", gap: 6 }}>
            {STEPS.map((id, i) => <Bar key={id} done={i <= STEPS.indexOf(step)} />)}
          </View>
          <Txt variant="title" style={{ marginTop: 6 }}>{{ storage: t.storageTitle, about: t.aboutTitle, matters: copy.matters.title, look: t.lookTitle }[step]}</Txt>
        </>
      }
      onBack={back}
      footer={
        step === "look" ? (
          <Button label={state === "busy" ? t.creating : t.create} busy={state === "busy"} onPress={() => void finish()} />
        ) : (
          <Button label={copy.common.continue} onPress={() => (step === "about" ? checkAbout() : setStep(step === "storage" ? "about" : "look"))} />
        )
      }
    >
      {step === "storage" ? (
        <>
          {storageKind === "demo_memory" ? <Notice tone="warning">{t.storageDemo}</Notice> : null}
          {opensForAnyone ? <Notice tone="warning">{t.noPhoneLock}</Notice> : null}
          {t.storage.map((item, i) => (
            <Card key={item.title} style={{ flexDirection: "row", gap: 14 }}>
              <Disc icon={STORAGE_ICONS[i] ?? "info"} />
              <View style={{ flex: 1, gap: 4 }}>
                <Txt variant="heading">{item.title}</Txt>
                <Txt>{item.body}</Txt>
              </View>
            </Card>
          ))}
        </>
      ) : null}
      {step === "about" ? (
        <>
          <Field label={t.name} hint={t.nameHint} optional value={name} onChangeText={setName} maxLength={60} autoCapitalize="words" />
          <DateField label={t.birth} hint={t.birthHint} optional value={birth} onChange={setBirth} error={errors.birth} />
          <View style={{ gap: 8 }}>
            <CheckRow label={t.adult} checked={adult} onChange={setAdult} />
            {errors.adult ? <Notice tone="danger">{errors.adult}</Notice> : null}
          </View>
        </>
      ) : null}
      {step === "matters" ? (
        <>
          <Txt>{copy.matters.body}</Txt>
          <MattersPicker label={copy.matters.title} value={matters} onChange={setMatters} />
        </>
      ) : null}
      {step === "look" ? (
        <>
          <Txt>{t.lookBody}</Txt>
          <ChapterPicker value={chapter} suggested={suggestedChapter(age)} onChange={setChapter} />
          {state === "failed" ? <Notice tone="danger">{t.failed}</Notice> : null}
        </>
      ) : null}
    </Screen>
    </ThemeProvider>
  );
}
