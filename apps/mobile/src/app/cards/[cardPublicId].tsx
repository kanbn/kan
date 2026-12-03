import Feather from "@expo/vector-icons/Feather";
import { useInfiniteQuery } from "@tanstack/react-query";
import { formatDistanceToNow, isBefore, startOfDay } from "date-fns";
import { Stack, useLocalSearchParams } from "expo-router";
import { Fragment } from "react";
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";

import type { CardDetailDtoOutput } from "@kan/api-client/hooks";
import { getCardActivities, useGetCard } from "@kan/api-client/hooks";

import type { Activity } from "~/lib/activity";
import { activityIcon, activityText } from "~/lib/activity";
import { hasContent, openUrl, RichText } from "~/lib/rich-text";
import { useSession } from "~/lib/session";
import {
  Avatar,
  Button,
  ChecklistProgress,
  CloseButton,
  formatDate,
  LabelDot,
  useTheme,
} from "~/lib/ui";

type Card = CardDetailDtoOutput;

const PAGE_SIZE = 20;

// Read-only version of apps/web/src/views/card/index.tsx.
export default function CardScreen() {
  const { cardPublicId } = useLocalSearchParams<{ cardPublicId: string }>();
  const { styles } = useTheme();
  const card = useGetCard(cardPublicId);
  // Oldest first, as web defaults to, with "Load more" for newer pages.
  const activities = useInfiniteQuery({
    queryKey: ["card-activities", cardPublicId],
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
  const prefix = data?.list.board.workspace.cardPrefix;

  return (
    <>
      <Stack.Screen
        options={{
          title:
            prefix && data.cardNumber != null
              ? `${prefix}-${data.cardNumber}`
              : "",
          headerRight: () => <CloseButton />,
        }}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={styles.list}
        contentContainerStyle={styles.cardPage}
        refreshControl={
          <RefreshControl
            refreshing={card.isRefetching || activities.isRefetching}
            onRefresh={() => {
              void card.refetch();
              void activities.refetch();
            }}
          />
        }
      >
        {data ? (
          <>
            {data.archivedAt && (
              <Text style={styles.banner}>This card is archived</Text>
            )}
            <Text style={styles.cardPageTitle}>{data.title}</Text>
            <Details card={data} />
            {hasContent(data.description) ? (
              <RichText html={data.description ?? ""} />
            ) : (
              <Text style={styles.prose}>No description</Text>
            )}
            <Checklists card={data} />
            <Attachments card={data} />
            <View style={styles.activity}>
              <Text style={styles.activityTitle}>Activity</Text>
              <ActivityList
                activities={
                  activities.data?.pages.flatMap((p) => p.data.activities) ?? []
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

function Details({ card }: { card: Card }) {
  const { colors, styles } = useTheme();
  const due = card.dueDate ? new Date(card.dueDate) : null;
  const overdue = !!due && isBefore(due, startOfDay(new Date()));
  const none = (
    <Text style={[styles.detailValue, { color: colors.muted }]}>None</Text>
  );

  return (
    <View style={styles.details}>
      <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>List</Text>
        <Text style={styles.detailValue}>{card.list.name}</Text>
      </View>
      <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>Labels</Text>
        {card.labels.length ? (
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
        )}
      </View>
      <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>Members</Text>
        {card.members.length ? (
          <View style={{ flexDirection: "row", paddingLeft: 4 }}>
            {card.members.map((m) => (
              <Avatar
                key={m.publicId}
                name={m.user?.name ?? ""}
                email={m.email}
                paused={m.status === "paused"}
                overlap
              />
            ))}
          </View>
        ) : (
          none
        )}
      </View>
      <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>Due date</Text>
        {due ? (
          <Text
            style={[styles.detailValue, overdue && { color: colors.error }]}
          >
            {formatDate(due)}
          </Text>
        ) : (
          none
        )}
      </View>
    </View>
  );
}

function Checklists({ card }: { card: Card }) {
  const { styles } = useTheme();
  if (!card.checklists.length) return null;
  return card.checklists.map((checklist) => {
    const done = checklist.items.filter((i) => i.completed).length;
    return (
      <View key={checklist.publicId} style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { flex: 1 }]}>
            {checklist.name}
          </Text>
          {checklist.items.length > 0 && (
            <ChecklistProgress done={done} total={checklist.items.length} />
          )}
        </View>
        {checklist.items.map((item) => (
          <View key={item.publicId} style={styles.checkItem}>
            <View
              accessibilityRole="checkbox"
              accessibilityState={{ checked: item.completed }}
              style={[
                styles.checkbox,
                item.completed && styles.checkboxChecked,
              ]}
            >
              {item.completed && (
                <Feather name="check" size={10} color="#ffffff" />
              )}
            </View>
            <Text style={styles.checkText}>{item.title}</Text>
          </View>
        ))}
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
