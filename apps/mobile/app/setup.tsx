import { ageOn, civilDateOf } from "@herpages/domain";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy } from "@/copy";
import { suggestedChapter } from "@/features/personas";
import { DEFAULT_PREFERENCES, ThemeProvider, type ChapterId } from "@/theme/theme";
import { ChapterPicker } from "@/ui/chapter-picker";
import { Button, CheckRow, DateField, Field, Notice, readDate, Screen, Txt } from "@/ui/kit";
import { useVault } from "@/vault/vault-provider";

const STEPS = ["storage", "about", "look"] as const;
type Step = (typeof STEPS)[number];

export default function Setup() {
  const t = copy.setup;
  const router = useRouter();
  const { create, storageKind } = useVault();
  const [step, setStep] = useState<Step>("storage");
  const [name, setName] = useState("");
  const [birth, setBirth] = useState("");
  const [adult, setAdult] = useState(false);
  const [errors, setErrors] = useState<{ birth?: string; adult?: string }>({});
  const [chapter, setChapter] = useState<ChapterId | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  const birthDate = readDate(birth);
  const age = birthDate ? ageOn(birthDate, civilDateOf(new Date())) : null;

  const checkAbout = () => {
    if (birthDate === undefined || (birthDate && age === null)) return setErrors({ birth: t.badDate });
    if (age !== null && age < 18) return setErrors({ birth: t.minor });
    if (!adult) return setErrors({ adult: t.adultRequired });
    setErrors({});
    setStep("look");
  };

  const finish = async () => {
    setState("busy");
    try {
      await create({ name: name.trim(), birthDate: birthDate ?? null }, { ...DEFAULT_PREFERENCES, chapter });
    } catch {
      setState("failed");
    }
  };

  const back = () => (step === "look" ? setStep("about") : step === "about" ? setStep("storage") : router.canGoBack() ? router.back() : router.replace("/welcome"));

  return (
    <ThemeProvider preferences={{ ...DEFAULT_PREFERENCES, chapter }}>
    <Screen
      key={step}
      marble={{ space: 70 }}
      cover={
        <>
          <Txt tone="onCover">{t.step(STEPS.indexOf(step) + 1, STEPS.length)}</Txt>
          <Txt variant="title" tone="onCover">{{ storage: t.storageTitle, about: t.aboutTitle, look: t.lookTitle }[step]}</Txt>
        </>
      }
      onBack={back}
      footer={
        step === "look" ? (
          <Button label={state === "busy" ? t.creating : t.create} busy={state === "busy"} onPress={() => void finish()} />
        ) : (
          <Button label={copy.common.continue} onPress={() => (step === "storage" ? setStep("about") : checkAbout())} />
        )
      }
    >
      {step === "storage" ? (
        <>
          {storageKind === "demo_memory" ? <Notice tone="warning">{t.storageDemo}</Notice> : null}
          {t.storage.map((item) => (
            <View key={item.title} style={{ gap: 4 }}>
              <Txt variant="heading">{item.title}</Txt>
              <Txt>{item.body}</Txt>
            </View>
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
