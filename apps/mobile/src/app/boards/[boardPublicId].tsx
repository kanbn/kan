import type { ComponentRef } from "react";
import { Button as SwiftButton } from "@expo/ui/swift-ui";
import Feather from "@expo/vector-icons/Feather";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { isBefore, startOfDay } from "date-fns";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useRef, useState } from "react";
import {
  Alert,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  Share,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type {
  BoardDetailDtoOutput,
  getBoardResponseSuccess,
} from "@kan/api-client/hooks";
import {
  createList,
  deleteList,
  getGetBoardQueryKey,
  updateList,
  useGetBoard,
  useGetMyPermissions,
} from "@kan/api-client/hooks";

import { NativeMenu } from "~/lib/native-menu";
import { useSession } from "~/lib/session";
import {
  Avatar,
  ChecklistProgress,
  formatDate,
  InlineInput,
  LabelDot,
  usePullToRefresh,
  useTheme,
} from "~/lib/ui";
import { useCurrentWorkspace } from "~/lib/workspace";

type Board = BoardDetailDtoOutput;
type List = Board["lists"][number];
type Card = List["cards"][number];

// Matches the web board on small screens: 18rem lists, 20px apart.
const COLUMN_WIDTH = 288;
const GAP = 20;
const EDGE = 10;

export default function BoardScreen() {
  const { boardPublicId, name } = useLocalSearchParams<{
    boardPublicId: string;
    name?: string;
  }>();
  const { colors, styles } = useTheme();
  const { server } = useSession();
  // A horizontal list doesn't bound its children's height, so cap each list
  // to the visible area or its later cards are unreachable.
  const columnHeight =
    useWindowDimensions().height -
    useHeaderHeight() -
    useSafeAreaInsets().bottom -
    EDGE * 2;
  const { data, error, isPending, refetch } = useGetBoard(boardPublicId, {
    cardView: "summary",
  });
  const board = data?.data;
  const workspacePublicId = board?.workspace.publicId ?? "";
  const permissions =
    useGetMyPermissions(workspacePublicId, {
      query: { enabled: !!workspacePublicId },
    }).data?.data.permissions ?? [];
  const pull = usePullToRefresh(refetch);
  const lists = useListEdits(boardPublicId);
  const canAddList = permissions.includes("list:create");
  const scroller = useRef<FlatList<List>>(null);
  const canEditBoard = permissions.includes("board:edit");
  const workspaceSlug = useCurrentWorkspace().workspaces.find(
    (w) => w.publicId === workspacePublicId,
  )?.slug;
  const share = () => {
    // Public boards open without signing in at their slug URL.
    const url =
      board?.visibility === "public" && workspaceSlug
        ? `${server}/${workspaceSlug}/${board.slug}`
        : `${server}/boards/${boardPublicId}`;
    void Share.share(Platform.OS === "ios" ? { url } : { message: url });
  };
  const openSettings = () =>
    router.push({
      pathname: "/boards/[boardPublicId]/settings",
      params: { boardPublicId },
    });

  return (
    <>
      <Stack.Screen
        options={{
          title: board?.name ?? name ?? "",
          headerRight:
            Platform.OS === "ios" || !board
              ? undefined
              : () => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Board actions"
                    hitSlop={12}
                    onPress={() =>
                      Alert.alert(
                        board.name,
                        undefined,
                        [
                          { text: "Share link", onPress: share },
                          ...(canEditBoard
                            ? [{ text: "Settings", onPress: openSettings }]
                            : []),
                          { text: "Cancel", style: "cancel" as const },
                        ],
                        { cancelable: true },
                      )
                    }
                  >
                    <Ionicons
                      name="ellipsis-horizontal"
                      size={22}
                      color={colors.text}
                    />
                  </Pressable>
                ),
        }}
      />
      {Platform.OS === "ios" && board && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Menu
            icon="ellipsis"
            accessibilityLabel="Board actions"
          >
            <Stack.Toolbar.MenuAction
              icon="square.and.arrow.up"
              onPress={share}
            >
              Share link
            </Stack.Toolbar.MenuAction>
            {canEditBoard && (
              <Stack.Toolbar.MenuAction icon="gearshape" onPress={openSettings}>
                Settings
              </Stack.Toolbar.MenuAction>
            )}
          </Stack.Toolbar.Menu>
        </Stack.Toolbar>
      )}
      <FlatList
        ref={scroller}
        horizontal
        contentInsetAdjustmentBehavior="automatic"
        style={styles.list}
        contentContainerStyle={{
          padding: EDGE,
          gap: GAP,
          alignItems: "flex-start",
        }}
        showsHorizontalScrollIndicator={false}
        snapToInterval={COLUMN_WIDTH + GAP}
        decelerationRate="fast"
        data={board?.lists ?? []}
        keyExtractor={(list) => list.publicId}
        ListEmptyComponent={
          isPending || error || !canAddList ? (
            <Text style={styles.empty}>
              {error ? error.message : isPending ? "Loading…" : "No lists"}
            </Text>
          ) : undefined
        }
        ListFooterComponent={
          board && canAddList ? (
            <NewList
              width={COLUMN_WIDTH}
              // Keeps the field in view as each new list pushes it along.
              onAdd={(name) =>
                lists.add.mutate(name, {
                  onSettled: () =>
                    requestAnimationFrame(() =>
                      scroller.current?.scrollToEnd(),
                    ),
                })
              }
            />
          ) : undefined
        }
        renderItem={({ item: list }) =>
          board ? (
            <Column
              list={list}
              board={board}
              height={columnHeight}
              permissions={permissions}
              edits={lists}
              pull={pull}
            />
          ) : null
        }
      />
    </>
  );
}

