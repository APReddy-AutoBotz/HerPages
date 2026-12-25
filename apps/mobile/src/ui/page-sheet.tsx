import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { Page } from "@herpages/vault-core";
import { copy, longDate } from "@/copy";
import { useTheme } from "@/theme/theme";
import { useVault } from "@/vault/vault-provider";
import { Icon, type IconName } from "./icon";
import { Txt } from "./kit";

/** The ribbon marks milestones and today's open sheet, in the chosen chapter's colour. */
export function Ribbon({ color, height = 44 }: { color: string; height?: number }) {
  return (
    <View aria-hidden style={{ position: "absolute", top: -1, right: 22, width: 20 }}>
      <View style={{ height, backgroundColor: color }} />
      <View style={{ width: 0, height: 0, borderTopWidth: 9, borderTopColor: color, borderLeftWidth: 10, borderRightWidth: 10, borderLeftColor: color, borderRightColor: color, borderBottomWidth: 9, borderBottomColor: "transparent", marginTop: -9 }} />
    </View>
  );
}

/** A ruled sheet of paper: the one decorated surface in the app. */
export function RuledSheet({ children, lines = 3, ribbon = true }: { children: ReactNode; lines?: number; ribbon?: boolean }) {
  const { colors, chapter, line } = useTheme();
  return (
    <View>
      <View aria-hidden style={[sheet.under, { backgroundColor: chapter.accent2, right: -5, bottom: -8, left: 12 }]} />
      <View aria-hidden style={[sheet.under, { backgroundColor: chapter.accent1, right: -2, bottom: -4, left: 6 }]} />
      <View style={[sheet.top, { backgroundColor: colors.surface, borderColor: line }]}>
        {ribbon ? <Ribbon color={chapter.warm} height={56} /> : null}
        {children}
        <View aria-hidden style={{ gap: 27, paddingTop: 6 }}>
          {Array.from({ length: lines }, (_, i) => (
            <View key={i} style={{ height: 1, backgroundColor: line }} />
          ))}
        </View>
      </View>
    </View>
  );
}

export function PageCard({ page, onPress }: { page: Page; onPress: () => void }) {
  const { colors, chapter, line } = useTheme();
  const title = page.title || copy.pages.untitled;
  return (
    <Pressable
      role="link"
      onPress={onPress}
      style={({ pressed }) => [sheet.card, { backgroundColor: colors.surface, borderColor: line, opacity: pressed ? 0.75 : 1 }]}
    >
      {page.isMilestone ? <Ribbon color={chapter.warm} height={26} /> : null}
      <Txt variant="small" tone="mutedText">{longDate(page.occurredOn)}</Txt>
      <Txt variant="strong" style={{ paddingRight: page.isMilestone ? 40 : 0 }}>{title}</Txt>
      {page.body ? <Txt numberOfLines={2} tone="mutedText">{page.body}</Txt> : null}
      {page.isMilestone || page.tags.length > 0 ? (
        <Txt variant="small" tone="mutedText">{[...(page.isMilestone ? [copy.pages.milestone] : []), ...page.tags].join(", ")}</Txt>
      ) : null}
    </Pressable>
  );
}

/** Says where an item is, in words. */
export function StorageChip({ label }: { label: keyof typeof copy.labels }) {
  const { colors } = useTheme();
  const { storageKind } = useVault();
  const failed = label === "save_failed" || label === "backup_failed";
  const icon: IconName = failed ? "alert" : "device";
  const text = label === "on_this_device" && storageKind === "demo_memory" ? copy.labelDemo : copy.labels[label];
  return (
    <View style={[sheet.chip, { borderColor: failed ? colors.danger : colors.border }]}>
      <Icon name={icon} size={16} color={failed ? colors.danger : colors.mutedText} />
      <Txt variant="small" tone={failed ? "danger" : "mutedText"} live testID="storage-label">{text}</Txt>
    </View>
  );
}

const sheet = StyleSheet.create({
  under: { position: "absolute", top: 8, borderRadius: 6 },
  top: { borderRadius: 6, borderWidth: 1, padding: 22, paddingBottom: 26, gap: 16, overflow: "hidden" },
  card: { borderRadius: 6, borderWidth: 1, padding: 18, gap: 6, overflow: "hidden" },
  chip: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
});
