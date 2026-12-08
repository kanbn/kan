import type { ComponentRef, ReactNode, Ref } from "react";
import type { StyleProp, TextInputProps, TextStyle } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { format, isSameYear } from "date-fns";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import Svg, { Circle } from "react-native-svg";

// Pull-to-refresh state that spins only for a pull, not for the background
// refetches that follow an edit.
export function usePullToRefresh(refresh: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  return {
    refreshing,
    onRefresh: () => {
      setRefreshing(true);
      void refresh().finally(() => setRefreshing(false));
    },
  };
}

// Kan's web tokens: light-* and dark-* in apps/web/src/styles/globals.css.
const light = {
  text: "#171717", // light-1000
  muted: "#707070", // light-800
  border: "#dbdbdb", // light-600
  tile: "#e8e8e8", // light-400
  background: "#f8f8f8", // light-100
  column: "#f3f3f3", // light-200
  card: "#fcfcfc", // light-50
  cardPressed: "#ffffff",
  cardRing: "rgba(0,0,0,0.05)",
  track: "#ededed", // light-300
  avatar: "#171717", // light-1000
  badge: "#525252", // neutral-600
  secondary: "#fcfcfc", // light-50
  onPrimary: "#fcfcfc", // light-50
  prose: "#595959", // light-950
  checkbox: "#e2e2e2", // light-500
  error: "#dc2626",
};

const dark: typeof light = {
  text: "#f7f8f8", // dark-1000
  muted: "#7c8088", // dark-800
  border: "#38393d", // dark-600
  tile: "#202123", // dark-300
  background: "#0e0e10", // dark-50
  column: "#141416", // dark-100
  card: "#1a1b1d", // dark-200
  cardPressed: "#202123", // dark-300
  cardRing: "rgba(255,255,255,0.05)",
  track: "#27282b", // dark-400
  avatar: "#27282b", // dark-400
  badge: "#f7f8f8", // dark-1000
  secondary: "#202123", // dark-300
  onPrimary: "#0e0e10", // dark-50
  prose: "#d0d6e0", // dark-950
  checkbox: "#2d2e31", // dark-500
  error: "#f87171",
};

export type Colors = typeof light;

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });

// Custom fonts on React Native come one family per weight.
export const FONTS = {
  "400": "PlusJakartaSans_400Regular",
  "500": "PlusJakartaSans_500Medium",
  "600": "PlusJakartaSans_600SemiBold",
  "700": "PlusJakartaSans_700Bold",
} as const;

// iOS can't slant a custom font, so italics need their own face.
export const ITALIC = "PlusJakartaSans_400Regular_Italic";
export const BOLD_ITALIC = "PlusJakartaSans_700Bold_Italic";

const withFont = <T extends Record<string, object>>(styles: T): T =>
  Object.fromEntries(
    Object.entries(styles).map(([key, style]) => {
      if (!("fontSize" in style) || "fontFamily" in style) return [key, style];
      const { fontWeight = "400", ...rest } = style as TextStyle;
      const weight = String(fontWeight) as keyof typeof FONTS;
      return [key, { ...rest, fontFamily: FONTS[weight] }];
    }),
  ) as T;