function useListEdits(boardPublicId: string) {
  const queryClient = useQueryClient();
  // Prefix: covers the summary and full views of the board.
  const boardKey = getGetBoardQueryKey(boardPublicId);
  const patch = (fn: (lists: List[]) => List[]) => {
    void queryClient.cancelQueries({ queryKey: boardKey });
    queryClient.setQueriesData<getBoardResponseSuccess>(
      { queryKey: boardKey },
      (old) =>
        old && { ...old, data: { ...old.data, lists: fn(old.data.lists) } },
    );
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: boardKey });
  return {
    add: useMutation({
      mutationFn: (name: string) => createList({ name, boardPublicId }),
      onSettled: refresh,
      onError: (error: Error) =>
        Alert.alert("Couldn't create the list", error.message),
    }),
    rename: useMutation({
      mutationFn: ({ publicId, name }: { publicId: string; name: string }) =>
        updateList(publicId, { name }),
      onMutate: ({ publicId, name }) =>
        patch((lists) =>
          lists.map((l) => (l.publicId === publicId ? { ...l, name } : l)),
        ),
      onSettled: refresh,
      onError: (error: Error) =>
        Alert.alert("Couldn't rename the list", error.message),
    }),
    remove: useMutation({
      mutationFn: (publicId: string) => deleteList(publicId),
      onMutate: (publicId) =>
        patch((lists) => lists.filter((l) => l.publicId !== publicId)),
      onSettled: refresh,
      onError: (error: Error) =>
        Alert.alert("Couldn't delete the list", error.message),
    }),
  };
}

