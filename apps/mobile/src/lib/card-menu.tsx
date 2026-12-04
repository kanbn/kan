import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router, Stack } from "expo-router";
import { Alert, Keyboard, Platform, Pressable, Share } from "react-native";

import type { CardDetailDtoOutput } from "@kan/api-client/hooks";
import {
  deleteCard,
  duplicateCard,
  getGetBoardQueryKey,
  getGetCardQueryKey,
} from "@kan/api-client/hooks";

import type { useCardEdits } from "~/lib/card-edits";
import { useSession } from "~/lib/session";
import { useTheme } from "~/lib/ui";

// Mirrors apps/web/src/views/card/components/Dropdown.tsx.
export function CardMenu({
  card,
  edits,
  canEdit,
  canArchive,
  canDelete,
}: {
  card: CardDetailDtoOutput;
  edits: ReturnType<typeof useCardEdits>;
  canEdit: boolean;
  // Creators can archive or delete their own cards without card:edit.
  canArchive: boolean;
  canDelete: boolean;
}) {
  const { colors } = useTheme();
  const { server } = useSession();
  const queryClient = useQueryClient();
  const boardKey = getGetBoardQueryKey(card.list.board.publicId);
  const archived = !!card.archivedAt;

  const share = () => {
    const url = `${server}/cards/${card.publicId}`;
    void Share.share(Platform.OS === "ios" ? { url } : { message: url });
  };

  const duplicate = useMutation({
    mutationFn: () =>
      duplicateCard(card.publicId, {
        listPublicId: card.list.publicId,
        afterCardPublicId: card.publicId,
        copyLabels: true,
        copyMembers: true,
        copyChecklists: true,
      }),
    onSuccess: ({ data }) => {
      void queryClient.invalidateQueries({ queryKey: boardKey });
      router.replace({
        pathname: "/cards/[cardPublicId]",
        params: { cardPublicId: data.publicId },
      });
    },
    onError: (error: Error) =>
      Alert.alert("Couldn't duplicate the card", error.message),
  });

  const remove = useMutation({
    mutationFn: () => deleteCard(card.publicId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: boardKey });
      router.back();
      queryClient.removeQueries({
        queryKey: getGetCardQueryKey(card.publicId),
      });
    },
    onError: (error: Error) =>
      Alert.alert("Couldn't delete the card", error.message),
  });
  const confirmDelete = () => {
    // Ends any edit first, so it isn't saved to the deleted card.
    Keyboard.dismiss();
    Alert.alert("Delete card?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => remove.mutate() },
    ]);
  };
  const toggleArchive = () => edits.archive.mutate(!archived);

  if (Platform.OS === "ios")
    return (
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel="Card actions">
          <Stack.Toolbar.MenuAction icon="square.and.arrow.up" onPress={share}>
            Share link
          </Stack.Toolbar.MenuAction>
          {canEdit && !archived && (
            <Stack.Toolbar.MenuAction
              icon="plus.square.on.square"
              disabled={duplicate.isPending}
              onPress={() => duplicate.mutate()}
            >
              Duplicate
            </Stack.Toolbar.MenuAction>
          )}
          {canArchive && (
            <Stack.Toolbar.MenuAction
              icon={archived ? "tray.and.arrow.up" : "archivebox"}
              onPress={toggleArchive}
            >
              {archived ? "Unarchive" : "Archive"}
            </Stack.Toolbar.MenuAction>
          )}
          {canDelete && (
            <Stack.Toolbar.MenuAction
              icon="trash"
              destructive
              onPress={confirmDelete}
            >
              Delete
            </Stack.Toolbar.MenuAction>
          )}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    );

  // Android: the platform alert holds three actions, so the rest go under
  // "More".
  const actions = [
    { text: "Share link", onPress: share },
    ...(canEdit && !archived
      ? [{ text: "Duplicate", onPress: () => duplicate.mutate() }]
      : []),
    ...(canArchive
      ? [{ text: archived ? "Unarchive" : "Archive", onPress: toggleArchive }]
      : []),
    ...(canDelete ? [{ text: "Delete", onPress: confirmDelete }] : []),
  ];
  const showActions = (list: typeof actions) =>
    Alert.alert(
      "Card",
      undefined,
      list.length > 3
        ? [
            ...list.slice(0, 2),
            { text: "More", onPress: () => showActions(list.slice(2)) },
          ]
        : list,
      { cancelable: true },
    );

  return (
    <Stack.Screen
      options={{
        headerRight: () => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Card actions"
            hitSlop={12}
            onPress={() => showActions(actions)}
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
  );
}
