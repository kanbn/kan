import type { ReactNode } from "react";
import type { StyleProp, TextStyle } from "react-native";
import { Picker, Text as SwiftText, Toggle } from "@expo/ui/swift-ui";
import { tag } from "@expo/ui/swift-ui/modifiers";
import Feather from "@expo/vector-icons/Feather";
import Ionicons from "@expo/vector-icons/Ionicons";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { useInfiniteQuery } from "@tanstack/react-query";
import { formatDistanceToNow, isBefore, startOfDay } from "date-fns";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  Alert,
  Image,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import type { CardDetailDtoOutput } from "@kan/api-client/hooks";
import {
  getCardActivities,
  useGetCard,
  useGetMyPermissions,
  useGetWorkspaceMembers,
} from "@kan/api-client/hooks";

import type { Activity } from "~/lib/activity";
import { activityIcon, activityText } from "~/lib/activity";
import { activitiesKey, useCardEdits } from "~/lib/card-edits";
import { CardMenu } from "~/lib/card-menu";
import { NativeMenu } from "~/lib/native-menu";
import { hasContent, openUrl, RichText } from "~/lib/rich-text";
import { useSession } from "~/lib/session";
import {
  Avatar,
  Button,
  ChecklistProgress,
  CloseButton,
  formatDate,
  LabelDot,
  usePullToRefresh,
  useTheme,
} from "~/lib/ui";

type Card = CardDetailDtoOutput;
type Edits = ReturnType<typeof useCardEdits>;

const PAGE_SIZE = 20;