function Column({
  list,
  board,
  height,
  permissions,
  edits,
  pull,
}: {
  list: List;
  board: Board;
  height: number;
  permissions: string[];
  edits: ReturnType<typeof useListEdits>;
  pull: ReturnType<typeof usePullToRefresh>;
}) {
  const { colors, styles } = useTheme();
  const title = useRef<ComponentRef<typeof TextInput>>(null);
  const canCreate = permissions.includes("card:create");
  const canEdit = permissions.includes("list:edit");
  const canDelete = permissions.includes("list:delete");
  const addCard = () =>
    router.push({
      pathname: "/boards/[boardPublicId]/new-card",
      params: { boardPublicId: board.publicId, listPublicId: list.publicId },
    });
  const rename = () => title.current?.focus();
  const confirmDelete = () => {
    // Ends a rename first, so it isn't saved to the deleted list.
    Keyboard.dismiss();
    Alert.alert(
      `Delete ${list.name}?`,
      list.cards.length
        ? "Its cards are deleted too. This can't be undone."
        : "This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => edits.remove.mutate(list.publicId),
        },
      ],
    );
  };

  const more = (
    <View
      style={styles.addCardIcon}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`${list.name} actions`}
    >
      <Feather name="more-horizontal" size={16} color={colors.muted} />
    </View>
  );
  const menu = !(canEdit || canDelete) ? null : Platform.OS === "ios" ? (
    <NativeMenu label={more}>
      {canEdit && (
        <SwiftButton label="Rename" systemImage="pencil" onPress={rename} />
      )}
      {canDelete && (
        <SwiftButton
          label="Delete list"
          systemImage="trash"
          role="destructive"
          onPress={confirmDelete}
        />
      )}
    </NativeMenu>
  ) : (
    <Pressable
      hitSlop={8}
      onPress={() =>
        Alert.alert(
          list.name,
          undefined,
          [
            ...(canEdit ? [{ text: "Rename", onPress: rename }] : []),
            ...(canDelete
              ? [{ text: "Delete list", onPress: confirmDelete }]
              : []),
            { text: "Cancel", style: "cancel" as const },
          ],
          { cancelable: true },
        )
      }
    >
      {more}
    </Pressable>
  );

  return (
    <View style={[styles.column, { width: COLUMN_WIDTH, maxHeight: height }]}>
      <View style={styles.columnHeader}>
        {canEdit ? (
          <InlineInput
            ref={title}
            multiline={false}
            value={list.name}
            label="List name"
            maxLength={255}
            style={styles.columnTitle}
            onSave={(name) =>
              edits.rename.mutate({ publicId: list.publicId, name })
            }
          />
        ) : (
          <Text style={styles.columnTitle} numberOfLines={1}>
            {list.name}
          </Text>
        )}
        <Text style={styles.count}>{list.cards.length}</Text>
        {canCreate && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Add card to ${list.name}`}
            hitSlop={8}
            style={({ pressed }) => [
              styles.addCardIcon,
              pressed && { backgroundColor: colors.tile },
            ]}
            onPress={addCard}
          >
            <Feather name="plus" size={16} color={colors.muted} />
          </Pressable>
        )}
        {menu}
      </View>
      <FlatList
        style={{ flexGrow: 0, flexShrink: 1 }}
        data={list.cards}
        keyExtractor={(card) => card.publicId}
        contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
        refreshControl={<RefreshControl {...pull} />}
        renderItem={({ item }) => <CardItem card={item} board={board} />}
      />
      {canCreate && (
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.addCard,
            pressed && { backgroundColor: colors.tile },
          ]}
          onPress={addCard}
        >
          <Feather name="plus" size={14} color={colors.muted} />
          <Text style={styles.addCardText}>Add card</Text>
        </Pressable>
      )}
    </View>
  );
}

// Adds lists one after another: the field stays focused.
function NewList({
  width,
  onAdd,
}: {
  width: number;
  onAdd: (name: string) => void;
}) {
  const { colors, styles } = useTheme();
  const [name, setName] = useState("");
  return (
    <View style={[styles.column, styles.columnHeader, { width }]}>
      <Feather name="plus" size={14} color={colors.muted} />
      <TextInput
        accessibilityLabel="New list"
        style={[styles.columnTitle, { flex: 1, padding: 0, paddingLeft: 6 }]}
        placeholder="Add list"
        placeholderTextColor={colors.muted}
        value={name}
        onChangeText={setName}
        onSubmitEditing={() => {
          if (name.trim()) onAdd(name.trim());
          setName("");
        }}
        submitBehavior="submit"
        returnKeyType="done"
        maxLength={255}
        selectionColor={colors.text}
      />
    </View>
  );
}

// Mirrors apps/web/src/views/board/components/Card.tsx.
function CardItem({ card, board }: { card: Card; board: Board }) {
  const { colors, styles } = useTheme();
  const labels = board.labels.filter((l) =>
    card.labelPublicIds.includes(l.publicId),
  );
  const members = board.members.filter((m) =>
    card.memberPublicIds.includes(m.publicId),
  );
  const summary = card.summary;
  const due = card.dueDate ? new Date(card.dueDate) : null;
  const overdue = !!due && isBefore(due, startOfDay(new Date()));
  const checklistTotal = summary?.checklistItemCount ?? 0;
  const checklistDone = summary?.completedChecklistItemCount ?? 0;
  const prefix = board.workspace.cardPrefix;
  const hasFooter =
    labels.length > 0 ||
    members.length > 0 ||
    checklistTotal > 0 ||
    summary?.hasDescription ||
    summary?.hasComments ||
    !!due ||
    !!summary?.attachmentCount;

  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        pressed && { backgroundColor: colors.cardPressed },
      ]}
      onPress={() =>
        router.push({
          pathname: "/cards/[cardPublicId]",
          params: { cardPublicId: card.publicId },
        })
      }
    >
      {prefix && card.cardNumber != null && (
        <Text style={styles.ticket}>{`${prefix}-${card.cardNumber}`}</Text>
      )}
      <Text style={styles.cardTitle}>{card.title}</Text>
      {hasFooter && (
        <>
          {labels.length > 0 && (
            <View style={styles.badges}>
              {labels.map((l) => (
                <View key={l.publicId} style={styles.badge}>
                  <LabelDot colourCode={l.colourCode} />
                  <Text style={styles.badgeText}>{l.name}</Text>
                </View>
              ))}
            </View>
          )}
          <View style={styles.cardFooter}>
            <View style={styles.icons}>
              {summary?.hasDescription && (
                <Feather name="align-left" size={16} color={colors.muted} />
              )}
              {due && (
                <View style={styles.meta}>
                  <Feather
                    name="clock"
                    size={14}
                    color={overdue ? colors.error : colors.muted}
                  />
                  <Text
                    style={[
                      styles.metaText,
                      overdue && { color: colors.error },
                    ]}
                  >
                    {formatDate(due)}
                  </Text>
                </View>
              )}
              {summary?.hasComments && (
                <Ionicons name="chatbubble" size={15} color={colors.muted} />
              )}
              {!!summary?.attachmentCount && (
                <Feather name="paperclip" size={15} color={colors.muted} />
              )}
            </View>
            <View style={styles.icons}>
              {checklistTotal > 0 && (
                <ChecklistProgress
                  done={checklistDone}
                  total={checklistTotal}
                />
              )}
              {members.length > 0 && (
                <View style={{ flexDirection: "row", paddingLeft: 4 }}>
                  {members.map((m) => (
                    <Avatar
                      key={m.publicId}
                      name={m.user?.name ?? ""}
                      email={m.user?.email ?? m.email ?? ""}
                      paused={m.status === "paused"}
                      overlap
                    />
                  ))}
                </View>
              )}
            </View>
          </View>
        </>
      )}
    </Pressable>
  );
}
