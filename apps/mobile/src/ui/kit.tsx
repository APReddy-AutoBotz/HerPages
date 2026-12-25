import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, Animated, BackHandler, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { parseCivilDate } from "@herpages/domain";
import { brand } from "@herpages/design-tokens";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { copy } from "@/copy";
import { useTheme } from "@/theme/theme";
import { useVault } from "@/vault/vault-provider";
import type { SheetMark } from "./book";
import { FrostSource } from "./frost";
import { Icon, type IconName } from "./icon";
import { Glass, MarbledCover, MarbleScrap, seeThrough } from "./marble";

const PLUM: string = brand.midnightPlum;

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
  hersTitle: { fontFamily: HERS, fontSize: 31, lineHeight: 38, letterSpacing: -0.3 },
  hersHeading: { fontFamily: HERS, fontSize: 21, lineHeight: 27 },
  hersBody: { fontFamily: HERS, fontSize: 19, lineHeight: 32 },
  hersSmall: { fontFamily: HERS, fontSize: 16, lineHeight: 24 },
  hersAside: { fontFamily: HERS_ITALIC, fontSize: 19, lineHeight: 28 },
  numeral: { fontFamily: DISPLAY, fontSize: 64, lineHeight: 62, letterSpacing: -1 },
} as const satisfies Record<string, TextStyle>;

const PAGE_HEADINGS: readonly string[] = ["display", "title", "hersGreeting", "hersTitle"];

export function useType(variant: keyof typeof TYPE): TextStyle {
  const { scale } = useTheme();
  const base = TYPE[variant];
  // Large lettering already reads easily, so it grows less than the words people need enlarged.
  const grow = base.fontSize > 28 ? 1 + (scale - 1) * 0.5 : scale;
  return { ...base, fontSize: base.fontSize * grow, lineHeight: base.lineHeight * grow, includeFontPadding: false } as TextStyle;
}

interface TxtProps {
  variant?: keyof typeof TYPE;
  tone?: "text" | "mutedText" | "action" | "danger" | "success" | "warning" | "onAction" | "onCover";
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  live?: boolean;
  selectable?: boolean;
  /** Looks like a heading but is not one, such as the day beside a Page. */
  plain?: boolean;
  level?: 1 | 2;
  testID?: string;
}

export function Txt({ variant = "body", tone = "text", children, style, numberOfLines, live, selectable, plain, level: asked, testID }: TxtProps) {
  const { colors, cover } = useTheme();
  const type = useType(variant);
  const level = plain ? undefined : asked ? asked : PAGE_HEADINGS.includes(variant) ? 1 : variant === "heading" ? 2 : undefined;
  return (
    <Text
      testID={testID}
      numberOfLines={numberOfLines}
      selectable={selectable}
      {...(level ? { role: "heading", "aria-level": level } : {})}
      {...(live ? { "aria-live": "polite" } : {})}
      style={[type, { color: tone === "onCover" ? cover.ink : colors[tone] }, style]}
    >
      {children}
    </Text>
  );
}

