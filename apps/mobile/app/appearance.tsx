import { copy } from "@/copy";
import { suggestedChapter } from "@/features/personas";
import type { Preferences } from "@/theme/theme";
import { ChapterPicker } from "@/ui/chapter-picker";
import { Card, Chip, ChipRow, Group, Screen, Toggle, Txt } from "@/ui/kit";
import { useVault } from "@/vault/vault-provider";

export default function Appearance() {
  const t = copy.appearance;
  const { preferences, setPreferences, age } = useVault();
  const set = (change: Partial<Preferences>) => void setPreferences(change);
  return (
    <Screen back title={t.title}>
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
