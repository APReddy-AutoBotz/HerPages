import { Pressable, StyleSheet, View } from "react-native";
import { copy } from "@/copy";
import { CHAPTERS } from "@/features/personas";
import { chapterPalette, useTheme, type ChapterId } from "@/theme/theme";
import { Icon } from "./icon";
import { Txt } from "./kit";

/** Every chapter is open to everyone; a suggestion is only a label. */
export function ChapterPicker({ value, suggested, onChange }: { value: ChapterId | null; suggested: ChapterId | null; onChange: (id: ChapterId | null) => void }) {
  const { colors, line } = useTheme();
  const options: { id: ChapterId | null; label: string }[] = [{ id: null, label: copy.setup.neutral }, ...CHAPTERS];
  return (
    <View role="radiogroup" aria-label={copy.appearance.chapter} style={grid.wrap}>
      {options.map(({ id, label }) => {
        const palette = chapterPalette(id);
        const selected = id === value;
        const hint = id !== null && id === suggested ? copy.setup.suggested : null;
        return (
          <Pressable
            key={label}
            role="radio"
            aria-checked={selected}
            onPress={() => onChange(id)}
            style={[grid.option, { borderColor: selected ? colors.action : line, borderWidth: selected ? 2 : 1, margin: selected ? 0 : 1, backgroundColor: colors.surface }]}
          >
            <View aria-hidden style={grid.swatch}>
              <View style={{ flex: 3, backgroundColor: palette.accent1 }} />
              <View style={{ flex: 2, backgroundColor: palette.accent2 }} />
              <View style={{ flex: 1, backgroundColor: palette.warm }} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt variant="strong">{label}</Txt>
              {hint ? <Txt variant="small" tone="mutedText">{hint}</Txt> : null}
            </View>
            {selected ? <Icon name="check" size={20} color={colors.action} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const grid = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: { flexGrow: 1, flexBasis: 150, minHeight: 64, borderRadius: 12, padding: 10, flexDirection: "row", alignItems: "center", gap: 10 },
  swatch: { width: 28, height: 40, borderRadius: 3, overflow: "hidden" },
});
