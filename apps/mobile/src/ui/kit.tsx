import { Children, Fragment, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, Animated, BackHandler, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { room } from "@herpages/design-tokens";
import { parseCivilDate } from "@herpages/domain";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { copy, PREVIEW } from "@/copy";
import { Ground, usePaper, useTheme } from "@/theme/theme";
import { useVault } from "@/vault/vault-provider";
import { Cover } from "./cover";
import { FrostSource, Pane } from "./frost";
import { Icon, type IconName } from "./icon";
import { Room } from "./room";

/** One family name per weight: Android draws a false bold when `fontWeight` meets a named font file. */
const APP = "AnekText", APP_BOLD = "AnekTextBold", DISPLAY = "AnekDisplay", HERS = "TiroHers", HERS_ITALIC = "TiroHersItalic";

/** The app speaks in Anek. Her name, her Pages and the space she writes in are set in Tiro. */
const TYPE = {
  display: { fontFamily: DISPLAY, fontSize: 40, lineHeight: 43, letterSpacing: -0.4 },
  title: { fontFamily: DISPLAY, fontSize: 32, lineHeight: 36, letterSpacing: -0.2 },
  heading: { fontFamily: DISPLAY, fontSize: 23, lineHeight: 28 },
  body: { fontFamily: APP, fontSize: 17, lineHeight: 26 },
  strong: { fontFamily: APP_BOLD, fontSize: 17, lineHeight: 25 },
  small: { fontFamily: APP, fontSize: 15, lineHeight: 21 },
  smallStrong: { fontFamily: APP_BOLD, fontSize: 15, lineHeight: 21 },
  /** Narrow enough for five names in a row on a small phone. */
  tab: { fontFamily: DISPLAY, fontSize: 14, lineHeight: 17 },
  hersGreeting: { fontFamily: HERS, fontSize: 42, lineHeight: 48, letterSpacing: -0.6 },
  hersTitle: { fontFamily: HERS, fontSize: 30, lineHeight: 38, letterSpacing: -0.3 },
  hersAsk: { fontFamily: HERS, fontSize: 24, lineHeight: 30, letterSpacing: -0.2 },
  hersHeading: { fontFamily: HERS, fontSize: 21, lineHeight: 27 },
  hersBody: { fontFamily: HERS, fontSize: 19, lineHeight: 32 },
  hersSmall: { fontFamily: HERS, fontSize: 16, lineHeight: 24 },
  hersAside: { fontFamily: HERS_ITALIC, fontSize: 19, lineHeight: 28 },
  numeral: { fontFamily: DISPLAY, fontSize: 64, lineHeight: 62, letterSpacing: -1 },
  /** How many leaves she has, on the glass in front of her plant. */
  score: { fontFamily: DISPLAY, fontSize: 40, lineHeight: 42, letterSpacing: -0.6 },
  /** The few small words that stand on glass. Bold at this size counts as large lettering, which glass needs. */
  onGlass: { fontFamily: APP_BOLD, fontSize: 19, lineHeight: 25 },
} as const satisfies Record<string, TextStyle>;

/** Anek Latin has no Telugu letters. */
const IN_TELUGU: Record<string, string> = { [APP]: "AnekTelugu", [APP_BOLD]: "AnekTeluguBold", [DISPLAY]: "AnekTeluguBold", [HERS_ITALIC]: HERS };
/** Telugu letters stand on top of each other, so tight headings would cut them off. */
// The height the letters were drawn for. An iPhone cuts off the top of anything lower.
const TELUGU_LINE = 1.5;

const PAGE_HEADINGS: readonly string[] = ["display", "title", "hersGreeting", "hersTitle"];
const FIGURES: readonly string[] = ["numeral", "score"];

export function useType(variant: keyof typeof TYPE): TextStyle {
  const { scale, language } = useTheme();
  const base = TYPE[variant];
  // Large lettering already reads easily, so it grows less than the words people need enlarged.
  const grow = base.fontSize > 28 ? 1 + (scale - 1) * 0.5 : scale;
  const telugu = language === "te";
  // Telugu words are long. Headings give a little so that they break less often.
  const fontSize = base.fontSize * grow * (telugu && base.fontSize > 28 ? 0.82 : 1);
  const figures = FIGURES.includes(variant);
  const lineHeight = telugu && !figures ? Math.max(base.lineHeight * grow * (fontSize / (base.fontSize * grow)), fontSize * TELUGU_LINE) : base.lineHeight * grow;
  return { ...base, ...(telugu && !figures ? { fontFamily: IN_TELUGU[base.fontFamily] ?? base.fontFamily, letterSpacing: 0 } : {}), fontSize, lineHeight, includeFontPadding: false } as TextStyle;
}

interface TxtProps {
  variant?: keyof typeof TYPE;
  tone?: "text" | "mutedText" | "action" | "danger" | "success" | "warning" | "onAction";
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  live?: boolean;
  selectable?: boolean;
  /** Looks like a heading but is not one, such as the day beside a Page. */
  plain?: boolean;
  level?: 1 | 2;
  testID?: string;
  /** For the name of a field: pressing it puts the cursor in the field. It is no button and no stop for a keyboard. */
  onPress?: () => void;
}

export function Txt({ variant = "body", tone = "text", children, style, numberOfLines, live, selectable, plain, level: asked, testID, onPress }: TxtProps) {
  const { colors } = useTheme();
  const type = useType(variant);
  const level = plain ? undefined : asked ? asked : PAGE_HEADINGS.includes(variant) ? 1 : variant === "heading" ? 2 : undefined;
  return (
    <Text
      testID={testID}
      numberOfLines={numberOfLines}
      selectable={selectable}
      onPress={onPress}
      {...(level ? { role: "heading", "aria-level": level } : {})}
      {...(live ? { "aria-live": "polite" } : {})}
      style={[type, { color: colors[tone] }, style]}
    >
      {children}
    </Text>
  );
}

/** Focus ring for keyboard users; React Native has no `:focus-visible` style, so the browser is asked. */
export function useFocusRing() {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return {
    // A finger or mouse already knows where it is. Text fields always match, so they always show it.
    handlers: { onFocus: (event: { target: unknown }) => setFocused(Platform.OS !== "web" || (event.target as Element).matches(":focus-visible")), onBlur: () => setFocused(false) },
    ring: focused ? ({ outlineColor: colors.focus, outlineStyle: "solid", outlineWidth: 3, outlineOffset: 2 } as ViewStyle) : null,
  };
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "quiet" | "danger";
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Button({ label, onPress, kind = "primary", icon, disabled, busy, accessibilityLabel, style }: ButtonProps) {
  const { colors } = useTheme();
  const { ring, handlers } = useFocusRing();
  const type = useType("strong");
  const strong = colors.action;
  const fill = { primary: strong, secondary: "transparent", quiet: "transparent", danger: "transparent" }[kind];
  const ink = { primary: colors.onAction, secondary: strong, quiet: strong, danger: colors.danger }[kind];
  return (
    <Pressable
      role="button"
      aria-label={accessibilityLabel ?? label}
      aria-disabled={disabled || busy}
      aria-busy={busy}
      disabled={disabled || busy}
      onPress={onPress}
      {...handlers}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: fill, borderColor: kind === "secondary" ? strong : kind === "danger" ? colors.danger : "transparent", opacity: disabled ? 0.5 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
        kind === "primary" && !disabled && !pressed && styles.raised,
        kind === "quiet" && styles.buttonQuiet,
        ring,
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={ink} aria-label={copy.common.loading} /> : icon ? <Icon name={icon} color={ink} size={20} /> : null}
      <Text style={[type, { color: ink, flexShrink: 1, textAlign: "center" }, kind === "quiet" && !icon && { textDecorationLine: "underline" }]}>{label}</Text>
    </Pressable>
  );
}

/** A selectable chip. State is carried by a tick and a filled shape, not by colour alone. */
export function Chip({ label, selected, onPress, radio }: { label: string; selected: boolean; onPress: () => void; radio?: boolean }) {
  const { colors } = useTheme();
  const { ring, handlers } = useFocusRing();
  const type = useType(selected ? "smallStrong" : "small");
  const ink = selected ? colors.onAction : colors.text;
  return (
    <Pressable
      role={radio ? "radio" : "checkbox"}
      aria-checked={selected}
      aria-label={label}
      onPress={onPress}
      {...handlers}
      style={[styles.chip, { borderColor: selected ? colors.action : colors.border, backgroundColor: selected ? colors.action : colors.surface }, ring]}
    >
      {selected ? <Icon name="check" color={ink} size={16} /> : null}
      <Text style={[type, { color: ink, flexShrink: 1 }]}>{label}</Text>
    </Pressable>
  );
}

/** A statement or step to tick. The empty box shows it can be ticked. */
export function CheckRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const { colors } = useTheme();
  const { ring, handlers } = useFocusRing();
  return (
    <Pressable role="checkbox" aria-checked={checked} aria-label={label} onPress={() => onChange(!checked)} {...handlers} style={[styles.checkRow, ring]}>
      <View style={[styles.box, { borderColor: checked ? colors.action : colors.border, backgroundColor: checked ? colors.action : colors.surface }]}>
        {checked ? <Icon name="check" color={colors.onAction} size={18} /> : null}
      </View>
      <Txt style={{ flex: 1 }}>{label}</Txt>
    </Pressable>
  );
}