// Mirrors apps/web/src/views/card/index.tsx.
export default function CardScreen() {
  const { cardPublicId } = useLocalSearchParams<{ cardPublicId: string }>();
  const { styles } = useTheme();
  const card = useGetCard(cardPublicId);
  const edits = useCardEdits(cardPublicId);
  // Oldest first, as web defaults to, with "Load more" for newer pages.
  const activities = useInfiniteQuery({
    queryKey: activitiesKey(cardPublicId),
    queryFn: ({ pageParam }) =>
      getCardActivities(cardPublicId, {
        limit: PAGE_SIZE,
        order: "oldest",
        cursor: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.data.nextCursor ?? undefined,
  });
  const data = card.data?.data;
  const pull = usePullToRefresh(() =>
    Promise.all([card.refetch(), activities.refetch()]),
  );
  const prefix = data?.list.board.workspace.cardPrefix;
  const workspacePublicId = data?.list.board.workspace.publicId ?? "";
  const permissions = useGetMyPermissions(workspacePublicId, {
    query: { enabled: !!workspacePublicId },
  }).data?.data.permissions;
  const canEdit = !!permissions?.includes("card:edit");
  const canComment = !!permissions?.includes("comment:create");
  // Matches web: creators can archive or delete their own cards.
  const userId = useSession().auth.useSession().data?.user.id;
  const isCreator = !!data?.createdBy && data.createdBy === userId;

  return (
    <>
      <Stack.Screen
        options={{
          title:
            prefix && data.cardNumber != null
              ? `${prefix}-${data.cardNumber}`
              : "",
          headerLeft: () => <CloseButton />,
        }}
      />
      {data && (
        <CardMenu
          card={data}
          edits={edits}
          canEdit={canEdit}
          canArchive={canEdit || isCreator}
          canDelete={!!permissions?.includes("card:delete") || isCreator}
        />
      )}
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={styles.list}
        contentContainerStyle={styles.cardPage}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={<RefreshControl {...pull} />}
      >
        {data ? (
          <>
            {data.archivedAt && (
              <Text style={styles.banner}>This card is archived</Text>
            )}
            {canEdit ? (
              <InlineInput
                value={data.title}
                label="Card title"
                maxLength={2000}
                style={styles.cardPageTitle}
                onSave={(title) => edits.update.mutate({ title })}
              />
            ) : (
              <Text style={styles.cardPageTitle}>{data.title}</Text>
            )}
            <Details card={data} edits={canEdit ? edits : undefined} />
            <Description card={data} canEdit={canEdit} />
            <Checklists card={data} edits={canEdit ? edits : undefined} />
            {canEdit && (
              <Button
                title="Add checklist"
                variant="link"
                // Android has no text prompt, so it starts with a default
                // name that can be edited in place.
                onPress={() =>
                  Platform.OS === "ios"
                    ? Alert.prompt(
                        "New checklist",
                        undefined,
                        (name) =>
                          name.trim() && edits.addChecklist.mutate(name.trim()),
                        "plain-text",
                        "Checklist",
                      )
                    : edits.addChecklist.mutate("Checklist")
                }
              />
            )}
            <Attachments card={data} />
            <View style={styles.activity}>
              <Text style={styles.activityTitle}>Activity</Text>
              <ActivityList
                activities={
                  activities.data?.pages.flatMap((p) => p.data.results) ?? []
                }
              />
              {activities.isError && (
                <Button
                  title={`${activities.error.message}. Retry`}
                  variant="link"
                  onPress={() => void activities.refetch()}
                />
              )}
              {activities.hasNextPage && (
                <Button
                  title={
                    activities.isFetchingNextPage
                      ? "Loading..."
                      : "Load more activities"
                  }
                  variant="link"
                  onPress={() => void activities.fetchNextPage()}
                  loading={activities.isFetchingNextPage}
                />
              )}
              {canComment && (
                <NewComment
                  edits={edits}
                  // The feed is oldest first, so load every page to show it.
                  onPosted={async () => {
                    const { data } = await activities.refetch();
                    let more = !!data?.pages.at(-1)?.data.nextCursor;
                    while (more)
                      more = (await activities.fetchNextPage()).hasNextPage;
                  }}
                />
              )}
            </View>
          </>
        ) : (
          <Text style={styles.empty}>
            {card.isPending ? "Loading…" : (card.error?.message ?? "")}
          </Text>
        )}
      </ScrollView>
    </>
  );
}

// Edits text in place and saves when editing ends, or if the card closes
// mid-edit. Shows the saved value except while editing, so a refetch can't
// wipe what's being typed. Emptied text goes back, unless onEmpty handles it.
function InlineInput({
  value,
  label,
  style,
  maxLength,
  onSave,
  onEmpty,
}: {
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
      multiline
      submitBehavior="blurAndSubmit"
      returnKeyType="done"
      maxLength={maxLength}
      selectionColor={colors.text}
    />
  );
}

// Adds items one after another, like Reminders: the field stays focused.
function NewItem({ onAdd }: { onAdd: (title: string) => void }) {
  const { colors, styles } = useTheme();
  const [title, setTitle] = useState("");
  return (
    <View style={styles.checkItem}>
      <Feather name="plus" size={16} color={colors.muted} />
      <TextInput
        accessibilityLabel="New item"
        style={[styles.checkText, { padding: 0 }]}
        placeholder="Add item"
        placeholderTextColor={colors.muted}
        value={title}
        onChangeText={setTitle}
        onSubmitEditing={() => {
          if (title.trim()) onAdd(title.trim());
          setTitle("");
        }}
        submitBehavior="submit"
        returnKeyType="done"
        maxLength={500}
        selectionColor={colors.text}
      />
    </View>
  );
}

function NewComment({
  edits,
  onPosted,
}: {
  edits: Edits;
  onPosted: () => Promise<void>;
}) {
  const { colors, styles } = useTheme();
  const [comment, setComment] = useState("");
  const submit = () => {
    const text = comment.trim();
    if (!text) return;
    edits.addComment.mutate(text, {
      onSuccess: () => {
        setComment("");
        void onPosted();
      },
    });
  };
  return (
    <View style={styles.stack}>
      <TextInput
        accessibilityLabel="Comment"
        style={[styles.input, styles.commentInput]}
        placeholder="Add comment..."
        placeholderTextColor={colors.muted}
        value={comment}
        onChangeText={setComment}
        multiline
      />
      {!!comment.trim() && (
        <Button
          title="Comment"
          onPress={submit}
          loading={edits.addComment.isPending}
        />
      )}
    </View>
  );
}

type Field = "list" | "labels" | "members";

function Details({ card, edits }: { card: Card; edits?: Edits }) {
  const { colors, styles } = useTheme();
  const [open, setOpen] = useState<Field | null>(null);
  const due = card.dueDate ? new Date(card.dueDate) : null;
  const none = (
    <Text style={[styles.detailValue, { color: colors.muted }]}>None</Text>
  );
  const labelIds = card.labels.map((l) => l.publicId);
  const memberIds = card.members.map((m) => m.publicId);
  const assignable =
    useGetWorkspaceMembers(
      card.list.board.workspace.publicId,
      { boardPublicId: card.list.board.publicId },
      { query: { enabled: !!edits, select: (res) => res.data.results } },
    ).data ?? [];

  // iOS shows grouped rows with its own menus, like a native form;
  // elsewhere the row opens an inline picker.
  const row = (
    field: Field,
    label: string,
    value: ReactNode,
    menu: ReactNode,
  ) =>
    Platform.OS === "ios" ? (
      <View style={styles.groupRow}>
        <Text style={styles.groupLabel}>{label}</Text>
        {edits ? (
          <NativeMenu
            fill
            keepOpen={field !== "list"}
            label={<GroupValue>{value}</GroupValue>}
          >
            {menu}
          </NativeMenu>
        ) : (
          <View style={styles.groupValue}>{value}</View>
        )}
      </View>
    ) : (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open === field }}
        disabled={!edits}
        onPress={() => setOpen(open === field ? null : field)}
        style={styles.detailRow}
      >
        <Text style={styles.detailLabel}>{label}</Text>
        {value}
        {edits && (
          <Feather
            name={open === field ? "chevron-up" : "chevron-down"}
            size={16}
            color={colors.muted}
          />
        )}
      </Pressable>
    );

  return (
    <View style={Platform.OS === "ios" ? styles.group : styles.details}>
      {row(
        "list",
        "List",
        <Text style={styles.detailValue}>{card.list.name}</Text>,
        <Picker
          selection={card.list.publicId}
          onSelectionChange={(id: string) => {
            if (id !== card.list.publicId)
              edits?.update.mutate({ listPublicId: id });
          }}
        >
          {card.list.board.lists.map((list) => (
            <SwiftText key={list.publicId} modifiers={[tag(list.publicId)]}>
              {list.name}
            </SwiftText>
          ))}
        </Picker>,
      )}
      {edits && open === "list" && (
        <View style={styles.picker}>
          {card.list.board.lists.map((list) => {
            const selected = list.publicId === card.list.publicId;
            return (
              <Option
                key={list.publicId}
                selected={selected}
                onPress={() => {
                  setOpen(null);
                  if (!selected)
                    edits.update.mutate({ listPublicId: list.publicId });
                }}
              >
                <Text style={styles.detailValue}>{list.name}</Text>
              </Option>
            );
          })}
        </View>
      )}
      {row(
        "labels",
        "Labels",
        card.labels.length ? (
          <View style={[styles.badges, { flex: 1, marginTop: -4 }]}>
            {card.labels.map((l) => (
              <View key={l.publicId} style={styles.badge}>
                <LabelDot colourCode={l.colourCode} />
                <Text style={styles.badgeText}>{l.name}</Text>
              </View>
            ))}
          </View>
        ) : (
          none
        ),
        card.list.board.labels.length ? (
          card.list.board.labels.map((label) => (
            <Toggle
              key={label.publicId}
              label={label.name}
              isOn={labelIds.includes(label.publicId)}
              onIsOnChange={(on) =>
                edits?.toggleLabel.mutate({ publicId: label.publicId, on })
              }
            />
          ))
        ) : (
          <SwiftText>This board has no labels</SwiftText>
        ),
      )}
      {edits && open === "labels" && (
        <View style={styles.picker}>
          {card.list.board.labels.length ? (
            card.list.board.labels.map((label) => {
              const selected = labelIds.includes(label.publicId);
              return (
                <Option
                  key={label.publicId}
                  selected={selected}
                  onPress={() =>
                    edits.toggleLabel.mutate({
                      publicId: label.publicId,
                      on: !selected,
                    })
                  }
                >
                  <LabelDot colourCode={label.colourCode} />
                  <Text style={styles.detailValue}>{label.name}</Text>
                </Option>
              );
            })
          ) : (
            <Text style={[styles.pickerRow, styles.metaText]}>
              This board has no labels
            </Text>
          )}
        </View>
      )}
      {row(
        "members",
        "Members",
        card.members.length ? (
          <View style={{ flex: 1, flexDirection: "row", paddingLeft: 4 }}>
            {card.members.map((m) => (
              <Avatar
                key={m.publicId}
                name={m.user?.name ?? ""}
                email={m.email ?? ""}
                paused={m.status === "paused"}
                overlap
              />
            ))}
          </View>
        ) : (
          none
        ),
        assignable
          .filter(
            (m) => m.status !== "paused" || memberIds.includes(m.publicId),
          )
          .map((member) => (
            <Toggle
              key={member.publicId}
              label={member.user?.name?.trim() || member.email}
              isOn={memberIds.includes(member.publicId)}
              onIsOnChange={(on) => edits?.toggleMember.mutate({ member, on })}
            />
          )),
      )}
      {edits && open === "members" && (
        <View style={styles.picker}>
          {assignable.map((member) => {
            const selected = memberIds.includes(member.publicId);
            // Matches web: paused members can be removed but not added.
            if (member.status === "paused" && !selected) return null;
            return (
              <Option
                key={member.publicId}
                selected={selected}
                onPress={() =>
                  edits.toggleMember.mutate({
                    member,
                    on: !selected,
                  })
                }
              >
                <Avatar
                  name={member.user?.name ?? ""}
                  email={member.email ?? ""}
                  paused={member.status === "paused"}
                />
                <Text style={styles.detailValue} numberOfLines={1}>
                  {member.user?.name?.trim() || member.email}
                </Text>
              </Option>
            );
          })}
        </View>
      )}
      <DueDate due={due} edits={edits} />
    </View>
  );
}

