import type { ReactNode } from "react";
import type { TextInputProps, TextStyle } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";

// Kan's web tokens: light-* and dark-* in apps/web/src/styles/globals.css.
const light = {
  text: "#171717", // light-1000
  muted: "#707070", // light-800
  border: "#dbdbdb", // light-600
  tile: "#e8e8e8", // light-400
  background: "#f8f8f8", // light-100
  column: "#f3f3f3", // light-200
  card: "#fcfcfc", // light-50
  cardRing: "rgba(0,0,0,0.05)",
  track: "#ededed", // light-300
  avatar: "#171717", // light-1000
  badge: "#525252", // neutral-600
  secondary: "#fcfcfc", // light-50
  onPrimary: "#fcfcfc", // light-50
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
  cardRing: "rgba(255,255,255,0.05)",
  track: "#27282b", // dark-400
  avatar: "#27282b", // dark-400
  badge: "#f7f8f8", // dark-1000
  secondary: "#202123", // dark-300
  onPrimary: "#0e0e10", // dark-50
  error: "#f87171",
};

export type Colors = typeof light;

// Custom fonts on React Native come one family per weight.
export const FONTS = {
  "400": "PlusJakartaSans_400Regular",
  "500": "PlusJakartaSans_500Medium",
  "600": "PlusJakartaSans_600SemiBold",
  "700": "PlusJakartaSans_700Bold",
} as const;

const withFont = <T extends Record<string, object>>(styles: T): T =>
  Object.fromEntries(
    Object.entries(styles).map(([key, style]) => {
      if (!("fontSize" in style)) return [key, style];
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
  icon,
  variant = "primary",
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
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
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.buttonSecondary,
        pressed && { opacity: 0.8 },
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
