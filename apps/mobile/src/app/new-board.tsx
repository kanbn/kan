import {
  Form,
  Host,
  Picker,
  Section,
  Text as SwiftText,
  TextField,
} from "@expo/ui/swift-ui";
import { onSubmit, submitLabel, tag } from "@expo/ui/swift-ui/modifiers";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, Platform, TextInput, View } from "react-native";

import type { UpdateBoardDtoVisibility } from "@kan/api-client/hooks";
import {
  createBoard,
  getGetBoardsQueryKey,
  updateBoard,
  useGetBoards,
} from "@kan/api-client/hooks";

import { Button, useTheme } from "~/lib/ui";
import { useCurrentWorkspace } from "~/lib/workspace";

// Mirrors apps/web/src/views/boards/components/NewBoardForm.tsx.
export default function NewBoardScreen() {
  const { colors, styles } = useTheme();
  const queryClient = useQueryClient();
  const workspacePublicId = useCurrentWorkspace().current?.publicId ?? "";
  const templates = useGetBoards(
    workspacePublicId,
    { type: "template" },
    { query: { enabled: Platform.OS === "ios" && !!workspacePublicId } },
  ).data?.data.results;
  const [name, setName] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [visibility, setVisibility] =
    useState<UpdateBoardDtoVisibility>("private");

  const create = useMutation({
    mutationKey: ["create-board"],
    mutationFn: async (name: string) => {
      const template = templates?.find((t) => t.publicId === templateId);
      const created = await createBoard(workspacePublicId, {
        name,
        sourceBoardPublicId: template?.publicId,
        lists: template?.lists.map((l) => l.name) ?? [],
        labels: template?.labels.map((l) => l.name) ?? [],
      });
      // Boards are created private; the API only sets visibility on update.
      // The board exists either way, so a failure here mustn't read as one.
      if (visibility === "public")
        await updateBoard(created.data.publicId, { visibility }).catch(
          (error: Error) =>
            Alert.alert("Couldn't make the board public", error.message),
        );
      return created;
    },
    onSuccess: ({ data: board }) => {
      void queryClient.invalidateQueries({
        queryKey: getGetBoardsQueryKey(workspacePublicId),
      });
      router.back();
      router.push({
        pathname: "/boards/[boardPublicId]",
        params: { boardPublicId: board.publicId, name: board.name },
      });
    },
    onError: (error: Error) =>
      Alert.alert("Couldn't create the board", error.message),
  });
  const canSubmit = !!name.trim() && !!workspacePublicId && !create.isPending;
  const submit = () => {
    // isPending only updates on the next render; the cache knows straight
    // away, so a double tap can't create two.
    if (canSubmit && !queryClient.isMutating({ mutationKey: ["create-board"] }))
      create.mutate(name.trim());
  };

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
          autoFocus
          returnKeyType="done"
          maxLength={100}
          selectionColor={colors.text}
        />
        <Button
          title="Create board"
          onPress={submit}
          loading={create.isPending}
        />
      </View>
    );
  }

  return (
    <>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          variant="done"
          tintColor={colors.text}
          disabled={!canSubmit}
          onPress={submit}
        >
          Create
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Host style={{ flex: 1 }}>
        <Form>
          <Section>
            <TextField
              placeholder="Board name"
              autoFocus
              maxLength={100}
              onTextChange={setName}
              modifiers={[submitLabel("done"), onSubmit(submit)]}
            />
          </Section>
          <Section
            footer={
              <SwiftText>
                {visibility === "public"
                  ? "Anyone with the link can view this board."
                  : "Only workspace members can view this board."}
              </SwiftText>
            }
          >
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
          {!!templates?.length && (
            <Section>
              <Picker
                label="Template"
                selection={templateId}
                onSelectionChange={(id: string) => setTemplateId(id)}
              >
                <SwiftText modifiers={[tag("")]}>None</SwiftText>
                {templates.map((t) => (
                  <SwiftText key={t.publicId} modifiers={[tag(t.publicId)]}>
                    {t.name}
                  </SwiftText>
                ))}
              </Picker>
            </Section>
          )}
        </Form>
      </Host>
    </>
  );
}