function Option({
  selected,
  onPress,
  children,
}: {
  selected: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const { colors, styles } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.pickerRow,
        pressed && { backgroundColor: colors.tile },
      ]}
      onPress={onPress}
    >
      {children}
      {selected && <Feather name="check" size={14} color={colors.text} />}
    </Pressable>
  );
}

function GroupValue({ children }: { children: ReactNode }) {
  const { colors, styles } = useTheme();
  return (
    <View style={styles.groupValue}>
      <View style={{ flexShrink: 1, alignItems: "flex-end" }}>{children}</View>
      <Ionicons name="chevron-expand" size={14} color={colors.muted} />
    </View>
  );
}

// Opens the platform's own date picker: an inline calendar on iOS, the
// system dialog elsewhere. A new date keeps the old one's time of day, or
// starts at midnight.
function DueDate({ due, edits }: { due: Date | null; edits?: Edits }) {
  const { colors, styles } = useTheme();
  const [picking, setPicking] = useState(false);
  const overdue = !!due && isBefore(due, startOfDay(new Date()));
  const value = due ?? new Date();
  const save = (date: Date | null) =>
    edits?.update.mutate({ dueDate: date?.toISOString() ?? null });
  const pick = (_event: unknown, date: Date) => {
    const base = due ?? startOfDay(new Date());
    const next = new Date(date);
    next.setHours(base.getHours(), base.getMinutes(), 0, 0);
    save(next);
  };

  const text = (
    <Text
      style={[
        styles.detailValue,
        Platform.OS === "ios" && { flex: 0 },
        !due && { color: colors.muted },
        overdue && { color: colors.error },
      ]}
    >
      {due ? formatDate(due) : "None"}
    </Text>
  );

  // The calendar opens on today and only reports a change, so today gets its
  // own row.
  if (Platform.OS === "ios")
    return (
      <>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: picking }}
          disabled={!edits}
          onPress={() => setPicking(!picking)}
          style={styles.groupRow}
        >
          <Text style={styles.groupLabel}>Due date</Text>
          {edits ? (
            <GroupValue>{text}</GroupValue>
          ) : (
            <View style={styles.groupValue}>{text}</View>
          )}
        </Pressable>
        {edits && picking && (
          <View style={styles.groupCell}>
            <DateTimePicker
              value={value}
              mode="date"
              display="inline"
              accentColor={colors.text}
              onValueChange={pick}
            />
          </View>
        )}
        {edits && picking && !due && (
          <Pressable
            accessibilityRole="button"
            onPress={() => save(startOfDay(new Date()))}
            style={styles.groupRow}
          >
            <Text style={styles.groupLabel}>Today</Text>
          </Pressable>
        )}
        {edits && picking && due && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              save(null);
              setPicking(false);
            }}
            style={styles.groupRow}
          >
            <Text style={[styles.groupLabel, { color: colors.error }]}>
              Remove due date
            </Text>
          </Pressable>
        )}
      </>
    );

  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>Due date</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Due date"
        disabled={!edits}
        onPress={() =>
          DateTimePickerAndroid.open({
            value,
            mode: "date",
            onValueChange: pick,
          })
        }
        style={styles.dueValue}
      >
        {text}
      </Pressable>
      {edits &&
        (due ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove due date"
            hitSlop={8}
            onPress={() => save(null)}
          >
            <Feather name="x" size={16} color={colors.muted} />
          </Pressable>
        ) : (
          // The picker opens on today and only reports a change, so today
          // gets its own button.
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => save(startOfDay(new Date()))}
          >
            <Text style={styles.metaText}>Today</Text>
          </Pressable>
        ))}
    </View>
  );
}