const makeStyles = (colors: Colors) =>
  StyleSheet.create(
    withFont({
      // AuthLayout and AuthForm on web.
      form: {
        flex: 1,
        alignItems: "center",
        paddingHorizontal: 20,
        paddingTop: 80,
        backgroundColor: colors.background,
      },
      formBody: { width: "100%", maxWidth: 320, gap: 20 },
      wordmark: {
        marginBottom: 12,
        textAlign: "center",
        fontSize: 14,
        fontWeight: "700",
        letterSpacing: -0.3,
        color: colors.text,
      },
      title: {
        marginBottom: 12,
        textAlign: "center",
        fontSize: 20,
        fontWeight: "600",
        letterSpacing: -0.4,
        color: colors.text,
      },
      subtitle: { textAlign: "center", fontSize: 13, color: colors.muted },
      stack: { gap: 8 },
      divider: { flexDirection: "row", alignItems: "center", gap: 12 },
      dividerLine: { flex: 1, height: 1, backgroundColor: colors.tile },
      dividerText: { fontSize: 12, color: colors.muted },
      input: {
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 6,
        paddingHorizontal: 12,
        paddingVertical: 9,
        fontSize: 13,
        color: colors.text,
      },
      button: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        minHeight: 36,
        borderRadius: 6,
        paddingHorizontal: 12,
        paddingVertical: 8,
        backgroundColor: colors.text,
      },
      buttonSecondary: {
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.secondary,
      },
      buttonIcon: { position: "absolute", left: 12 },
      buttonText: { fontSize: 13, fontWeight: "600", color: colors.onPrimary },
      buttonTextSecondary: { color: colors.text },
      link: { padding: 8, alignItems: "center" },
      linkText: { fontSize: 12, color: colors.muted, textAlign: "center" },
      error: { fontSize: 12, color: colors.error },
      list: { flex: 1, backgroundColor: colors.background },
      row: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 12,
      },
      rowText: { flex: 1, fontSize: 14, color: colors.text },
      workspaceBadge: {
        width: 24,
        height: 24,
        borderRadius: 6,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#4338ca", // indigo-700
      },
      workspaceBadgeText: { fontSize: 12, fontWeight: "700", color: "#ffffff" },
      headerTitle: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
      },
      headerTitleText: { fontSize: 15, fontWeight: "600", color: colors.text },
      empty: {
        padding: 24,
        textAlign: "center",
        fontSize: 13,
        color: colors.muted,
      },
      tiles: { flex: 1, backgroundColor: colors.background },
      tile: {
        height: 92,
        justifyContent: "space-between",
        borderRadius: 8,
        padding: 16,
        borderWidth: 1,
        borderColor: colors.tile,
      },
      tileName: {
        paddingRight: 28,
        fontSize: 14,
        fontWeight: "500",
        color: colors.text,
      },
      tileMeta: { fontSize: 12, color: colors.muted },
      tileStar: { position: "absolute", top: 16, right: 16 },
      column: {
        backgroundColor: colors.column,
        borderRadius: 8,
        paddingVertical: 8,
        paddingLeft: 8,
        paddingRight: 4,
      },
      columnHeader: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 12,
        paddingVertical: 4,
        marginBottom: 4,
      },
      columnTitle: {
        flexShrink: 1,
        fontSize: 13,
        fontWeight: "500",
        color: colors.text,
        paddingRight: 12,
      },
      count: {
        fontSize: 11,
        color: colors.muted,
        fontVariant: ["tabular-nums"],
      },
      card: {
        backgroundColor: colors.card,
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 8,
        marginRight: 4,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.cardRing,
        shadowColor: "#000",
        shadowOpacity: 0.06,
        shadowRadius: 1,
        shadowOffset: { width: 0, height: 1 },
      },
      ticket: { marginBottom: 4, fontSize: 12, color: colors.muted },
      cardTitle: { fontSize: 13, color: colors.text },
      badges: { flexDirection: "row", flexWrap: "wrap", gap: 2, marginTop: 8 },
      badge: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginTop: 4,
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderWidth: 1,
        borderColor: colors.border,
      },
      badgeText: { fontSize: 10, fontWeight: "500", color: colors.badge },
      cardFooter: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 4,
        marginTop: 8,
      },
      icons: { flexDirection: "row", alignItems: "center", gap: 8 },
      meta: { flexDirection: "row", alignItems: "center", gap: 4 },
      metaText: { fontSize: 11, color: colors.muted },
      checklist: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: colors.border,
        paddingHorizontal: 8,
        paddingVertical: 4,
      },
      checklistText: { fontSize: 10, color: colors.badge },
      avatar: {
        width: 24,
        height: 24,
        borderRadius: 12,
        marginLeft: -4,
        backgroundColor: colors.avatar,
        alignItems: "center",
        justifyContent: "center",
      },
      avatarText: { fontSize: 10, fontWeight: "500", color: "#ffffff" },
      // The editor content styles on web (prose-sm plus Editor.tsx overrides).
      richBlocks: { gap: 12 },
      prose: { fontSize: 13, lineHeight: 20, color: colors.prose },
      h1: {
        fontSize: 18,
        lineHeight: 26,
        fontWeight: "700",
        color: colors.text,
      },
      h2: {
        fontSize: 16,
        lineHeight: 24,
        fontWeight: "700",
        color: colors.text,
      },
      h3: {
        fontSize: 13,
        lineHeight: 20,
        fontWeight: "700",
        color: colors.text,
      },
      listRow: { flexDirection: "row", gap: 4 },
      listMarker: {
        minWidth: 16,
        fontSize: 12,
        lineHeight: 18,
        color: colors.prose,
      },
      listText: { fontSize: 12, lineHeight: 18, color: colors.prose },
      quote: {
        borderLeftWidth: 3,
        borderLeftColor: colors.border,
        paddingLeft: 12,
      },
      quoteText: {
        fontSize: 12,
        lineHeight: 18,
        fontFamily: ITALIC,
        color: colors.prose,
      },
      code: { fontFamily: MONO, fontSize: 12 },
      pre: {
        fontFamily: MONO,
        fontSize: 12,
        lineHeight: 18,
        color: colors.text,
        backgroundColor: colors.column,
        borderRadius: 6,
        padding: 12,
      },
      richLink: { color: "#2563eb", textDecorationLine: "underline" },
      mention: {
        color: "#3b82f6",
        backgroundColor: "rgba(59,130,246,0.1)",
        fontFamily: FONTS["500"],
      },
      rule: { height: 1, backgroundColor: colors.border },
      // The card page: apps/web/src/views/card/index.tsx and its components.
      cardPage: { padding: 24, gap: 32 },
      cardPageTitle: {
        fontSize: 20,
        lineHeight: 28,
        fontWeight: "700",
        letterSpacing: -0.4,
        color: colors.text,
      },
      banner: {
        marginHorizontal: -24,
        marginTop: -24,
        paddingHorizontal: 24,
        paddingVertical: 8,
        fontSize: 13,
        color: colors.text,
        backgroundColor: colors.column,
      },
      details: { gap: 12 },
      detailRow: { flexDirection: "row", alignItems: "center", minHeight: 24 },
      detailLabel: {
        width: 100,
        fontSize: 13,
        fontWeight: "500",
        color: colors.muted,
      },
      detailValue: { flex: 1, fontSize: 12, color: colors.text },
      section: { gap: 12 },
      sectionHeader: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
      },
      sectionTitle: { fontSize: 14, fontWeight: "500", color: colors.text },
      checkItem: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
      checkbox: {
        width: 14,
        height: 14,
        marginTop: 3,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: colors.checkbox,
        alignItems: "center",
        justifyContent: "center",
      },
      checkboxChecked: {
        borderColor: "#4f46e5",
        backgroundColor: "#4f46e5", // indigo-600
      },
      picker: {
        marginLeft: 100,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.card,
        paddingVertical: 4,
      },
      pickerRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 8,
      },
      dueValue: { flex: 1, alignSelf: "stretch", justifyContent: "center" },
      // iOS grouped rows; the gap shows the block's colour as dividers.
      group: {
        gap: StyleSheet.hairlineWidth,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.tile,
        backgroundColor: colors.tile,
        overflow: "hidden",
      },
      groupCell: { backgroundColor: colors.card },
      groupRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 44,
        paddingHorizontal: 16,
        backgroundColor: colors.card,
      },
      groupLabel: { fontSize: 15, color: colors.text },
      groupValue: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "flex-end",
        gap: 6,
        minHeight: 44,
      },
      sheetBody: { paddingHorizontal: 20, paddingTop: 24, gap: 12 },
      sheetTitleInput: {
        padding: 0,
        fontSize: 16,
        fontWeight: "500",
        color: colors.text,
      },
      chips: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 6,
      },
      chip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        minHeight: 26,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: colors.checkbox,
        paddingHorizontal: 8,
      },
      chipText: { fontSize: 12, color: colors.prose },
      sheetFooter: {
        flexDirection: "row",
        justifyContent: "flex-end",
        marginTop: 16,
        borderTopWidth: 1,
        borderTopColor: colors.tile,
        paddingHorizontal: 20,
        paddingVertical: 16,
      },
      addCard: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        marginTop: 4,
        borderRadius: 6,
        paddingHorizontal: 10,
        paddingVertical: 6,
      },
      addCardText: { fontSize: 12, color: colors.muted },
      addCardIcon: {
        width: 24,
        height: 24,
        marginLeft: "auto",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 5,
      },
      commentInput: { minHeight: 72, textAlignVertical: "top" },
      checkText: { flex: 1, fontSize: 13, lineHeight: 20, color: colors.text },
      thumbs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
      thumb: {
        width: 64,
        height: 64,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.track,
        overflow: "hidden",
      },
      file: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.track,
        backgroundColor: colors.card,
        paddingHorizontal: 12,
        paddingVertical: 8,
      },
      fileName: { flex: 1, fontSize: 13, color: colors.text },
      activity: {
        gap: 16,
        borderTopWidth: 1,
        borderTopColor: colors.track,
        paddingTop: 32,
      },
      activityTitle: { fontSize: 16, fontWeight: "500", color: colors.text },
      activityRow: { flexDirection: "row", alignItems: "center", gap: 8 },
      activityLine: {
        position: "absolute",
        top: 30,
        bottom: -14,
        left: 11,
        width: 2,
        backgroundColor: colors.border,
      },
      activityText: {
        flex: 1,
        fontSize: 13,
        lineHeight: 18,
        color: colors.muted,
      },
      activityName: { fontFamily: FONTS["500"], color: colors.text },
      comment: {
        gap: 8,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.column,
        padding: 16,
      },
    }),
  );