export function ChipRow({ children, label, radio }: { children: ReactNode; label: string; radio?: boolean }) {
  return (
    <View role={radio ? "radiogroup" : "group"} aria-label={label} style={styles.wrap}>
      {children}
    </View>
  );
}

/** One choice out of a few, side by side in one track. */
export function Switcher<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (id: T) => void }) {
  const { tint } = useTheme();
  return (
    <View role="radiogroup" aria-label={label} style={[styles.track3, { backgroundColor: tint }]}>
      {options.map((option) => <SwitcherOption key={option.id} label={option.label} selected={option.id === value} onPress={() => onChange(option.id)} />)}
    </View>
  );
}

function SwitcherOption({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const { ring, handlers } = useFocusRing();
  const type = useType(selected ? "smallStrong" : "small");
  return (
    <Pressable role="radio" aria-checked={selected} aria-label={label} onPress={onPress} {...handlers} style={[styles.switcher, selected && [styles.lifted, { backgroundColor: colors.action }], ring]}>
      <Text style={[type, { color: selected ? colors.onAction : colors.text, textAlign: "center" }]}>{label}</Text>
    </Pressable>
  );
}

/** Filters stay on one line and scroll sideways, so results are never pushed off the first screen. */
export function FilterRow({ children, label }: { children: ReactNode; label: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters} contentContainerStyle={{ paddingHorizontal: 16 }} keyboardShouldPersistTaps="handled">
      <View role="group" aria-label={label} style={{ flexDirection: "row", gap: 8, paddingVertical: 3 }}>{children}</View>
    </ScrollView>
  );
}

