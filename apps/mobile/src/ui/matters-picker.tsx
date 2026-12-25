import { GOAL_AREAS, type GoalArea } from "@herpages/vault-core";
import { kindOf } from "@herpages/plant";
import { Pressable, StyleSheet, View } from "react-native";
import { copy } from "@/copy";
import { useTheme } from "@/theme/theme";
import { Icon } from "./icon";
import { Txt } from "./kit";
import { SmallPlant } from "./plant";

/** What matters to her, each with its own plant. Only she says it. It is never worked out from her words. */
export function MattersPicker({ label, value, onChange }: { label: string; value: GoalArea | null; onChange: (area: GoalArea | null) => void }) {
  const { colors, line, scale } = useTheme();
  const { areas, none } = copy.matters;
  return (
    <View role="radiogroup" aria-label={label} style={grid.wrap}>
      {[...GOAL_AREAS, null].map((area) => {
        const selected = area === value;
        return (
          <Pressable
            key={area ?? "none"} role="radio" aria-checked={selected} onPress={() => onChange(area)}
            style={[area ? grid.option : grid.none, area && { flexBasis: 140 * scale }, { backgroundColor: colors.surface, borderColor: selected ? colors.action : line, borderWidth: selected ? 2 : 1, margin: selected ? 0 : 1 }]}
          >
            {area ? <SmallPlant kind={kindOf(area)} count={9} size={112} /> : null}
            <Txt variant="strong" style={grid.words}>{area ? areas[area].title : none}</Txt>
            {area ? <Txt variant="small" tone="mutedText" style={grid.words}>{areas[area].body}</Txt> : null}
            {selected ? <View style={grid.tick}><Icon name="check" size={20} color={colors.action} /></View> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const grid = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: { flexGrow: 1, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 10, alignItems: "center", gap: 2 },
  none: { flexBasis: "100%", minHeight: 52, borderRadius: 22, alignItems: "center", justifyContent: "center", padding: 10 },
  words: { textAlign: "center" },
  tick: { position: "absolute", top: 10, right: 10 },
});
