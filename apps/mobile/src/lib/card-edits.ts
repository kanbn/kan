import type { MutateOptions, QueryClient } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert } from "react-native";

import type {
  CardDetailDtoOutput,
  getCard,
  UpdateCardDto,
} from "@kan/api-client/hooks";
import {
  addCardComment,
  addCardLabel,
  addCardMember,
  getGetBoardQueryKey,
  getGetCardQueryKey,
  removeCardLabel,
  removeCardMember,
  updateCard,
  updateChecklistItem,
} from "@kan/api-client/hooks";

type Card = CardDetailDtoOutput;
type Cached = Awaited<ReturnType<typeof getCard>>;
interface Toggle {
  publicId: string;
  on: boolean;
}

export const activitiesKey = (cardPublicId: string) => [
  "card-activities",
  cardPublicId,
];

// Edits in flight per card, so only the last one to finish refetches and a
// refetch never overwrites an edit that is still being sent.
const inFlight = new Map<string, number>();

function refresh(queryClient: QueryClient, cardPublicId: string) {
  const cardKey = getGetCardQueryKey(cardPublicId);
  const board = queryClient.getQueryData<Cached>(cardKey)?.data.list.board;
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: cardKey }),
    queryClient.invalidateQueries({ queryKey: activitiesKey(cardPublicId) }),
    board &&
      queryClient.invalidateQueries({
        queryKey: getGetBoardQueryKey(board.publicId),
      }),
  ]);
}

// Shows the change straight away, sends a card's edits one at a time in the
// order they were made, and refetches once they have all finished, which also
// undoes any the server refused.
function useCardMutation<V>(
  cardPublicId: string,
  send: (vars: V) => Promise<unknown>,
  apply?: (card: Card, vars: V) => Card,
) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: send,
    scope: { id: `card:${cardPublicId}` },
    onError: (error: Error) =>
      Alert.alert("Couldn't save your change", error.message),
    onSettled: () => {
      const left = (inFlight.get(cardPublicId) ?? 1) - 1;
      inFlight.set(cardPublicId, left);
      if (!left) return refresh(queryClient, cardPublicId);
    },
  });

  return {
    isPending: mutation.isPending,
    mutate: (vars: V, options?: MutateOptions<unknown, Error, V>) => {
      if (apply) {
        const cardKey = getGetCardQueryKey(cardPublicId);
        void queryClient.cancelQueries({ queryKey: cardKey });
        queryClient.setQueryData<Cached>(
          cardKey,
          (old) => old && { ...old, data: apply(old.data, vars) },
        );
      }
      inFlight.set(cardPublicId, (inFlight.get(cardPublicId) ?? 0) + 1);
      mutation.mutate(vars, options);
    },
  };
}

export function useCardEdits(cardPublicId: string) {
  const update = useCardMutation(
    cardPublicId,
    (data: UpdateCardDto) => updateCard(cardPublicId, data),
    (card, data) => {
      const list = card.list.board.lists.find(
        (l) => l.publicId === data.listPublicId,
      );
      return {
        ...card,
        title: data.title ?? card.title,
        list: list ? { ...card.list, ...list } : card.list,
        dueDate: data.dueDate !== undefined ? data.dueDate : card.dueDate,
      };
    },
  );

  const toggleItem = useCardMutation(
    cardPublicId,
    (item: { publicId: string; completed: boolean }) =>
      updateChecklistItem(item.publicId, { completed: item.completed }),
    (card, item) => ({
      ...card,
      checklists: card.checklists.map((c) => ({
        ...c,
        items: c.items.map((i) =>
          i.publicId === item.publicId
            ? { ...i, completed: item.completed }
            : i,
        ),
      })),
    }),
  );

  const toggleLabel = useCardMutation(
    cardPublicId,
    ({ publicId, on }: Toggle) =>
      (on ? addCardLabel : removeCardLabel)(cardPublicId, publicId),
    (card, { publicId, on }) => ({
      ...card,
      labels: on
        ? [
            ...card.labels,
            ...card.list.board.labels.filter((l) => l.publicId === publicId),
          ]
        : card.labels.filter((l) => l.publicId !== publicId),
    }),
  );

  const toggleMember = useCardMutation(
    cardPublicId,
    ({ publicId, on }: Toggle) =>
      (on ? addCardMember : removeCardMember)(cardPublicId, publicId),
    (card, { publicId, on }) => ({
      ...card,
      members: on
        ? [
            ...card.members,
            ...card.list.board.workspace.members.filter(
              (m) => m.publicId === publicId,
            ),
          ]
        : card.members.filter((m) => m.publicId !== publicId),
    }),
  );

  const addComment = useCardMutation(cardPublicId, (comment: string) =>
    addCardComment(cardPublicId, { comment }),
  );

  return { update, toggleItem, toggleLabel, toggleMember, addComment };
}
