import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack } from "expo-router";
import { FlatList, Pressable, Text } from "react-native";

import { signOut, useSession } from "~/lib/session";
import { Button, CloseButton, useTheme, WorkspaceBadge } from "~/lib/ui";
import { useCurrentWorkspace } from "~/lib/workspace";

export default function WorkspacesScreen() {
  const { colors, styles } = useTheme();
  const { auth } = useSession();
  const { workspaces, current, select, error, isPending } =
    useCurrentWorkspace();

  return (
    <>
      <Stack.Screen options={{ headerRight: () => <CloseButton /> }} />
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        style={styles.list}
        contentContainerStyle={{ paddingVertical: 8 }}
        data={workspaces}
        keyExtractor={(w) => w.publicId}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {isPending ? "Loading…" : (error?.message ?? "No workspaces yet")}
          </Text>
        }
        renderItem={({ item: w }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: w.publicId === current?.publicId }}
            style={({ pressed }) => [
              styles.row,
              pressed && { backgroundColor: colors.column },
            ]}
            onPress={() => {
              select(w.publicId);
              router.back();
            }}
          >
            <WorkspaceBadge name={w.name} />
            <Text style={styles.rowText} numberOfLines={1}>
              {w.name}
            </Text>
            {w.publicId === current?.publicId && (
              <Ionicons name="checkmark" size={16} color={colors.text} />
            )}
          </Pressable>
        )}
        ListFooterComponent={
          <Button
            title="Sign out"
            variant="link"
            onPress={() => void signOut(auth)}
          />
        }
      />
    </>
  );
}