/** Focus ring for keyboard users; React Native has no `:focus-visible` style, so the browser is asked. */
export function useFocusRing(onCover = false) {
  const { colors, cover } = useTheme();
  const [focused, setFocused] = useState(false);
  return {
    // A finger or mouse already knows where it is. Text fields always match, so they always show it.
    handlers: { onFocus: (event: { target: unknown }) => setFocused(Platform.OS !== "web" || (event.target as Element).matches(":focus-visible")), onBlur: () => setFocused(false) },
    ring: focused ? ({ outlineColor: onCover ? cover.ink : colors.focus, outlineStyle: "solid", outlineWidth: 3, outlineOffset: 2 } as ViewStyle) : null,
  };
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "quiet" | "danger";
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  /** Printed on the cover, so it borrows the cover's own two colours. */
  onCover?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Button({ label, onPress, kind = "primary", icon, disabled, busy, onCover, accessibilityLabel, style }: ButtonProps) {
  const { colors, cover } = useTheme();
  const { ring, handlers } = useFocusRing(onCover);
  const type = useType("strong");
  const strong = onCover ? cover.ink : colors.action;
  const fill = { primary: strong, secondary: "transparent", quiet: "transparent", danger: "transparent" }[kind];
  const ink = { primary: onCover ? cover.fill : colors.onAction, secondary: strong, quiet: strong, danger: colors.danger }[kind];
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
      style={[styles.chip, { borderColor: selected ? colors.action : colors.border, backgroundColor: selected ? colors.action : "transparent" }, ring]}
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

/** One choice out of a few, side by side on the cover. */
export function Switcher<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (id: T) => void }) {
  return (
    <View role="radiogroup" aria-label={label} style={[styles.wrap, { gap: 4, marginLeft: -4 }]}>
      {options.map((option) => <SwitcherOption key={option.id} label={option.label} selected={option.id === value} onPress={() => onChange(option.id)} />)}
    </View>
  );
}

function SwitcherOption({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { cover } = useTheme();
  const { ring, handlers } = useFocusRing(true);
  const type = useType(selected ? "strong" : "body");
  return (
    <Pressable role="radio" aria-checked={selected} aria-label={label} onPress={onPress} {...handlers} style={[styles.switcher, { borderColor: selected ? cover.ink : "transparent" }, ring]}>
      <Text style={[type, { color: cover.ink }]}>{label}</Text>
    </Pressable>
  );
}

/** Filters stay on one line and scroll sideways, so results are never pushed off the first screen. */
export function FilterRow({ children, label }: { children: ReactNode; label: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters} contentContainerStyle={{ paddingHorizontal: 20 }} keyboardShouldPersistTaps="handled">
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
  const { colors } = useTheme();
  const { ring, handlers } = useFocusRing();
  const type = useType(hers === "title" ? "hersTitle" : hers === "body" ? "hersBody" : "body");
  const id = useId();
  return (
    <View style={{ gap: 6 }}>
      {hideLabel || hers || search ? null : (
        <Txt variant="strong">
          {label}
          {optional ? ` (${copy.common.optional})` : ""}
        </Txt>
      )}
      {hint ? <Txt variant="small" tone="mutedText">{hint}</Txt> : null}
      <TextInput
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
        style={[type, styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: error ? colors.danger : colors.border, minHeight: minHeight ?? 54 }, hers && styles.inputHers, search && styles.inputSearch, ring]}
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

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors, line } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: line }, style]}>{children}</View>;
}

/**
 * Her diary's margin: a day, a time or a number of minutes on the left, the words on
 * the right. Today, My Pages and Discover all share it, so the eye keeps one column.
 */
export function MarginRow({ big, small, hers, children }: { big: string; small?: string; hers?: boolean; children: ReactNode }) {
  const { scale } = useTheme();
  return (
    <>
      <View style={{ width: 52 * Math.min(scale, 1.2) }}>
        <Txt variant={hers ? "hersTitle" : "title"} plain>{big}</Txt>
        {small ? <Txt variant="small" tone="mutedText">{small}</Txt> : null}
      </View>
      <View style={{ flex: 1, gap: 5, paddingTop: 5 }}>{children}</View>
    </>
  );
}