const themes = {
  light: { colors: light, styles: makeStyles(light) },
  dark: { colors: dark, styles: makeStyles(dark) },
};

export function useTheme() {
  return themes[useColorScheme() === "dark" ? "dark" : "light"];
}

export function Input(props: TextInputProps) {
  const { colors, styles } = useTheme();
  return (
    <TextInput
      autoCapitalize="none"
      autoCorrect={false}
      placeholderTextColor={colors.muted}
      {...props}
      style={styles.input}
    />
  );
}

export function Button({
  title,
  onPress,
  loading,
  disabled,
  icon,
  variant = "primary",
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  variant?: "primary" | "secondary" | "link";
}) {
  const { colors, styles } = useTheme();
  if (variant === "link")
    return (
      <Pressable
        accessibilityRole="button"
        disabled={loading}
        onPress={onPress}
        style={styles.link}
      >
        <Text style={styles.linkText}>{title}</Text>
      </Pressable>
    );
  const secondary = variant === "secondary";
  return (
    <Pressable
      accessibilityRole="button"
      disabled={loading || disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.buttonSecondary,
        pressed && { opacity: 0.8 },
        disabled && { opacity: 0.5 },
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={secondary ? colors.text : colors.onPrimary}
        />
      ) : (
        <>
          {icon && <View style={styles.buttonIcon}>{icon}</View>}
          <Text
            style={[styles.buttonText, secondary && styles.buttonTextSecondary]}
          >
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function CloseButton() {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityLabel="Close"
      accessibilityRole="button"
      hitSlop={12}
      onPress={() => router.back()}
    >
      <Ionicons name="close" size={24} color={colors.text} />
    </Pressable>
  );
}

export function ErrorText({ children }: { children: string | null }) {
  const { styles } = useTheme();
  return children ? <Text style={styles.error}>{children}</Text> : null;
}

export function LabelDot({ colourCode }: { colourCode: string | null }) {
  return (
    <View
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: colourCode ?? "#3730a3",
      }}
    />
  );
}