interface FieldProps extends Pick<TextInputProps, "value" | "onChangeText" | "placeholder" | "multiline" | "keyboardType" | "autoCapitalize" | "maxLength" | "autoFocus" | "inputMode" | "autoCorrect" | "autoComplete" | "onSubmitEditing"> {
  label: string;
  hint?: string;
  error?: string | null;
  hideLabel?: boolean;
  optional?: boolean;
  minHeight?: number;
  secure?: boolean;
  /** Set in her lettering, on bare paper: the title and the body of a Page. */
  hers?: "title" | "body";
  /** Shows a magnifier and keeps the label inside the box, where it is still read aloud. */
  search?: boolean;
}

export function Field({ label, hint, error, hideLabel, optional, minHeight, secure, hers, search, ...input }: FieldProps) {
  // The box to write in is paper wherever it lies. Its name above it takes the colour of the ground.
  const { colors } = usePaper();
  const { ring, handlers } = useFocusRing();
  const type = useType(hers === "title" ? "hersTitle" : hers === "body" ? "hersBody" : "body");
  const id = useId();
  // Pressing the name of a field is as good as pressing the field.
  const box = useRef<TextInput>(null);
  return (
    <View style={{ gap: 6 }}>
      {hideLabel || hers || search ? null : (
        <Txt variant="strong" onPress={() => box.current?.focus()}>
          {label}
          {optional ? ` (${copy.common.optional})` : ""}
        </Txt>
      )}
      {hint ? <Txt variant="small" tone="mutedText">{hint}</Txt> : null}
      <TextInput
        ref={box}
        placeholder={search ? label : undefined}
        {...input}
        {...handlers}
        secureTextEntry={secure}
        aria-label={label}
        aria-describedby={error ? id : undefined}
        aria-invalid={error ? true : undefined}
        accessibilityHint={error ?? hint}
        placeholderTextColor={colors.mutedText}
        textAlignVertical={input.multiline ? "top" : "center"}
        style={[type, styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: error ? colors.danger : colors.border, minHeight: minHeight ?? 54 }, hers && [styles.inputHers, { borderColor: error ? colors.danger : "transparent" }], search && styles.inputSearch, ring]}
      />
      {search ? <View aria-hidden pointerEvents="none" style={styles.magnifier}><Icon name="search" size={22} color={colors.mutedText} /></View> : null}
      {error ? <FieldError id={id}>{error}</FieldError> : null}
    </View>
  );
}

/** Three short number boxes: quicker than a calendar for a date fifty years ago. */
export function DateField({ label, hint, error, value, onChange, optional }: { label: string; hint?: string; error?: string | null; value: string; onChange: (value: string) => void; optional?: boolean }) {
  const [year = "", month = "", day = ""] = value.split("-");
  const set = (parts: { y?: string; m?: string; d?: string }) => {
    const digits = (text: string) => text.replace(/\D/g, "");
    const next = [digits(parts.y ?? year), digits(parts.m ?? month), digits(parts.d ?? day)];
    onChange(next.every((part) => part === "") ? "" : next.join("-"));
  };
  const box = { keyboardType: "number-pad", hideLabel: false } as const;
  return (
    <View role="group" aria-label={label} style={{ gap: 6 }}>
      <Txt variant="strong">{label}{optional ? ` (${copy.common.optional})` : ""}</Txt>
      {hint ? <Txt variant="small" tone="mutedText">{hint}</Txt> : null}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><Field {...box} label={copy.common.day} value={day} maxLength={2} onChangeText={(d) => set({ d })} /></View>
        <View style={{ flex: 1 }}><Field {...box} label={copy.common.month} value={month} maxLength={2} onChangeText={(m) => set({ m })} /></View>
        <View style={{ flex: 1.5 }}><Field {...box} label={copy.common.year} value={year} maxLength={4} onChangeText={(y) => set({ y })} /></View>
      </View>
      {error ? <FieldError>{error}</FieldError> : null}
    </View>
  );
}

