import { Form, Host, Section, TextField } from "@expo/ui/swift-ui";
import { onSubmit, submitLabel } from "@expo/ui/swift-ui/modifiers";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, Platform, TextInput, View } from "react-native";

import {
  createWorkspace,
  getGetWorkspacesQueryKey,
} from "@kan/api-client/hooks";

import { Button, useTheme } from "~/lib/ui";
import { useCurrentWorkspace } from "~/lib/workspace";

// Mirrors apps/web/src/views/onboarding/workspace-details. The server
// generates the URL; custom ones need a paid plan.
export default function NewWorkspaceScreen() {
  const { colors, styles } = useTheme();
  const queryClient = useQueryClient();
  const { select } = useCurrentWorkspace();
  const [name, setName] = useState("");

  const create = useMutation({
    mutationKey: ["create-workspace"],
    mutationFn: (name: string) => createWorkspace({ name }),
    onSuccess: async ({ data: workspace }) => {
      await queryClient.invalidateQueries({
        queryKey: getGetWorkspacesQueryKey(),
      });
      select(workspace.publicId);
      router.dismissTo("/");
    },
    onError: (error: Error) =>
      Alert.alert("Couldn't create the workspace", error.message),
  });
  const canSubmit = !!name.trim() && !create.isPending;
  const submit = () => {
    // isPending only updates on the next render; the cache knows straight
    // away, so a double tap can't create two.
    if (
      canSubmit &&
      !queryClient.isMutating({ mutationKey: ["create-workspace"] })
    )
      create.mutate(name.trim());
  };

  if (Platform.OS !== "ios") {
    return (
      <View style={[styles.list, styles.sheetBody]}>
        <TextInput
          accessibilityLabel="Workspace name"
          style={styles.sheetTitleInput}
          placeholder="Workspace name"
          placeholderTextColor={colors.muted}
          value={name}
          onChangeText={setName}
          onSubmitEditing={submit}
          autoFocus
          returnKeyType="done"
          maxLength={64}
          selectionColor={colors.text}
        />
        <Button
          title="Create workspace"
          onPress={submit}
          loading={create.isPending}
          disabled={!name.trim()}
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
              placeholder="Workspace name"
              autoFocus
              maxLength={64}
              onTextChange={setName}
              modifiers={[submitLabel("done"), onSubmit(submit)]}
            />
          </Section>
        </Form>
      </Host>
    </>
  );
}
