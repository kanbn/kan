import {
  DatePicker,
  Form,
  Host,
  HStack,
  Image,
  Menu,
  Picker,
  Section,
  Spacer,
  Button as SwiftButton,
  Text as SwiftText,
  TextField,
  Toggle,
} from "@expo/ui/swift-ui";
import {
  datePickerStyle,
  foregroundStyle,
  menuActionDismissBehavior,
  onSubmit,
  submitLabel,
  tag,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { startOfDay } from "date-fns";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  createCard,
  getGetBoardQueryKey,
  useGetBoard,
} from "@kan/api-client/hooks";

import { Button, formatDate, useTheme } from "~/lib/ui";

const toggle = (ids: string[], id: string, on: boolean) =>
  on ? [...ids, id] : ids.filter((i) => i !== id);

// iOS uses a native form, like the system apps. Elsewhere the card is created
// in the list it was opened from and the rest is set on the card.
export default function NewCardScreen() {
  const params = useLocalSearchParams<{
    boardPublicId: string;
    listPublicId: string;
  }>();
  const { colors, styles } = useTheme();
  const queryClient = useQueryClient();
  const board = useGetBoard(params.boardPublicId, { cardView: "summary" }).data
    ?.data;
  const [title, setTitle] = useState("");
  const [listPublicId, setListPublicId] = useState(params.listPublicId);
  const [labelIds, setLabelIds] = useState<string[]>([]);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [due, setDue] = useState<Date | null>(null);
  const [pickingDue, setPickingDue] = useState(false);

  const create = useMutation({
    mutationKey: ["create-card"],
    mutationFn: (title: string) =>
      createCard({
        title,
        description: "",
        listPublicId,
        labelPublicIds: labelIds,
        memberPublicIds: memberIds,
        position: "start",
        dueDate: due?.toISOString() ?? null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: getGetBoardQueryKey(params.boardPublicId),
      });
      router.back();
    },
    onError: (error: Error) =>
      Alert.alert("Couldn't create the card", error.message),
  });
  const canSubmit = !!title.trim() && !create.isPending;
  const submit = () => {
    // isPending only updates on the next render; the cache knows straight
    // away, so a double tap can't create two.
    if (canSubmit && !queryClient.isMutating({ mutationKey: ["create-card"] }))
      create.mutate(title.trim());
  };

  const list = board?.lists.find((l) => l.publicId === listPublicId);
  const members = board?.workspace.members.filter((m) => m.status !== "paused");

  if (Platform.OS !== "ios") {
    return (
      <ScrollView
        style={styles.list}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <View style={styles.sheetBody}>
          <TextInput
            accessibilityLabel="Card title"
            style={styles.sheetTitleInput}
            placeholder="Card title"
            placeholderTextColor={colors.muted}
            value={title}
            onChangeText={(text) => setTitle(text.replace(/\s*\n\s*/g, " "))}
            onSubmitEditing={submit}
            autoFocus
            multiline
            submitBehavior="submit"
            returnKeyType="done"
            maxLength={2000}
            selectionColor={colors.text}
          />
          {list && (
            <View style={styles.chips}>
              <View style={styles.chip}>
                <Text style={styles.chipText}>{list.name}</Text>
              </View>
            </View>
          )}
        </View>
        <View style={styles.sheetFooter}>
          <Button
            title="Create card"
            onPress={submit}
            loading={create.isPending}
          />
        </View>
      </ScrollView>
    );
  }

  const secondary = foregroundStyle({
    type: "hierarchical",
    style: "secondary",
  });
  const row = (label: string, value: string | undefined) => (
    <HStack>
      <SwiftText>{label}</SwiftText>
      <Spacer />
      <HStack spacing={4}>
        <SwiftText modifiers={[secondary]}>{value || "None"}</SwiftText>
        <Image
          systemName="chevron.up.chevron.down"
          size={12}
          modifiers={[secondary]}
        />
      </HStack>
    </HStack>
  );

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
              placeholder="Card title"
              autoFocus
              maxLength={2000}
              onTextChange={setTitle}
              modifiers={[submitLabel("done"), onSubmit(submit)]}
            />
          </Section>
          {board && (
            <Section>
              <Picker
                label="List"
                selection={listPublicId}
                onSelectionChange={(id: string) => setListPublicId(id)}
              >
                {board.lists.map((l) => (
                  <SwiftText key={l.publicId} modifiers={[tag(l.publicId)]}>
                    {l.name}
                  </SwiftText>
                ))}
              </Picker>
              <Menu
                modifiers={[
                  menuActionDismissBehavior("disabled"),
                  tint(colors.text),
                ]}
                label={row(
                  "Members",
                  members
                    ?.filter((m) => memberIds.includes(m.publicId))
                    .map((m) => m.user?.name?.trim() || m.email)
                    .join(", "),
                )}
              >
                {members?.map((m) => (
                  <Toggle
                    key={m.publicId}
                    label={m.user?.name?.trim() || m.email}
                    isOn={memberIds.includes(m.publicId)}
                    onIsOnChange={(on) =>
                      setMemberIds((ids) => toggle(ids, m.publicId, on))
                    }
                  />
                ))}
              </Menu>
              <Menu
                modifiers={[
                  menuActionDismissBehavior("disabled"),
                  tint(colors.text),
                ]}
                label={row(
                  "Labels",
                  board.labels
                    .filter((l) => labelIds.includes(l.publicId))
                    .map((l) => l.name)
                    .join(", "),
                )}
              >
                {board.labels.length ? (
                  board.labels.map((l) => (
                    <Toggle
                      key={l.publicId}
                      label={l.name}
                      isOn={labelIds.includes(l.publicId)}
                      onIsOnChange={(on) =>
                        setLabelIds((ids) => toggle(ids, l.publicId, on))
                      }
                    />
                  ))
                ) : (
                  <SwiftText>This board has no labels</SwiftText>
                )}
              </Menu>
            </Section>
          )}
          <Section>
            {/* A native date picker can't be empty, so opening it picks today. */}
            <SwiftButton
              modifiers={[tint(colors.text)]}
              onPress={() => {
                setDue((d) => d ?? startOfDay(new Date()));
                setPickingDue((open) => !open);
              }}
            >
              {row("Due date", due ? formatDate(due) : undefined)}
            </SwiftButton>
            {pickingDue && due && (
              <DatePicker
                selection={due}
                onDateChange={(date) => setDue(startOfDay(date))}
                modifiers={[datePickerStyle("graphical"), tint(colors.text)]}
              />
            )}
            {due && (
              <SwiftButton
                role="destructive"
                label="Remove due date"
                onPress={() => {
                  setDue(null);
                  setPickingDue(false);
                }}
              />
            )}
          </Section>
        </Form>
      </Host>
    </>
  );
}
