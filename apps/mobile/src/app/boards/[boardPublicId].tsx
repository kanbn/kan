import Feather from "@expo/vector-icons/Feather";
import Ionicons from "@expo/vector-icons/Ionicons";
import { format, isBefore, isSameYear, startOfDay } from "date-fns";
import { Stack, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import {
  FlatList,
  RefreshControl,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";

import type { BoardDetailDtoOutput } from "@kan/api-client/hooks";
import { useGetBoard } from "@kan/api-client/hooks";

import { LabelDot, useTheme } from "~/lib/ui";

type Board = BoardDetailDtoOutput;
type Card = Board["lists"][number]["cards"][number];

// Matches the web board on small screens: 18rem lists, 20px apart.
const COLUMN_WIDTH = 288;
const GAP = 20;
const EDGE = 10;

export default function BoardScreen() {
  const { boardPublicId, name } = useLocalSearchParams<{
    boardPublicId: string;
    name?: string;
  }>();
  const { styles } = useTheme();
  // A horizontal list doesn't bound its children's height, so cap each list
  // to the visible area or its later cards are unreachable.
  const columnHeight =
    useWindowDimensions().height -
    useHeaderHeight() -
    useSafeAreaInsets().bottom -
    EDGE * 2;
  const { data, error, isPending, isRefetching, refetch } = useGetBoard(
    boardPublicId,
    { cardView: "summary" },
  );
  const board = data?.data;

  return (
    <>
      <Stack.Screen options={{ title: board?.name ?? name ?? "" }} />
      <FlatList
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
          <Text style={styles.empty}>
            {isPending ? "Loading…" : (error?.message ?? "No lists")}
          </Text>
        }
        renderItem={({ item: list }) => (
          <View
            style={[
              styles.column,
              { width: COLUMN_WIDTH, maxHeight: columnHeight },
            ]}
          >
            <View style={styles.columnHeader}>
              <Text style={styles.columnTitle} numberOfLines={1}>
                {list.name}
              </Text>
              <Text style={styles.count}>{list.cards.length}</Text>
            </View>
            <FlatList
              style={{ flexGrow: 0 }}
              data={list.cards}
              keyExtractor={(card) => card.publicId}
              contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
              refreshControl={
                <RefreshControl
                  refreshing={isRefetching}
                  onRefresh={() => void refetch()}
                />
              }
              renderItem={({ item }) =>
                board ? <CardItem card={item} board={board} /> : null
              }
            />
          </View>
        )}
      />
    </>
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
    <View style={styles.card}>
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
                    {format(
                      due,
                      isSameYear(due, new Date()) ? "do MMM" : "do MMM yyyy",
                    )}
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
                <View style={styles.checklist}>
                  <Progress
                    value={Math.round((checklistDone / checklistTotal) * 100)}
                  />
                  <Text style={styles.checklistText}>
                    {checklistDone}/{checklistTotal}
                  </Text>
                </View>
              )}
              {members.length > 0 && (
                <View style={{ flexDirection: "row", paddingLeft: 4 }}>
                  {members.map((m) => (
                    <View
                      key={m.publicId}
                      style={[
                        styles.avatar,
                        m.status === "paused" && { opacity: 0.5 },
                      ]}
                    >
                      <Text style={styles.avatarText}>
                        {initials(m.user?.name ?? "", m.user?.email ?? m.email)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>
        </>
      )}
    </View>
  );
}

const RADIUS = 40;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function Progress({ value }: { value: number }) {
  const { colors } = useTheme();
  const shown = value || 2;
  return (
    <Svg
      width={16}
      height={16}
      viewBox="0 0 100 100"
      style={{ transform: [{ rotate: "-90deg" }] }}
    >
      <Circle
        cx={50}
        cy={50}
        r={RADIUS}
        fill="none"
        stroke={colors.track}
        strokeWidth={14}
      />
      <Circle
        cx={50}
        cy={50}
        r={RADIUS}
        fill="none"
        stroke={value === 100 ? "#22c55e" : "#3b82f6"}
        strokeWidth={14}
        strokeDasharray={CIRCUMFERENCE}
        strokeDashoffset={CIRCUMFERENCE - (shown / 100) * CIRCUMFERENCE}
        strokeLinecap="round"
      />
    </Svg>
  );
}

// Same rules as getInitialsFromName / inferInitialsFromEmail on web.
function initials(name: string, email: string) {
  if (name.trim())
    return name
      .split(" ")
      .map((part) => part.charAt(0).toUpperCase())
      .join("");
  const local = email.split("@")[0] ?? "";
  const parts = local.split(/[._-]/);
  return parts.length > 1
    ? (
        (parts[0]?.[0] ?? "") + (parts[parts.length - 1]?.[0] ?? "")
      ).toUpperCase()
    : local.slice(0, 2).toUpperCase();
}