export function Divider({ label }: { label: string }) {
  const { styles } = useTheme();
  return (
    <View style={styles.divider}>
      <View style={styles.dividerLine} />
      <Text style={styles.dividerText}>{label}</Text>
      <View style={styles.dividerLine} />
    </View>
  );
}

export function WorkspaceBadge({ name }: { name: string }) {
  const { styles } = useTheme();
  return (
    <View style={styles.workspaceBadge}>
      <Text style={styles.workspaceBadgeText}>
        {name.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

// Same rules as getInitialsFromName / inferInitialsFromEmail on web.
export function initials(name: string, email: string) {
  if (name.trim())
    return name
      .split(" ")
      .map((part) => part.charAt(0).toUpperCase())
      .join("");
  const local = email.split("@")[0] ?? "";
  const parts = local.split(/[._-]/);
  return parts.length > 1
    ? (
        (parts[0]?.[0] ?? "") + (parts[parts.length - 1]?.[0] ?? "")
      ).toUpperCase()
    : local.slice(0, 2).toUpperCase();
}

// Mirrors apps/web/src/components/Avatar.tsx: initials, or an icon instead.
export function Avatar({
  name,
  email,
  icon,
  paused,
  overlap,
}: {
  name: string;
  email: string;
  icon?: ReactNode;
  paused?: boolean;
  overlap?: boolean;
}) {
  const { styles } = useTheme();
  return (
    <View
      style={[
        styles.avatar,
        !overlap && { marginLeft: 0 },
        paused && { opacity: 0.5 },
      ]}
    >
      {icon ?? <Text style={styles.avatarText}>{initials(name, email)}</Text>}
    </View>
  );
}

const RADIUS = 40;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

// Mirrors apps/web/src/components/CircularProgress.tsx.
export function Progress({ value }: { value: number }) {
  const { colors } = useTheme();
  const shown = value || 2;
  return (
    <Svg
      width={16}
      height={16}
      viewBox="0 0 100 100"
      style={{ transform: [{ rotate: "-90deg" }] }}
    >
      <Circle
        cx={50}
        cy={50}
        r={RADIUS}
        fill="none"
        stroke={colors.track}
        strokeWidth={14}
      />
      <Circle
        cx={50}
        cy={50}
        r={RADIUS}
        fill="none"
        stroke={value === 100 ? "#22c55e" : "#3b82f6"}
        strokeWidth={14}
        strokeDasharray={CIRCUMFERENCE}
        strokeDashoffset={CIRCUMFERENCE - (shown / 100) * CIRCUMFERENCE}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function ChecklistProgress({
  done,
  total,
}: {
  done: number;
  total: number;
}) {
  const { styles } = useTheme();
  return (
    <View style={styles.checklist}>
      <Progress value={Math.round((done / total) * 100)} />
      <Text style={styles.checklistText}>
        {done}/{total}
      </Text>
    </View>
  );
}

export const formatDate = (date: Date) =>
  format(date, isSameYear(date, new Date()) ? "do MMM" : "do MMM yyyy");

// Edits in place and saves on blur, or on unmount if the screen closes first.
export function InlineInput({
  ref,
  multiline = true,
  value,
  label,
  style,
  maxLength,
  onSave,
  onEmpty,
}: {
  ref?: Ref<ComponentRef<typeof TextInput>>;
  multiline?: boolean;
  value: string;
  label: string;
  maxLength: number;
  style: StyleProp<TextStyle>;
  onSave: (value: string) => void;
  onEmpty?: () => void;
}) {
  const { colors } = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  const latest = useRef({ draft, value, onSave });
  useEffect(() => {
    latest.current = { draft, value, onSave };
  });
  useEffect(
    () => () => {
      const { draft, value, onSave } = latest.current;
      if (draft?.trim() && draft.trim() !== value) onSave(draft.trim());
    },
    [],
  );

  return (
    <TextInput
      ref={ref}
      accessibilityLabel={label}
      style={[{ padding: 0 }, style]}
      value={draft ?? value}
      onFocus={() => setDraft(value)}
      onChangeText={(text) => setDraft(text.replace(/\s*\n\s*/g, " "))}
      onEndEditing={() => {
        // Can fire again after the draft is cleared; that's not an edit.
        if (draft === null) return;
        const next = draft.trim();
        latest.current.draft = null;
        setDraft(null);
        if (!next) onEmpty?.();
        else if (next !== value) onSave(next);
      }}
      multiline={multiline}
      submitBehavior="blurAndSubmit"
      returnKeyType="done"
      maxLength={maxLength}
      selectionColor={colors.text}
    />
  );
}