/** A whole-row link. */
export function RowLink({ label, detail, onPress, icon, lead }: { lead?: ReactNode; label: string; detail?: string; onPress: () => void; icon?: IconName }) {
  const { colors, line } = useTheme();
  const { ring, handlers } = useFocusRing();
  return (
    <Pressable role="link" onPress={onPress} {...handlers} style={({ pressed }) => [styles.rowLink, { borderColor: line, opacity: pressed ? 0.7 : 1 }, ring]}>
      {lead}
      {icon ? <Icon name={icon} color={colors.text} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="strong">{label}</Txt>
        {detail ? <Txt variant="small" tone="mutedText">{detail}</Txt> : null}
      </View>
      <Icon name="forward" color={colors.mutedText} size={20} />
    </Pressable>
  );
}

/** A short link printed on the cover, for what must never need scrolling. */
export function CoverLink({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  const { cover } = useTheme();
  const { ring, handlers } = useFocusRing(true);
  return (
    <Glass radius={24}>
      <Pressable role="link" onPress={onPress} {...handlers} style={({ pressed }) => [styles.coverLink, { opacity: pressed ? 0.7 : 1 }, ring]}>
        <Icon name={icon} color={cover.ink} size={20} />
        <Txt variant="strong" tone="onCover" style={{ flexShrink: 1 }}>{label}</Txt>
      </Pressable>
    </Glass>
  );
}

export function Notice({ tone, children, action }: { tone: "info" | "success" | "warning" | "danger"; children: ReactNode; action?: ReactNode }) {
  const { colors } = useTheme();
  const look = {
    info: { bg: colors.surface, ink: "text", icon: "info" },
    success: { bg: colors.successSurface, ink: "success", icon: "check" },
    warning: { bg: colors.warningSurface, ink: "warning", icon: "alert" },
    danger: { bg: colors.dangerSurface, ink: "danger", icon: "alert" },
  } as const;
  const { bg, ink, icon } = look[tone];
  return (
    <View style={[styles.notice, { backgroundColor: bg, borderColor: colors[ink === "text" ? "text" : ink] }]}>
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

/** Persistent, plain statement of what kind of data is on screen. It takes the colour of whatever is under it. */
function ContextBanner({ onCover }: { onCover: boolean }) {
  const { persona, storageKind, status } = useVault();
  const { colors, cover } = useTheme();
  const text = persona
    ? `${persona.guardianView ? `${copy.you.childContext}. ` : ""}${copy.banner.demoPersona(persona.label)}`
    : storageKind === "demo_memory"
      ? copy.banner.demoBrowser
      : status === "open"
        ? copy.banner.preview
        : null;
  if (!text) return null;
  return (
    <View style={[styles.banner, { borderColor: onCover ? cover.ink : colors.border }]}>
      <View style={[styles.column, styles.bannerInner]}>
        <Icon name="info" size={16} color={onCover ? cover.ink : colors.warning} />
        <Txt variant="small" tone={onCover ? "onCover" : "warning"} style={{ flex: 1, fontSize: 14, lineHeight: 19 }}>{text}</Txt>
      </View>
    </View>
  );
}

interface ScreenProps {
  title?: string;
  /** Opens the screen with the front of her book: a full-width field of the chapter's colour. */
  cover?: ReactNode;
  /** Makes the cover of marbled paper, with the words on glass over it. */
  marble?: {
    /** Open ink above the words, in points. Small phones get less. */
    space: number;
    pages?: readonly SheetMark[];
    total?: number;
    play?: boolean;
    /** Stands at the top of the ink, on glass of its own. */
    top?: ReactNode;
  };
  /** What shows directly under the cover, edge to edge. */
  underCover?: ReactNode;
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

/** How much of the page the floating tab bar covers. */
export const TAB_BAR_SPACE = 92;

export function Screen({ title, cover, marble, underCover, back, onBack, children, footer, tab, paper }: ScreenProps) {
  const { colors: all, cover: front, chapterId, dark, line } = useTheme();
  const router = useRouter();
  const colors = paper ? { ...all, background: all.surface } : all;
  const covered = cover !== undefined;
  const { top, bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [strip, setStrip] = useState(top);
  useBackStep(onBack);
  const goBack = back || onBack ? (
    <Button kind="quiet" icon="back" onCover={covered} label={copy.common.back} onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))} style={marble ? styles.backOnGlass : styles.back} />
  ) : null;
  const lightWords = covered ? front.ink !== PLUM : dark;
  const space = marble ? Math.round(Math.min(marble.space, height * 0.22)) : 0;
  const page = (
    <View style={[styles.page, tab && { paddingBottom: TAB_BAR_SPACE + bottom + (footer ? 84 : 24) }]}>
      <View style={styles.column}>
        {covered || (paper && title) ? null : goBack}
        {title && paper ? (
          <View style={styles.paperTop}>
            {goBack}
            <Txt variant="heading" level={1}>{title}</Txt>
          </View>
        ) : title ? <Txt variant="title">{title}</Txt> : null}
        {children}
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={lightWords ? "light" : "dark"} />
      <View
        onLayout={({ nativeEvent }) => setStrip(nativeEvent.layout.height)}
        style={[{ paddingTop: top, backgroundColor: covered ? front.fill : colors.background }, marble && [styles.strip, { backgroundColor: seeThrough(front.fill, 0.94) }]]}
      >
        <ContextBanner onCover={covered} />
      </View>
      <FrostSource>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }} automaticallyAdjustKeyboardInsets>
          <View role="main" style={{ flexGrow: 1 }}>
            {/* Pulling the page down shows more cover, never a gap above it. */}
            {covered ? null : <View aria-hidden style={styles.headband}><MarbleScrap chapter={chapterId} /></View>}
            {covered ? <View aria-hidden style={[styles.coverAbove, { backgroundColor: front.fill }]} /> : null}
            {marble ? (
              <MarbledCover pages={marble.pages} total={marble.total} play={marble.play} above={strip} space={space} style={{ paddingTop: strip }}>
                <View style={[styles.column, styles.onMarble]}>
                  <View style={{ minHeight: space, flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                    {goBack ? <Glass radius={24}>{goBack}</Glass> : null}
                    {marble.top}
                  </View>
                  <Glass radius={28} style={styles.pane}>{cover}</Glass>
                </View>
              </MarbledCover>
            ) : covered ? (
              <View style={[styles.cover, { backgroundColor: front.fill }]}>
                <View style={[styles.column, { gap: 6 }]}>
                  {goBack}
                  {cover}
                </View>
              </View>
            ) : null}
            {covered && underCover ? <View style={{ zIndex: 2 }}>{underCover}</View> : null}
            {paper ? <Laid>{page}</Laid> : page}
          </View>
        </ScrollView>
      </FrostSource>
      {!footer ? null : tab ? (
        <View pointerEvents="box-none" style={[styles.floating, { bottom: TAB_BAR_SPACE + bottom }]}><View style={[styles.column, { alignItems: "flex-end" }]}>{footer}</View></View>
      ) : (
        <View style={[styles.footer, { backgroundColor: colors.background, borderColor: line, paddingBottom: 12 + bottom }]}><View style={styles.column}>{footer}</View></View>
      )}
    </View>
  );
}

/** A sheet of paper being laid on the table: it comes up from below and settles flat. */
function Laid({ children }: { children: ReactNode }) {
  const { reduceMotion } = useTheme();
  const [down] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  useEffect(() => {
    const motion = Animated.timing(down, { toValue: 1, duration: reduceMotion ? 0 : 420, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" });
    motion.start();
    return () => motion.stop();
  }, [down, reduceMotion]);
  const between = (from: number, to: number) => down.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return (
    <Animated.View style={{ flexGrow: 1, transform: [{ perspective: 1100 }, { translateY: between(90, 0) }, { rotateX: down.interpolate({ inputRange: [0, 1], outputRange: ["-14deg", "0deg"] }) }] }}>
      {children}
    </Animated.View>
  );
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

export function Dialog({ open, title, body, confirm, danger, confirmDisabled, busy, onConfirm, onClose, children }: DialogProps) {
  const { colors, reduceMotion } = useTheme();
  const cancelButton = <Button label={copy.common.cancel} kind="secondary" onPress={onClose} />;
  return (
    <Modal visible={open} transparent animationType={reduceMotion ? "none" : "fade"} onRequestClose={onClose} aria-label={title}>
      <View style={styles.scrim}>
        <View style={[styles.dialog, { backgroundColor: colors.surface }]}>
          <ScrollView contentContainerStyle={{ gap: 16, padding: 5 }} keyboardShouldPersistTaps="handled">
            <Txt variant="heading">{title}</Txt>
            <Txt>{body}</Txt>
            {children}
            {/* Keyboard focus starts on the first button, so a harmful action never comes first. */}
            {danger ? cancelButton : null}
            <Button label={confirm} kind={danger ? "danger" : "primary"} disabled={confirmDisabled} busy={busy} onPress={onConfirm} />
            {danger ? null : cancelButton}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Paper has corners; anything to press is round. */
export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { minHeight: 52, borderRadius: 26, borderWidth: 1.5, paddingHorizontal: 24, paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  raised: { boxShadow: "0 1px 2px rgba(29,21,40,0.25), 0 8px 20px -8px rgba(29,21,40,0.55)" },
  buttonQuiet: { minHeight: 48, paddingHorizontal: 8 },
  back: { alignSelf: "flex-start", marginLeft: -12, marginBottom: -10, paddingRight: 16 },
  backOnGlass: { paddingRight: 18, paddingLeft: 10 },
  chip: { minHeight: 48, borderRadius: 24, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 6 },
  switcher: { minHeight: 48, justifyContent: "center", paddingHorizontal: 4, marginRight: 14, borderBottomWidth: 4 },
  filters: { marginHorizontal: -20, flexGrow: 0 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 48, flexGrow: 1, flexShrink: 1, borderRadius: 3 },
  box: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  // A line to write on, not a frame to fill in.
  input: { borderBottomWidth: 2, borderTopLeftRadius: 3, borderTopRightRadius: 3, paddingHorizontal: 14, paddingVertical: 12, ...Platform.select({ web: { outlineStyle: "none" } as object, default: {} }) },
  inputHers: { backgroundColor: "transparent", borderBottomWidth: 0, paddingHorizontal: 0, paddingVertical: 4 },
  inputSearch: { paddingLeft: 48 },
  magnifier: { position: "absolute", left: 14, top: 0, bottom: 0, justifyContent: "center" },
  margin: { flexDirection: "row", gap: 12, paddingVertical: 15, borderBottomWidth: 1 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 16, minHeight: 60, paddingVertical: 10 },
  track: { width: 54, height: 32, borderRadius: 16, borderWidth: 1.5, padding: 2.5, justifyContent: "center" },
  thumb: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  card: { borderRadius: 3, borderWidth: 1, padding: 20, gap: 10, boxShadow: "0 1px 2px rgba(29,21,40,0.06), 0 16px 32px -18px rgba(29,21,40,0.35)" },
  rowLink: { flexDirection: "row", alignItems: "center", gap: 16, minHeight: 64, paddingVertical: 13, borderBottomWidth: 1 },
  notice: { borderLeftWidth: 4, borderRadius: 3, padding: 16, gap: 12 },
  banner: { paddingHorizontal: 20, paddingVertical: 7 },
  bannerInner: { flexDirection: "row", alignItems: "center", gap: 8 },
  coverLink: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, paddingHorizontal: 16, borderRadius: 24 },
  cover: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 24 },
  // The marbled paper shows at the head of every inside page, as it does past the edge of a real one.
  headband: { height: 12, overflow: "hidden" },
  strip: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 3 },
  onMarble: { gap: 0, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 16 },
  pane: { paddingHorizontal: 20, paddingVertical: 16, gap: 4 },
  floating: { position: "absolute", left: 20, right: 20 },
  coverAbove: { position: "absolute", left: 0, right: 0, bottom: "100%", height: 600 },
  paperTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 12 },
  page: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 48 },
  column: { width: "100%", maxWidth: 640, alignSelf: "center", gap: 20 },
  footer: { borderTopWidth: 1, paddingHorizontal: 20, paddingTop: 12 },
  scrim: { flex: 1, backgroundColor: "rgba(23,20,31,0.66)", alignItems: "center", justifyContent: "center", padding: 20 },
  dialog: { width: "100%", maxWidth: 460, maxHeight: "90%", borderRadius: 4, padding: 21 },
});
