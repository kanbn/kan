import type { MutateOptions, QueryClient } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert } from "react-native";

import type {
  CardDetailDtoOutput,
  getCard,
  UpdateCardDto,
  UpdateChecklistItemDto,
} from "@kan/api-client/hooks";
import {
  addCardComment,
  addCardLabel,
  addCardMember,
  archiveCard,
  createChecklist,
  createChecklistItem,
  deleteChecklist,
  deleteChecklistItem,
  getGetBoardQueryKey,
  getGetCardQueryKey,
  removeCardLabel,
  removeCardMember,
  unarchiveCard,
  updateCard,
  updateChecklist,
  updateChecklistItem,
} from "@kan/api-client/hooks";

type Card = CardDetailDtoOutput;
type Checklist = Card["checklists"][number];
type Item = Checklist["items"][number];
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

// Ids for rows shown until the refetch brings the real ones.
let temps = 0;
const tempId = () => `temp-${++temps}`;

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
        description: data.description ?? card.description,
        list: list ? { ...card.list, ...list } : card.list,
        dueDate: data.dueDate !== undefined ? data.dueDate : card.dueDate,
      };
    },
  );

  // Applies a change to the checklists, or to one checklist's items.
  const checklists = (card: Card, f: (c: Checklist[]) => Checklist[]) => ({
    ...card,
    checklists: f(card.checklists),
  });
  const items = (
    card: Card,
    checklistPublicId: string,
    f: (i: Item[]) => Item[],
  ) =>
    checklists(card, (cs) =>
      cs.map((c) =>
        c.publicId === checklistPublicId ? { ...c, items: f(c.items) } : c,
      ),
    );
  const everyItem = (card: Card, f: (i: Item[]) => Item[]) =>
    checklists(card, (cs) => cs.map((c) => ({ ...c, items: f(c.items) })));

  const updateItem = useCardMutation(
    cardPublicId,
    ({ publicId, ...data }: { publicId: string } & UpdateChecklistItemDto) =>
      updateChecklistItem(publicId, data),
    (card, { publicId, ...data }) =>
      everyItem(card, (is) =>
        is.map((i) => (i.publicId === publicId ? { ...i, ...data } : i)),
      ),
  );

  const addItem = useCardMutation(
    cardPublicId,
    (v: { checklistPublicId: string; title: string }) =>
      createChecklistItem(v.checklistPublicId, { title: v.title }),
    (card, v) =>
      items(card, v.checklistPublicId, (is) => [
        ...is,
        {
          publicId: tempId(),
          title: v.title,
          completed: false,
          index: is.length,
        },
      ]),
  );

  const deleteItem = useCardMutation(
    cardPublicId,
    (publicId: string) => deleteChecklistItem(publicId),
    (card, publicId) =>
      everyItem(card, (is) => is.filter((i) => i.publicId !== publicId)),
  );

  const addChecklist = useCardMutation(
    cardPublicId,
    (name: string) => createChecklist(cardPublicId, { name }),
    (card, name) =>
      checklists(card, (cs) => [
        ...cs,
        { publicId: tempId(), name, index: cs.length, items: [] },
      ]),
  );

  const renameChecklist = useCardMutation(
    cardPublicId,
    (v: { publicId: string; name: string }) =>
      updateChecklist(v.publicId, { name: v.name }),
    (card, v) =>
      checklists(card, (cs) =>
        cs.map((c) => (c.publicId === v.publicId ? { ...c, name: v.name } : c)),
      ),
  );

  const removeChecklist = useCardMutation(
    cardPublicId,
    (publicId: string) => deleteChecklist(publicId),
    (card, publicId) =>
      checklists(card, (cs) => cs.filter((c) => c.publicId !== publicId)),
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
    ({ member, on }: { member: Card["members"][number]; on: boolean }) =>
      (on ? addCardMember : removeCardMember)(cardPublicId, member.publicId),
    (card, { member, on }) => ({
      ...card,
      members: on
        ? [...card.members, member]
        : card.members.filter((m) => m.publicId !== member.publicId),
    }),
  );

  const addComment = useCardMutation(cardPublicId, (comment: string) =>
    addCardComment(cardPublicId, { comment }),
  );

  const archive = useCardMutation(
    cardPublicId,
    (on: boolean) => (on ? archiveCard : unarchiveCard)(cardPublicId),
    (card, on) => ({
      ...card,
      archivedAt: on ? new Date().toISOString() : null,
    }),
  );

  return {
    update,
    updateItem,
    addItem,
    deleteItem,
    addChecklist,
    renameChecklist,
    removeChecklist,
    toggleLabel,
    toggleMember,
    addComment,
    archive,
  };
}
