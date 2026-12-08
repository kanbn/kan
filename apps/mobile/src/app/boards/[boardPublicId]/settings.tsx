import {
  Form,
  Host,
  Picker,
  Section,
  Button as SwiftButton,
  Text as SwiftText,
  TextField,
  useNativeState,
} from "@expo/ui/swift-ui";
import { onSubmit, submitLabel, tag } from "@expo/ui/swift-ui/modifiers";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Keyboard,
  Platform,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import type {
  BoardDetailDtoOutput,
  UpdateBoardDtoVisibility,
} from "@kan/api-client/hooks";
import {
  deleteBoard,
  getGetBoardQueryKey,
  getGetBoardsQueryKey,
  updateBoard,
  useGetBoard,
  useGetMyPermissions,
} from "@kan/api-client/hooks";

import { Button, useTheme } from "~/lib/ui";

export default function BoardSettingsScreen() {
  const { boardPublicId } = useLocalSearchParams<{ boardPublicId: string }>();
  const { styles } = useTheme();
  const board = useGetBoard(boardPublicId, { cardView: "summary" });
  const data = board.data?.data;
  // The form reads the name once, so it waits for the board.
  return data ? (
    <Settings board={data} />
  ) : (
    <View style={styles.list}>
      <Text style={styles.empty}>
        {board.isPending ? "Loading…" : (board.error?.message ?? "")}
      </Text>
    </View>
  );
}

function Settings({ board }: { board: BoardDetailDtoOutput }) {
  const { colors, styles } = useTheme();
  const queryClient = useQueryClient();
  const permissions =
    useGetMyPermissions(board.workspace.publicId).data?.data.permissions ?? [];
  const canEdit = permissions.includes("board:edit");
  const canDelete = permissions.includes("board:delete");
  const nameState = useNativeState(board.name);
  const [name, setName] = useState(board.name);
  const [visibility, setVisibility] = useState<UpdateBoardDtoVisibility>(
    board.visibility,
  );
  const boardsKey = getGetBoardsQueryKey(board.workspace.publicId);

  const save = useMutation({
    mutationKey: ["update-board"],
    mutationFn: () =>
      updateBoard(board.publicId, {
        ...(name.trim() !== board.name && { name: name.trim() }),
        ...(visibility !== board.visibility && { visibility }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: getGetBoardQueryKey(board.publicId),
      });
      void queryClient.invalidateQueries({ queryKey: boardsKey });
      router.back();
    },
    onError: (error: Error) =>
      Alert.alert("Couldn't save the board", error.message),
  });
  const changed = name.trim() !== board.name || visibility !== board.visibility;
  const canSave = canEdit && !!name.trim() && !save.isPending;
  const submit = () => {
    if (!changed) return router.back();
    // isPending only updates on the next render; the cache knows straight
    // away, so a double tap can't save twice.
    if (canSave && !queryClient.isMutating({ mutationKey: ["update-board"] }))
      save.mutate();
  };

  const remove = useMutation({
    mutationFn: () => deleteBoard(board.publicId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: boardsKey });
      router.dismissTo("/");
      queryClient.removeQueries({
        queryKey: getGetBoardQueryKey(board.publicId),
      });
    },
    onError: (error: Error) =>
      Alert.alert("Couldn't delete the board", error.message),
  });
  const confirmDelete = () => {
    Keyboard.dismiss();
    Alert.alert(
      `Delete ${board.name}?`,
      "Its lists and cards are deleted too. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => remove.mutate(),
        },
      ],
    );
  };
  const visibilityNote =
    visibility === "public"
      ? "Anyone with the link can view this board."
      : "Only workspace members can view this board.";

  if (Platform.OS !== "ios") {
    return (
      <View style={[styles.list, styles.sheetBody]}>
        <TextInput
          accessibilityLabel="Board name"
          style={styles.sheetTitleInput}
          placeholder="Board name"
          placeholderTextColor={colors.muted}
          value={name}
          onChangeText={setName}
          onSubmitEditing={submit}
          editable={canEdit}
          returnKeyType="done"
          maxLength={100}
          selectionColor={colors.text}
        />
        <View style={styles.detailRow}>
          <Text style={[styles.detailLabel, { flex: 1 }]}>Public</Text>
          <Switch
            accessibilityLabel="Public"
            disabled={!canEdit}
            value={visibility === "public"}
            onValueChange={(on) => setVisibility(on ? "public" : "private")}
          />
        </View>
        <Text style={styles.empty}>{visibilityNote}</Text>
        {canEdit && (
          <Button
            title="Save"
            onPress={submit}
            loading={save.isPending}
            disabled={!canSave}
          />
        )}
        {canDelete && (
          <Button title="Delete board" variant="link" onPress={confirmDelete} />
        )}
      </View>
    );
  }

  return (
    <>
      {canEdit && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            variant="done"
            tintColor={colors.text}
            disabled={!canSave}
            onPress={submit}
          >
            Save
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      )}
      <Host style={{ flex: 1 }}>
        <Form>
          <Section>
            <TextField
              text={nameState}
              placeholder="Board name"
              maxLength={100}
              onTextChange={setName}
              modifiers={[submitLabel("done"), onSubmit(submit)]}
            />
          </Section>
          <Section footer={<SwiftText>{visibilityNote}</SwiftText>}>
            <Picker
              label="Visibility"
              selection={visibility}
              onSelectionChange={(v: UpdateBoardDtoVisibility) =>
                setVisibility(v)
              }
            >
              <SwiftText modifiers={[tag("private")]}>Private</SwiftText>
              <SwiftText modifiers={[tag("public")]}>Public</SwiftText>
            </Picker>
          </Section>
          {canDelete && (
            <Section>
              <SwiftButton
                role="destructive"
                label="Delete board"
                onPress={confirmDelete}
              />
            </Section>
          )}
        </Form>
      </Host>
    </>
  );
}
