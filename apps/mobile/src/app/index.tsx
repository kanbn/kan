import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack } from "expo-router";
import {
  FlatList,
  Platform,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { useGetBoards, useGetMyPermissions } from "@kan/api-client/hooks";

import {
  Button,
  LabelDot,
  usePullToRefresh,
  useTheme,
  WorkspaceBadge,
} from "~/lib/ui";
import { useCurrentWorkspace } from "~/lib/workspace";

export default function BoardsScreen() {
  const { colors, styles } = useTheme();
  const workspace = useCurrentWorkspace();
  // iOS sizes a custom header title once, so a name that arrives after the
  // first render gets cut off. A fixed width keeps it from depending on content.
  const titleWidth = useWindowDimensions().width - 96;
  const publicId = workspace.current?.publicId ?? "";
  const boards = useGetBoards(
    publicId,
    { type: "regular" },
    { query: { enabled: !!publicId } },
  );

  const error = workspace.error ?? boards.error;
  const loading = workspace.isPending || (!!publicId && boards.isPending);
  const pull = usePullToRefresh(() =>
    Promise.all([workspace.refetch(), publicId && boards.refetch()]),
  );
  const empty = workspace.current ? "No boards yet" : "No workspaces yet";
  const canCreate = !!useGetMyPermissions(publicId, {
    query: { enabled: !!publicId },
  }).data?.data.permissions.includes("board:create");

  return (
    <>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Switch workspace or sign out"
              onPress={() => router.push("/workspaces")}
              style={[styles.headerTitle, { width: titleWidth }]}
            >
              {workspace.current && (
                <WorkspaceBadge name={workspace.current.name} />
              )}
              <Text
                style={[styles.headerTitleText, { flexShrink: 1 }]}
                numberOfLines={1}
              >
                {workspace.current?.name ?? "Kan"}
              </Text>
              <Ionicons name="chevron-down" size={16} color={colors.text} />
            </Pressable>
          ),
          // The native toolbar only takes SF Symbols on iOS.
          headerRight:
            canCreate && Platform.OS !== "ios"
              ? () => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="New board"
                    hitSlop={12}
                    onPress={() => router.push("/new-board")}
                  >
                    <Ionicons name="add" size={24} color={colors.text} />
                  </Pressable>
                )
              : undefined,
        }}
      />
      {canCreate && Platform.OS === "ios" && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="plus"
            accessibilityLabel="New board"
            onPress={() => router.push("/new-board")}
          />
        </Stack.Toolbar>
      )}
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        style={styles.tiles}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        data={boards.data?.data.results ?? []}
        keyExtractor={(board) => board.publicId}
        {...pull}
        ListEmptyComponent={
          <View style={{ gap: 12 }}>
            <Text style={styles.empty}>
              {loading ? "Loading…" : (error?.message ?? empty)}
            </Text>
            {/* A new account starts without one, as on web's onboarding. */}
            {!loading && !error && !workspace.current && (
              <Button
                title="Create workspace"
                onPress={() => router.push("/new-workspace")}
              />
            )}
          </View>
        }
        // Mirrors the board tiles in apps/web/src/views/boards/components/BoardsList.tsx.
        renderItem={({ item: board }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={board.name}
            style={({ pressed }) => [
              styles.tile,
              pressed && { backgroundColor: colors.column },
            ]}
            onPress={() =>
              router.push({
                pathname: "/boards/[boardPublicId]",
                params: { boardPublicId: board.publicId, name: board.name },
              })
            }
          >
            <Text style={styles.tileName} numberOfLines={2}>
              {board.name}
            </Text>
            <View style={[styles.icons, { gap: 12 }]}>
              <Text style={styles.tileMeta}>
                {board.lists.length === 1
                  ? "1 list"
                  : `${board.lists.length} lists`}
              </Text>
              {board.boardLabels.length > 0 &&
                (showLabelNames(board.boardLabels) ? (
                  board.boardLabels.map((l) => (
                    <View key={l.publicId} style={styles.meta}>
                      <LabelDot colourCode={l.colourCode} />
                      <Text style={styles.tileMeta}>{l.name}</Text>
                    </View>
                  ))
                ) : (
                  <View style={[styles.meta, { gap: 6 }]}>
                    <View style={{ flexDirection: "row", gap: 2 }}>
                      {board.boardLabels.map((l) => (
                        <LabelDot key={l.publicId} colourCode={l.colourCode} />
                      ))}
                    </View>
                    <Text style={styles.tileMeta}>
                      {`${board.boardLabels.length} labels`}
                    </Text>
                  </View>
                ))}
            </View>
            {board.favorite && (
              <Ionicons
                name="star"
                size={14}
                color={colors.text}
                style={styles.tileStar}
              />
            )}
          </Pressable>
        )}
      />
    </>
  );
}

const showLabelNames = (labels: { name: string }[]) =>
  labels.reduce((total, l) => total + l.name.length + 3, 0) <= 30;
