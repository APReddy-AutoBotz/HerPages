import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, BackHandler, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { parseCivilDate } from "@herpages/domain";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import { copy } from "@/copy";
import { useTheme } from "@/theme/theme";
import { useVault } from "@/vault/vault-provider";
import { Icon, type IconName } from "./icon";

const TYPE = {
  display: { fontSize: 32, lineHeight: 38, fontWeight: "700", letterSpacing: -0.6 },
  title: { fontSize: 25, lineHeight: 31, fontWeight: "700", letterSpacing: -0.3 },
  heading: { fontSize: 19, lineHeight: 25, fontWeight: "600" },
  body: { fontSize: 17, lineHeight: 26, fontWeight: "400" },
  strong: { fontSize: 17, lineHeight: 25, fontWeight: "600" },
  small: { fontSize: 15, lineHeight: 22, fontWeight: "400" },
} as const satisfies Record<string, TextStyle>;

export function useType(variant: keyof typeof TYPE): TextStyle {
  const { scale } = useTheme();
  const base = TYPE[variant];
  return { ...base, fontSize: base.fontSize * scale, lineHeight: base.lineHeight * scale };
}

interface TxtProps {
  variant?: keyof typeof TYPE;
  tone?: "text" | "mutedText" | "action" | "danger" | "success" | "warning" | "onAction";
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  live?: boolean;
  selectable?: boolean;
  testID?: string;
}

export function Txt({ variant = "body", tone = "text", children, style, numberOfLines, live, selectable, testID }: TxtProps) {
  const { colors } = useTheme();
  const type = useType(variant);
  const level = variant === "display" || variant === "title" ? 1 : variant === "heading" ? 2 : undefined;
  return (
    <Text
      testID={testID}
      numberOfLines={numberOfLines}
      selectable={selectable}
      {...(level ? { role: "heading", "aria-level": level } : {})}
      {...(live ? { "aria-live": "polite" } : {})}
      style={[type, { color: colors[tone] }, style]}
    >
      {children}
    </Text>
  );
}

/** Focus ring for keyboard users; `:focus-visible` is not available in React Native. */
function useFocusRing() {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return {
    handlers: { onFocus: () => setFocused(true), onBlur: () => setFocused(false) },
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
  const fill = { primary: colors.action, secondary: colors.surface, quiet: "transparent", danger: colors.dangerSurface }[kind];
  const ink = { primary: colors.onAction, secondary: colors.action, quiet: colors.action, danger: colors.danger }[kind];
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
        { backgroundColor: fill, borderColor: kind === "secondary" ? colors.border : kind === "danger" ? colors.danger : "transparent", opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        kind === "quiet" && styles.buttonQuiet,
        ring,
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={ink} aria-label={copy.common.loading} /> : icon ? <Icon name={icon} color={ink} size={20} /> : null}
      <Text style={[type, { color: ink, flexShrink: 1, textAlign: "center" }]}>{label}</Text>
    </Pressable>
  );
}

