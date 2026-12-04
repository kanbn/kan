import Feather from "@expo/vector-icons/Feather";
import Ionicons from "@expo/vector-icons/Ionicons";
import { isBefore, startOfDay } from "date-fns";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import {
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { BoardDetailDtoOutput } from "@kan/api-client/hooks";
import { useGetBoard, useGetMyPermissions } from "@kan/api-client/hooks";

import {
  Avatar,
  ChecklistProgress,
  formatDate,
  LabelDot,
  usePullToRefresh,
  useTheme,
} from "~/lib/ui";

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
  const { colors, styles } = useTheme();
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
  const canCreate = !!useGetMyPermissions(workspacePublicId, {
    query: { enabled: !!workspacePublicId },
  }).data?.data.permissions.includes("card:create");
  const pull = usePullToRefresh(refetch);
  const addCard = (listPublicId: string) =>
    router.push({
      pathname: "/boards/[boardPublicId]/new-card",
      params: { boardPublicId, listPublicId },
    });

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
              {canCreate && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Add card to ${list.name}`}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.addCardIcon,
                    pressed && { backgroundColor: colors.tile },
                  ]}
                  onPress={() => addCard(list.publicId)}
                >
                  <Feather name="plus" size={16} color={colors.muted} />
                </Pressable>
              )}
            </View>
            <FlatList
              style={{ flexGrow: 0, flexShrink: 1 }}
              data={list.cards}
              keyExtractor={(card) => card.publicId}
              contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
              refreshControl={<RefreshControl {...pull} />}
              renderItem={({ item }) =>
                board ? <CardItem card={item} board={board} /> : null
              }
            />
            {canCreate && (
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.addCard,
                  pressed && { backgroundColor: colors.tile },
                ]}
                onPress={() => addCard(list.publicId)}
              >
                <Feather name="plus" size={14} color={colors.muted} />
                <Text style={styles.addCardText}>Add card</Text>
              </Pressable>
            )}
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
                      email={m.user?.email ?? m.email}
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