/** Turns typed boxes into a stored date. Empty is null; anything else that is not a real date is undefined. */
export function readDate(value: string): string | null | undefined {
  if (value === "") return null;
  const [year = "", month = "", day = ""] = value.split("-");
  const civil = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return parseCivilDate(civil) ? civil : undefined;
}

function FieldError({ children, id }: { children: string; id?: string }) {
  const { colors } = useTheme();
  return (
    <View nativeID={id} style={styles.row}>
      <Icon name="alert" color={colors.danger} size={18} />
      <Txt variant="small" tone="danger" live style={{ flex: 1 }}>{children}</Txt>
    </View>
  );
}

export function Toggle({ label, body, value, onChange }: { label: string; body?: string; value: boolean; onChange: (value: boolean) => void }) {
  const { colors } = useTheme();
  const { ring, handlers } = useFocusRing();
  return (
    <Pressable role="switch" aria-checked={value} aria-label={label} accessibilityHint={body} onPress={() => onChange(!value)} {...handlers} style={[styles.toggle, ring]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="strong">{label}</Txt>
        {body ? <Txt variant="small" tone="mutedText">{body}</Txt> : null}
      </View>
      <View style={[styles.track, { backgroundColor: value ? colors.action : colors.surface, borderColor: value ? colors.action : colors.border }]}>
        <View style={[styles.thumb, { backgroundColor: value ? colors.onAction : colors.border, alignSelf: value ? "flex-end" : "flex-start" }]}>
          {value ? <Icon name="check" color={colors.action} size={14} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

/**
 * One thing with its words. On a page it is a quiet panel in a breath of the chapter's colour. On the wall or the
 * table it is a sheet of paper of its own. `title` says in a few words what it is.
 */
export function Card({ title, children, style }: { title?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { ground, grounds, panel, dark, line } = useTheme();
  const paper = grounds.paper.colors;
  const look = ground === "wall" ? [styles.sheet, { backgroundColor: dark ? paper.surface : paper.background }] : [{ backgroundColor: panel }, dark && { borderWidth: 1, borderColor: line }];
  return (
    <Ground on="paper">
      <View style={[styles.card, look, style]}>
        {title ? <CardTitle>{title}</CardTitle> : null}
        {children}
      </View>
    </Ground>
  );
}

const CardTitle = ({ children }: { children: string }) => <Txt variant="smallStrong" tone="mutedText" level={2}>{children}</Txt>;

/** A card of rows, with a quiet line between them. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const rows = Children.toArray(children);
  if (rows.length === 0) return null;
  return (
    <Card style={styles.group}>
      {title ? <View style={{ paddingTop: 12 }}><CardTitle>{title}</CardTitle></View> : null}
      {rows.map((row, i) => (
        <Fragment key={i}>
          {i > 0 ? <Rule /> : null}
          {row}
        </Fragment>
      ))}
    </Card>
  );
}

function Rule() {
  const { line } = useTheme();
  return <View aria-hidden style={{ height: 1, backgroundColor: line }} />;
}

/** A picture of what a row is about, in a soft circle of the chapter's colour. */
export function Disc({ icon }: { icon: IconName }) {
  const { colors, tint } = useTheme();
  return <View aria-hidden style={[styles.disc, { backgroundColor: tint }]}><Icon name={icon} color={colors.action} /></View>;
}

/** A day, drawn the way a wall calendar shows it. */
export function DateTile({ day, month, year }: { day: string; month: string; year?: string }) {
  const { colors, tint, scale } = useTheme();
  const wide = 54 * Math.min(scale, 1.25);
  return (
    <View style={[styles.tile, { width: wide, backgroundColor: tint }]}>
      <Txt variant="heading" plain>{day}</Txt>
      <Txt variant="small" style={{ fontSize: 14 * Math.min(scale, 1.25), lineHeight: 17 * Math.min(scale, 1.25), color: colors.text }}>{month}</Txt>
      {year ? <Txt variant="small" style={{ fontSize: 14 * Math.min(scale, 1.25), lineHeight: 17 * Math.min(scale, 1.25), color: colors.text }}>{year}</Txt> : null}
    </View>
  );
}

/** A row that opens something: a picture, what it is, and an arrow. */
export function RowButton({ lead, children, onPress }: { lead?: ReactNode; children: ReactNode; onPress: () => void }) {
  const { colors } = useTheme();
  const { ring, handlers } = useFocusRing();
  return (
    <Pressable role="link" onPress={onPress} {...handlers} style={({ pressed }) => [styles.rowLink, { opacity: pressed ? 0.6 : 1 }, ring]}>
      {lead}
      <View style={{ flex: 1, gap: 2 }}>{children}</View>
      <Icon name="forward" color={colors.mutedText} size={20} />
    </Pressable>
  );
}

export function RowLink({ label, detail, onPress, icon, lead }: { lead?: ReactNode; label: string; detail?: string; onPress: () => void; icon?: IconName }) {
  return (
    <RowButton onPress={onPress} lead={lead ?? (icon ? <Disc icon={icon} /> : undefined)}>
      <Txt variant="strong">{label}</Txt>
      {detail ? <Txt variant="small" tone="mutedText">{detail}</Txt> : null}
    </RowButton>
  );
}

/** A short link at the top of a screen, for what must never need scrolling. */
export function PillLink(props: { label: string; icon: IconName; onPress: () => void }) {
  return <Ground on="paper"><Pill {...props} /></Ground>;
}

function Pill({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  const { colors } = useTheme();
  const { ring, handlers } = useFocusRing();
  return (
    <Pressable role="link" onPress={onPress} {...handlers} style={({ pressed }) => [styles.pill, { backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 }, ring]}>
      <Icon name={icon} color={colors.action} size={20} />
      <Txt variant="strong" style={{ flexShrink: 1 }}>{label}</Txt>
    </Pressable>
  );
}

interface NoticeProps { tone: "info" | "success" | "warning" | "danger"; children: ReactNode; action?: ReactNode }

/** Its own colour says what kind of news it is, so it is the same wherever it lies. */
export function Notice(props: NoticeProps) {
  return <Ground on="paper"><NoticeBox {...props} /></Ground>;
}

function NoticeBox({ tone, children, action }: NoticeProps) {
  const { colors } = useTheme();
  const look = {
    info: { bg: colors.surface, ink: "text", icon: "info" },
    success: { bg: colors.successSurface, ink: "success", icon: "check" },
    warning: { bg: colors.warningSurface, ink: "warning", icon: "alert" },
    danger: { bg: colors.dangerSurface, ink: "danger", icon: "alert" },
  } as const;
  const { bg, ink, icon } = look[tone];
  return (
    <View style={[styles.notice, { backgroundColor: bg }]}>
      <View style={styles.row}>
        <Icon name={icon} color={colors[ink]} size={20} />
        <Txt variant="small" tone={ink} live style={{ flex: 1 }}>{children}</Txt>
      </View>
      {action}
    </View>
  );
}

export function Empty({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <View style={{ gap: 12, paddingVertical: 24 }}>
      <Txt variant="heading">{title}</Txt>
      <Txt tone="mutedText">{body}</Txt>
      {children}
    </View>
  );
}

export function Loading() {
  const { colors } = useTheme();
  return (
    <View role="status" style={{ padding: 32 }}>
      <ActivityIndicator color={colors.action} aria-label={copy.common.loading} />
    </View>
  );
}

/** Persistent, plain statement of what kind of data is on screen. */
function ContextBanner() {
  const { persona, child, profile, storageKind, status } = useVault();
  const { colors, language } = useTheme();
  const kind = storageKind === "demo_memory" ? copy.banner.demoBrowser : status === "open" && PREVIEW ? copy.banner.preview : null;
  const text = persona
    ? `${persona.guardianView ? `${copy.you.childContext}. ` : ""}${copy.banner.demoPersona(persona.label)}`
    : child ? [copy.family.banner(profile.name), kind].filter(Boolean).join(" ") : kind;
  if (!text) return null;
  return (
    <View style={styles.banner}>
      <View style={[styles.column, styles.bannerInner]}>
        <Icon name="info" size={16} color={colors.mutedText} />
        <Txt variant="small" tone="mutedText" style={{ flex: 1, fontSize: 14, lineHeight: language === "te" ? 22 : 19 }}>{text}</Txt>
      </View>
    </View>
  );
}

/**
 * A space between two pieces of lettering in one link. Nobody sees it. What checks a page for screen readers reads the
 * pieces of a link as one run of letters, and without the space "10" and "leaves" are the word "10leaves", which is
 * in nobody's name for the link. A phone reads the pieces one by one and needs none.
 */
export const Between = () => (Platform.OS === "web" ? <Text style={styles.between}> </Text> : null);

/** A sheet of glass in front of the wall. What stands on it is pearl, and large enough to read on any light behind it. */
export function Glass({ children, style, rises }: { children: ReactNode; style?: StyleProp<ViewStyle>; rises?: boolean }) {
  const { wall, grounds, reduceMotion } = useTheme();
  // It is set down in front of the pot. Only its place changes: glass that fades would stop showing what is behind it.
  const [set] = useState(() => new Animated.Value(rises && !reduceMotion ? 0 : 1));
  useEffect(() => {
    const motion = Animated.timing(set, { toValue: 1, duration: 460, delay: 260, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" });
    motion.start();
    return () => motion.stop();
  }, [set]);
  return (
    <Animated.View style={[styles.glass, { borderColor: grounds.wall.line, transform: [{ translateY: set.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }, style]}>
      <View style={styles.glassPane}><Pane color={wall} part={room.glass} tone="dark" inFlow /></View>
      {/* Light on the upper edge of the glass, and a little coming up through it from below. */}
      <View aria-hidden pointerEvents="none" style={styles.glassShine} />
      <Ground on="wall">{children}</Ground>
    </Animated.View>
  );
}

interface ScreenProps {
  title?: string;
  /** Stands on the wall in place of a plain title. */
  head?: ReactNode;
  /**
   * Her plant. With it the screen is her room: the sun falls on the wall behind the plant, the plant stands on the
   * table, and what follows lies on the table.
   */
  plant?: ReactNode;
  /** How far above the lower edge of the plant the wall meets the table. */
  stand?: number;
  back?: boolean;
  /** Replaces normal back navigation, for steps inside one screen. */
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  tab?: boolean;
  /** The whole screen is one sheet of her paper. */
  paper?: boolean;
}

/** A step or form inside a screen: the phone's own Back does what the button on it does. */
function useBackStep(onBack: (() => void) | undefined) {
  const navigation = useNavigation();
  const latest = useRef(onBack);
  latest.current = onBack;
  const active = onBack !== undefined;
  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      const pressed = BackHandler.addEventListener("hardwareBackPress", () => {
        latest.current?.();
        return true;
      });
      // An iPhone's swipe would leave the whole screen, so here it waits for the button.
      navigation.setOptions({ gestureEnabled: false });
      return () => {
        pressed.remove();
        navigation.setOptions({ gestureEnabled: true });
      };
    }, [active, navigation]),
  );
}

/** An iPhone lays its keyboard over the app. Android makes room by itself. */
const ABOVE_KEYBOARD = Platform.OS === "ios" ? "padding" : undefined;

/** How much of the page the floating tab bar covers. */
export const TAB_BAR_SPACE = 92;

/** How round the upper corners of the sheet are, and how far it reaches up over the wall. */
const SHEET_TOP = 28;
/** Where the wall meets the table when a screen does not say: this far above the lower edge of the plant. */
const STAND = 38;
/** What lies on the table begins this far under the pot. */
export const UNDER_POT = 12;

export function Screen({ title, head, plant, stand = STAND, back, onBack, children, footer, tab, paper }: ScreenProps) {
  const { wall, table, grounds } = useTheme();
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  useBackStep(onBack);
  const inRoom = plant !== undefined;
  // How far down the wall the words reach. The sun stays off that part, so they are always read in calm shade.
  const [words, setWords] = useState(132);
  const sheet = paper ? grounds.paper.colors.surface : grounds.paper.colors.background;
  const goBack = back || onBack ? (
    <Button kind="quiet" icon="back" label={copy.common.back} onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))} style={styles.back} />
  ) : null;
  const underBar = tab ? { paddingBottom: TAB_BAR_SPACE + bottom + (footer ? 84 : 24) } : null;
  // Pearl words on the wall: the way back, and what this screen is.
  const onWall = !paper && (head || title || goBack) ? (
    <Ground on="wall">
      <View style={styles.head} onLayout={({ nativeEvent }) => setWords(nativeEvent.layout.height)}>
        <View style={[styles.column, { gap: 6 }]}>
          {goBack}
          {head ?? (title ? <Txt variant="title">{title}</Txt> : null)}
        </View>
      </View>
    </Ground>
  ) : null;
  const body = inRoom ? (
    <View role="main" style={{ flexGrow: 1, backgroundColor: table }}>
      <View>
        <Room stand={stand} words={onWall ? words : 0} />
        {onWall}
        <Ground on="wall"><View style={styles.standing}>{plant}</View></Ground>
      </View>
      <Ground on="wall">
        <View style={[styles.page, { paddingTop: UNDER_POT }, underBar]}><View style={styles.column}>{children}</View></View>
      </Ground>
    </View>
  ) : (
    <View role="main" style={{ flexGrow: 1 }}>
      <View style={{ backgroundColor: wall }}>
        {/* Pulling the page down shows more wall, never a gap above it. */}
        <View aria-hidden style={[styles.wallAbove, { backgroundColor: wall }]} />
        {onWall}
        <View aria-hidden style={{ height: SHEET_TOP + (onWall ? 12 : 4) }} />
      </View>
      <Sheet laid={paper} color={sheet}>
        <View style={[styles.page, underBar]}>
          <View style={styles.column}>
            {!paper ? null : title ? (
              <View style={styles.paperTop}>
                {goBack}
                <Txt variant="heading" level={1}>{title}</Txt>
              </View>
            ) : goBack}
            {children}
          </View>
        </View>
      </Sheet>
    </View>
  );
  return (
    // The button at the bottom stays in reach while she writes.
    <KeyboardAvoidingView behavior={footer && !tab ? ABOVE_KEYBOARD : undefined} style={{ flex: 1, backgroundColor: inRoom ? table : sheet }}>
      {/* The wall is behind the top of every screen, by day and by night. */}
      <StatusBar style="light" />
      {/* It reaches a hair over the page below, so that no line of another colour shows between the two on any screen. */}
      <View style={[styles.strip, { paddingTop: top, backgroundColor: wall }]}><Ground on="wall"><ContextBanner /></Ground></View>
      <FrostSource>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }} automaticallyAdjustKeyboardInsets
          // An iPhone has no key that puts the keyboard away. Pulling the page does it, and shows the button below.
          keyboardDismissMode={Platform.OS === "ios" ? "on-drag" : "none"}>
          {body}
        </ScrollView>
      </FrostSource>
      {!footer ? null : tab ? (
        <View pointerEvents="box-none" style={[styles.floating, { bottom: TAB_BAR_SPACE + bottom }]}><View style={[styles.column, { alignItems: "flex-end" }]}>{footer}</View></View>
      ) : (
        <View style={[styles.footer, { backgroundColor: sheet, borderColor: grounds.paper.line, paddingBottom: 12 + bottom }]}><View style={styles.column}>{footer}</View></View>
      )}
    </KeyboardAvoidingView>
  );
}

/** The paper that everything to read lies on. It reaches up over the wall with round corners. */
function Sheet({ laid, color, children }: { laid?: boolean | undefined; color: string; children: ReactNode }) {
  const { reduceMotion } = useTheme();
  // A sheet of her own paper is laid on the table: it comes up from below and settles.
  const [down] = useState(() => new Animated.Value(laid && !reduceMotion ? 0 : 1));
  useEffect(() => {
    if (!laid) return;
    const motion = Animated.timing(down, { toValue: 1, duration: reduceMotion ? 0 : 380, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" });
    motion.start();
    return () => motion.stop();
  }, [down, laid, reduceMotion]);
  return <Animated.View style={[styles.sheetOfPaper, { backgroundColor: color, transform: [{ translateY: down.interpolate({ inputRange: [0, 1], outputRange: [48, 0] }) }] }]}>{children}</Animated.View>;
}

interface DialogProps {
  open: boolean;
  title: string;
  body: string;
  confirm: string;
  danger?: boolean;
  confirmDisabled?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}

/** How long a question takes to come and to go, in milliseconds. */
const QUESTION_COMES = 180, QUESTION_GOES = 120;

export function Dialog({ open, title, body, confirm, danger, confirmDisabled, busy, onConfirm, onClose, children }: DialogProps) {
  const { reduceMotion } = useTheme();
  const { colors } = usePaper();
  // The question fades by itself, inside its window, and the window comes and goes at once. The phone's own fading
  // of a window goes on after its contents were taken away, with what the window showed last. When the notebook
  // closes behind an open question, that would be the question, and a question can hold her words or her photo.
  const [there, setThere] = useState(open);
  const [shown] = useState(() => new Animated.Value(0));
  if (open && !there) setThere(true);
  useEffect(() => {
    if (!there) return;
    const motion = Animated.timing(shown, { toValue: open ? 1 : 0, duration: reduceMotion ? 0 : open ? QUESTION_COMES : QUESTION_GOES, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" });
    motion.start(({ finished }) => { if (finished && !open) setThere(false); });
    return () => motion.stop();
  }, [open, there, reduceMotion, shown]);
  const cancelButton = <Button label={copy.common.cancel} kind="secondary" onPress={onClose} />;
  return (
    <Modal visible={there} transparent animationType="none" onRequestClose={onClose} aria-label={title}>
      {/* A question that is going takes no more presses. */}
      <Animated.View pointerEvents={open ? "auto" : "none"} style={[styles.whole, { opacity: shown }]}>
        <KeyboardAvoidingView behavior={ABOVE_KEYBOARD} style={styles.scrim}>
          <View style={[styles.dialog, { backgroundColor: colors.surface }]}>
            <Ground on="paper">
            <ScrollView contentContainerStyle={{ gap: 16, padding: 5 }} keyboardShouldPersistTaps="handled">
              <Txt variant="heading">{title}</Txt>
              <Txt>{body}</Txt>
              {children}
              {/* Keyboard focus starts on the first button, so a harmful action never comes first. */}
              {danger ? cancelButton : null}
              <Button label={confirm} kind={danger ? "danger" : "primary"} disabled={confirmDisabled} busy={busy} onPress={onConfirm} />
              {danger ? null : cancelButton}
            </ScrollView>
            </Ground>
          </View>
        </KeyboardAvoidingView>
      </Animated.View>
      {/* The phone draws a dialog in a window of its own, above the cover that lies over the screens. */}
      <Cover />
    </Modal>
  );
}

/** One card holds one thing; anything to press is fully round. */
export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { minHeight: 52, borderRadius: 26, borderWidth: 1.5, paddingHorizontal: 24, paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  raised: { boxShadow: "0 1px 2px rgba(29,21,40,0.18), 0 10px 22px -10px rgba(29,21,40,0.5)" },
  buttonQuiet: { minHeight: 48, paddingHorizontal: 8 },
  back: { alignSelf: "flex-start", marginLeft: -12, marginBottom: -10, paddingRight: 16 },
  chip: { minHeight: 48, borderRadius: 24, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 6 },
  track3: { flexDirection: "row", flexWrap: "wrap", borderRadius: 28, padding: 4, marginTop: 8 },
  switcher: { flexGrow: 1, minHeight: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  lifted: { boxShadow: "0 2px 8px -2px rgba(29,21,40,0.4)" },
  filters: { marginHorizontal: -16, flexGrow: 0 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 48, flexGrow: 1, flexShrink: 1, borderRadius: 12 },
  box: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  input: { borderWidth: 1.5, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12, ...Platform.select({ web: { outlineStyle: "none" } as object, default: {} }) },
  inputHers: { backgroundColor: "transparent", marginHorizontal: -10, paddingHorizontal: 9, paddingVertical: 4 },
  inputSearch: { paddingLeft: 48, borderRadius: 27 },
  magnifier: { position: "absolute", left: 14, top: 0, bottom: 0, justifyContent: "center" },
  toggle: { flexDirection: "row", alignItems: "center", gap: 16, minHeight: 60, paddingVertical: 10 },
  track: { width: 54, height: 32, borderRadius: 16, borderWidth: 1.5, padding: 2.5, justifyContent: "center" },
  thumb: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  card: { borderRadius: 24, padding: 20, gap: 12 },
  // A sheet of paper of its own, lying on the table.
  sheet: { boxShadow: "0 1px 2px rgba(0,0,0,0.18), 0 16px 30px -14px rgba(0,0,0,0.5)" },
  glass: { borderRadius: 34, borderWidth: 1, padding: 18, gap: 14, boxShadow: "0 18px 40px -16px rgba(0,0,0,0.5)" },
  glassPane: { ...StyleSheet.absoluteFill, borderRadius: 33, overflow: "hidden" },
  glassShine: { ...StyleSheet.absoluteFill, borderRadius: 33, boxShadow: "inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -10px 24px -14px rgba(255,255,255,0.26)" },
  group: { paddingVertical: 4, gap: 0 },
  disc: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  tile: { alignSelf: "flex-start", marginTop: 2, borderRadius: 16, paddingVertical: 8, alignItems: "center" },
  rowLink: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64, paddingVertical: 14, borderRadius: 12 },
  notice: { borderRadius: 20, padding: 16, gap: 12 },
  banner: { paddingHorizontal: 16, paddingVertical: 7 },
  bannerInner: { flexDirection: "row", alignItems: "center", gap: 8 },
  pill: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, paddingHorizontal: 16, borderRadius: 24, boxShadow: "0 1px 2px rgba(29,21,40,0.08), 0 8px 20px -10px rgba(29,21,40,0.35)" },
  head: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  standing: { alignItems: "center", paddingHorizontal: 16, paddingTop: 6 },
  strip: { marginBottom: -1, paddingBottom: 1, zIndex: 1 },
  between: { position: "absolute", width: 1, height: 1 },
  floating: { position: "absolute", left: 20, right: 20 },
  wallAbove: { position: "absolute", left: 0, right: 0, bottom: "100%", height: 600 },
  sheetOfPaper: { flexGrow: 1, marginTop: -SHEET_TOP, borderTopLeftRadius: SHEET_TOP, borderTopRightRadius: SHEET_TOP, boxShadow: "0 -8px 24px -10px rgba(0,0,0,0.32)" },
  paperTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 12 },
  page: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 22, paddingBottom: 48 },
  column: { width: "100%", maxWidth: 640, alignSelf: "center", gap: 14 },
  footer: { borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 12 },
  whole: { flex: 1 },
  scrim: { flex: 1, backgroundColor: "rgba(23,20,31,0.66)", alignItems: "center", justifyContent: "center", padding: 20 },
  dialog: { width: "100%", maxWidth: 460, maxHeight: "90%", borderRadius: 28, padding: 21 },
});
