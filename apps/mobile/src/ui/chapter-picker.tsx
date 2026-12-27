import { roomOf } from "@herpages/design-tokens";
import { Pressable, StyleSheet, View } from "react-native";
import { copy } from "@/copy";
import { chapterLabel, CHAPTERS } from "@/features/personas";
import { useTheme, type ChapterId } from "@/theme/theme";
import { Icon } from "./icon";
import { Txt } from "./kit";

/** The two colours of a chapter's room: its wall, and the sun that falls across it from the right. */
export function Swatch({ chapter, size }: { chapter: ChapterId | null; size: number }) {
  const { dark } = useTheme();
  const { wall, light } = roomOf(chapter, dark);
  return (
    <View aria-hidden style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: wall, overflow: "hidden" }}>
      <View style={{ position: "absolute", left: size * 0.34, top: -size * 0.3, width: size * 0.34, height: size * 1.6, backgroundColor: light, transform: [{ rotate: "42deg" }] }} />
    </View>
  );
}

/** Every chapter is open to everyone; a suggestion is only a label. */
export function ChapterPicker({ value, suggested, onChange }: { value: ChapterId | null; suggested: ChapterId | null; onChange: (id: ChapterId | null) => void }) {
  const { colors, line, scale } = useTheme();
  const options: { id: ChapterId | null; label: string }[] = [{ id: null, label: copy.setup.neutral }, ...CHAPTERS.map(({ id }) => ({ id, label: chapterLabel(id) }))];
  return (
    <View role="radiogroup" aria-label={copy.appearance.chapter} style={grid.wrap}>
      {options.map(({ id, label }) => {
        const selected = id === value;
        const hint = id !== null && id === suggested ? copy.setup.suggested : null;
        return (
          <Pressable
            key={label}
            role="radio"
            aria-checked={selected}
            onPress={() => onChange(id)}
            style={[grid.option, { flexBasis: 150 * scale, borderColor: selected ? colors.action : line, borderWidth: selected ? 2 : 1, margin: selected ? 0 : 1, backgroundColor: colors.surface }]}
          >
            <Swatch chapter={id} size={44} />
            <View style={{ flex: 1 }}>
              <Txt variant="strong">{label}</Txt>
              {hint ? <Txt variant="small" tone="mutedText">{hint}</Txt> : null}
            </View>
            {selected ? <View style={grid.tick}><Icon name="check" size={18} color={colors.action} /></View> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const grid = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: { flexGrow: 1, minHeight: 76, borderRadius: 20, padding: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  tick: { position: "absolute", top: 7, right: 9 },
});