/** A selectable chip. State is carried by a tick and a border, not by colour alone. */
export function Chip({ label, selected, onPress, radio }: { label: string; selected: boolean; onPress: () => void; radio?: boolean }) {
  const { colors } = useTheme();
  const { ring, handlers } = useFocusRing();
  const type = useType("small");
  return (
    <Pressable
      role={radio ? "radio" : "checkbox"}
      aria-checked={selected}
      aria-label={label}
      onPress={onPress}
      {...handlers}
      style={[styles.chip, { borderColor: selected ? colors.action : colors.border, borderWidth: selected ? 2 : 1, backgroundColor: colors.surface }, ring]}
    >
      {selected ? <Icon name="check" color={colors.action} size={16} /> : null}
      <Text style={[type, { color: colors.text, fontWeight: selected ? "600" : "400", flexShrink: 1 }]}>{label}</Text>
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

interface FieldProps extends Pick<TextInputProps, "value" | "onChangeText" | "placeholder" | "multiline" | "keyboardType" | "autoCapitalize" | "maxLength" | "autoFocus" | "inputMode" | "autoCorrect" | "autoComplete" | "onSubmitEditing"> {
  label: string;
  hint?: string;
  error?: string | null;
  hideLabel?: boolean;
  optional?: boolean;
  minHeight?: number;
  secure?: boolean;
}

export function Field({ label, hint, error, hideLabel, optional, minHeight, secure, ...input }: FieldProps) {
  const { colors } = useTheme();
  const { ring, handlers } = useFocusRing();
  const type = useType("body");
  const id = useId();
  return (
    <View style={{ gap: 6 }}>
      {hideLabel ? null : (
        <Txt variant="strong">
          {label}
          {optional ? ` (${copy.common.optional})` : ""}
        </Txt>
      )}
      {hint ? <Txt variant="small" tone="mutedText">{hint}</Txt> : null}
      <TextInput
        {...input}
        {...handlers}
        secureTextEntry={secure}
        aria-label={label}
        aria-describedby={error ? id : undefined}
        aria-invalid={error ? true : undefined}
        accessibilityHint={error ?? hint}
        placeholderTextColor={colors.mutedText}
        textAlignVertical={input.multiline ? "top" : "center"}
        style={[type, styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: error ? colors.danger : colors.border, minHeight: minHeight ?? 52 }, ring]}
      />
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

/** A whole-row link. */
export function RowLink({ label, detail, onPress, icon }: { label: string; detail?: string; onPress: () => void; icon?: IconName }) {
  const { colors, line } = useTheme();
  const { ring, handlers } = useFocusRing();
  return (
    <Pressable role="link" onPress={onPress} {...handlers} style={({ pressed }) => [styles.rowLink, { borderColor: line, opacity: pressed ? 0.7 : 1 }, ring]}>
      {icon ? <Icon name={icon} color={colors.action} /> : null}
      <View style={{ flex: 1 }}>
        <Txt variant="strong">{label}</Txt>
        {detail ? <Txt variant="small" tone="mutedText">{detail}</Txt> : null}
      </View>
      <Icon name="forward" color={colors.mutedText} size={20} />
    </Pressable>
  );
}

export function Notice({ tone, children, action }: { tone: "info" | "success" | "warning" | "danger"; children: ReactNode; action?: ReactNode }) {
  const { colors } = useTheme();
  const look = {
    info: { bg: colors.surface, ink: "text", icon: "device" },
    success: { bg: colors.successSurface, ink: "success", icon: "check" },
    warning: { bg: colors.warningSurface, ink: "warning", icon: "alert" },
    danger: { bg: colors.dangerSurface, ink: "danger", icon: "alert" },
  } as const;
  const { bg, ink, icon } = look[tone];
  return (
    <View style={[styles.notice, { backgroundColor: bg, borderColor: colors[ink === "text" ? "border" : ink] }]}>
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
  const { persona, storageKind, status } = useVault();
  const { colors } = useTheme();
  const text = persona
    ? `${persona.guardianView ? `${copy.you.childContext}. ` : ""}${copy.banner.demoPersona(persona.label)}`
    : storageKind === "demo_memory"
      ? copy.banner.demoBrowser
      : status === "open"
        ? copy.banner.preview
        : null;
  if (!text) return null;
  return (
    <View style={[styles.banner, { backgroundColor: colors.warningSurface }]}>
      <Txt variant="small" tone="warning" style={{ textAlign: "center" }}>{text}</Txt>
    </View>
  );
}

interface ScreenProps {
  title?: string;
  back?: boolean;
  /** Replaces normal back navigation, for steps inside one screen. */
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  tab?: boolean;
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

export function Screen({ title, back, onBack, children, footer, tab }: ScreenProps) {
  const { colors } = useTheme();
  const router = useRouter();
  useBackStep(onBack);
  return (
    <SafeAreaView edges={tab ? ["top"] : ["top", "bottom"]} style={{ flex: 1, backgroundColor: colors.background }}>
      <ContextBanner />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll} automaticallyAdjustKeyboardInsets>
        <View role="main" style={styles.column}>
          {back || onBack ? (
            <Button kind="quiet" icon="back" label={copy.common.back} onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))} style={styles.back} />
          ) : null}
          {title ? <Txt variant="title">{title}</Txt> : null}
          {children}
        </View>
      </ScrollView>
      {footer ? <View style={[styles.footer, { backgroundColor: colors.background, borderColor: colors.border }]}><View style={styles.column}>{footer}</View></View> : null}
    </SafeAreaView>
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

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { minHeight: 52, borderRadius: 12, borderWidth: 1, paddingHorizontal: 20, paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  buttonQuiet: { minHeight: 48, paddingHorizontal: 8 },
  back: { alignSelf: "flex-start", marginLeft: -8, marginBottom: -8 },
  chip: { minHeight: 48, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 6 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, flexGrow: 1, flexShrink: 1, borderRadius: 8 },
  box: { width: 28, height: 28, borderRadius: 7, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, ...Platform.select({ web: { outlineStyle: "none" } as object, default: {} }) },
  toggle: { flexDirection: "row", alignItems: "center", gap: 16, minHeight: 56, paddingVertical: 8 },
  track: { width: 52, height: 32, borderRadius: 16, borderWidth: 1, padding: 3, justifyContent: "center" },
  thumb: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  card: { borderRadius: 16, borderWidth: 1, padding: 18, gap: 10 },
  rowLink: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 60, paddingVertical: 12, borderBottomWidth: 1 },
  notice: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 12 },
  banner: { paddingHorizontal: 16, paddingVertical: 8 },
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 },
  column: { width: "100%", maxWidth: 640, alignSelf: "center", gap: 20 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 20, paddingVertical: 12 },
  scrim: { flex: 1, backgroundColor: "rgba(23,20,31,0.6)", alignItems: "center", justifyContent: "center", padding: 20 },
  dialog: { width: "100%", maxWidth: 460, maxHeight: "90%", borderRadius: 20, padding: 19 },
});
