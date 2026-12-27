import { serviceSettings } from "@/account/settings";
import { copy, offered, type Language } from "@/copy";
import { suggestedChapter } from "@/features/personas";
import type { Preferences } from "@/theme/theme";
import { ChapterPicker } from "@/ui/chapter-picker";
import { Card, Chip, ChipRow, Group, Screen, Toggle, Txt } from "@/ui/kit";
import { useVault } from "@/vault/vault-provider";

const NAMES = { en: "English", te: "తెలుగు" } as const;

function LanguageCard({ value, onChange }: { value: Language; onChange: (language: Language) => void }) {
  if (offered().length < 2) return null;
  return (
    <Card title={copy.language.title}>
      <ChipRow radio label={copy.language.title}>
        {offered().map((id) => <Chip key={id} radio label={NAMES[id]} selected={value === id} onPress={() => onChange(id)} />)}
      </ChipRow>
      <Txt variant="small" tone="mutedText">{copy.language.draft}{serviceSettings ? ` ${copy.language.partly}` : ""}</Txt>
    </Card>
  );
}

export default function Appearance() {
  const t = copy.appearance;
  const { preferences, setPreferences, age } = useVault();
  const set = (change: Partial<Preferences>) => void setPreferences(change);
  return (
    <Screen back title={t.title}>
      <LanguageCard value={preferences.language} onChange={(language) => set({ language })} />
      <Card title={t.text}>
        <ChipRow radio label={t.text}>
          {(["normal", "large", "larger"] as const).map((size) => <Chip key={size} radio label={t.sizes[size]} selected={preferences.textSize === size} onPress={() => set({ textSize: size })} />)}
        </ChipRow>
      </Card>
      <Card title={t.mode}>
        <ChipRow radio label={t.mode}>
          {(["system", "light", "dark"] as const).map((mode) => <Chip key={mode} radio label={t[mode]} selected={preferences.mode === mode} onPress={() => set({ mode })} />)}
        </ChipRow>
      </Card>
      <Group>
        <Toggle label={t.simple} body={t.simpleBody} value={preferences.simpleNavigation} onChange={(simpleNavigation) => set({ simpleNavigation })} />
        <Toggle label={t.motion} value={preferences.reduceMotion} onChange={(reduceMotion) => set({ reduceMotion })} />
      </Group>
      <Card title={t.chapter}>
        <Txt>{copy.setup.lookBody}</Txt>
        <ChapterPicker value={preferences.chapter} suggested={suggestedChapter(age)} onChange={(chapter) => set({ chapter })} />
      </Card>
    </Screen>
  );
}