// Mobile's editor has no mentions, embeds, code blocks or rules, and would
// flatten plain text or Markdown from the API, so those descriptions stay
// read-only rather than lose content on save.
const editableOnMobile = (html: string) =>
  !hasContent(html) ||
  (/<[a-z][^>]*>/i.test(html) &&
    !/data-type="mention"|data-youtube|<pre|<hr/i.test(html));

function Description({ card, canEdit }: { card: Card; canEdit: boolean }) {
  const { styles } = useTheme();
  const html = card.description ?? "";
  const content = hasContent(html) ? (
    <RichText html={html} />
  ) : (
    <Text style={styles.prose}>
      {canEdit ? "Add description…" : "No description"}
    </Text>
  );
  if (!canEdit || !editableOnMobile(html)) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Edit description"
      onPress={() =>
        router.push({
          pathname: "/cards/[cardPublicId]/description",
          params: { cardPublicId: card.publicId },
        })
      }
    >
      {content}
    </Pressable>
  );
}

function Checklists({ card, edits }: { card: Card; edits?: Edits }) {
  const { colors, styles } = useTheme();
  // Temporary ids aren't on the server yet, so they can't be edited.
  const editable = (publicId: string) =>
    edits && !publicId.startsWith("temp-") ? edits : undefined;

  return card.checklists.map((checklist) => {
    const done = checklist.items.filter((i) => i.completed).length;
    const listEdits = editable(checklist.publicId);
    return (
      <View key={checklist.publicId} style={styles.section}>
        <View style={styles.sectionHeader}>
          {listEdits ? (
            <InlineInput
              value={checklist.name}
              label="Checklist name"
              maxLength={255}
              style={[styles.sectionTitle, { flex: 1 }]}
              onSave={(name) =>
                listEdits.renameChecklist.mutate({
                  publicId: checklist.publicId,
                  name,
                })
              }
            />
          ) : (
            <Text style={[styles.sectionTitle, { flex: 1 }]}>
              {checklist.name}
            </Text>
          )}
          {checklist.items.length > 0 && (
            <ChecklistProgress done={done} total={checklist.items.length} />
          )}
          {listEdits && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Delete ${checklist.name}`}
              hitSlop={8}
              onPress={() => {
                // Ends any edit first, so it isn't saved after the delete.
                Keyboard.dismiss();
                Alert.alert(
                  `Delete "${checklist.name}"?`,
                  "Its items will be deleted too.",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Delete",
                      style: "destructive",
                      onPress: () =>
                        listEdits.removeChecklist.mutate(checklist.publicId),
                    },
                  ],
                );
              }}
            >
              <Feather name="trash-2" size={14} color={colors.muted} />
            </Pressable>
          )}
        </View>
        {checklist.items.map((item) => {
          const itemEdits = editable(item.publicId);
          return (
            <View key={item.publicId} style={styles.checkItem}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{
                  checked: item.completed,
                  disabled: !itemEdits,
                }}
                accessibilityLabel={item.title}
                disabled={!itemEdits}
                hitSlop={10}
                onPress={() =>
                  itemEdits?.updateItem.mutate({
                    publicId: item.publicId,
                    completed: !item.completed,
                  })
                }
                style={[
                  styles.checkbox,
                  item.completed && styles.checkboxChecked,
                ]}
              >
                {item.completed && (
                  <Feather name="check" size={10} color="#ffffff" />
                )}
              </Pressable>
              {itemEdits ? (
                // Emptying an item deletes it, as in Reminders.
                <InlineInput
                  value={item.title}
                  label="Item"
                  maxLength={500}
                  style={styles.checkText}
                  onSave={(title) =>
                    itemEdits.updateItem.mutate({
                      publicId: item.publicId,
                      title,
                    })
                  }
                  onEmpty={() => itemEdits.deleteItem.mutate(item.publicId)}
                />
              ) : (
                <Text style={styles.checkText}>{item.title}</Text>
              )}
            </View>
          );
        })}
        {listEdits && (
          <NewItem
            onAdd={(title) =>
              listEdits.addItem.mutate({
                checklistPublicId: checklist.publicId,
                title,
              })
            }
          />
        )}
      </View>
    );
  });
}

function Attachments({ card }: { card: Card }) {
  const { colors, styles } = useTheme();
  const available = card.attachments.filter((a) => a.url);
  if (!available.length) return null;
  const images = available.filter((a) => a.contentType.startsWith("image/"));
  const files = available.filter((a) => !a.contentType.startsWith("image/"));
  const open = (url: string | null) => {
    if (url) openUrl(url);
  };

  return (
    <View style={styles.section}>
      {images.length > 0 && (
        <View style={styles.thumbs}>
          {images.map((a) => (
            <Pressable
              key={a.publicId}
              accessibilityRole="imagebutton"
              accessibilityLabel={a.originalFilename ?? "Image"}
              style={styles.thumb}
              onPress={() => open(a.url)}
            >
              <Image
                source={{ uri: a.url ?? undefined }}
                style={{ flex: 1 }}
                resizeMode="cover"
              />
            </Pressable>
          ))}
        </View>
      )}
      {files.map((a) => (
        <Pressable
          key={a.publicId}
          accessibilityRole="link"
          style={styles.file}
          onPress={() => open(a.downloadUrl ?? a.url)}
        >
          <Feather name="file-text" size={18} color={colors.muted} />
          <Text style={styles.fileName} numberOfLines={1}>
            {a.originalFilename ?? "File"}
          </Text>
          {a.size != null && (
            <Text style={styles.metaText}>{formatFileSize(a.size)}</Text>
          )}
        </Pressable>
      ))}
    </View>
  );
}

// Mirrors ActivityItems and Comment in apps/web/src/views/card/components.
function ActivityList({ activities }: { activities: Activity[] }) {
  const { colors, styles } = useTheme();
  const { auth } = useSession();
  const userId = auth.useSession().data?.user.id;
  const name = (a: Activity) =>
    a.user?.name?.trim() ? a.user.name : (a.user?.email ?? "Member");
  const ago = (a: Activity) =>
    formatDistanceToNow(new Date(a.createdAt), { addSuffix: true });

  return activities.map((a, index) => {
    if (a.type === "card.updated.comment.added") {
      if (!a.comment || a.comment.deletedAt) return null;
      return (
        <View key={a.publicId} style={styles.comment}>
          <View style={styles.activityRow}>
            <Avatar name={a.user?.name ?? ""} email={a.user?.email ?? ""} />
            <Text style={styles.activityText}>
              <Text style={styles.activityName}>{name(a)}</Text>
              {` · ${ago(a)}`}
              {a.comment.updatedAt ? " (edited)" : ""}
            </Text>
          </View>
          <RichText html={a.comment.comment} />
        </View>
      );
    }

    const parts = activityText(a, userId);
    if (!parts) return null;
    const icon = activityIcon(a);
    return (
      <View key={a.publicId} style={styles.activityRow}>
        <View>
          <Avatar
            name={a.user?.name ?? ""}
            email={a.user?.email ?? ""}
            icon={
              icon ? (
                <Feather name={icon} size={12} color="#ffffff" />
              ) : undefined
            }
          />
          {index !== activities.length - 1 && (
            <View style={styles.activityLine} />
          )}
        </View>
        <Text style={styles.activityText}>
          <Text style={styles.activityName}>{`${name(a)} `}</Text>
          {parts.map((part, i) =>
            typeof part === "string" ? (
              <Fragment key={i}>{part}</Fragment>
            ) : (
              <Text key={i} style={styles.activityName}>
                {part.strong}
              </Text>
            ),
          )}
          <Text style={{ color: colors.muted }}>{` · ${ago(a)}`}</Text>
        </Text>
      </View>
    );
  });
}

function formatFileSize(bytes: number) {
  if (bytes === 0) return "0 B";
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${sizes[i] ?? "B"}`;
}
