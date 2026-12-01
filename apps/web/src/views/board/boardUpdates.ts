import type { CachedCard, CachedList } from "./types";
import type { BoardDetail } from "~/utils/boardCache";

export interface CardInList {
  card: CachedCard;
  list: CachedList;
}

export const findCardInList = (
  board: BoardDetail,
  cardPublicId: string,
): CardInList | undefined => {
  for (const list of board.lists) {
    const card = list.cards.find(({ publicId }) => publicId === cardPublicId);
    if (card) return { card, list };
  }
};

export const updateCardOnBoard = (
  board: BoardDetail,
  cardPublicId: string,
  update: (card: CachedCard) => CachedCard,
): BoardDetail => ({
  ...board,
  lists: board.lists.map((list) => ({
    ...list,
    cards: list.cards.map((card) =>
      card.publicId === cardPublicId ? update(card) : card,
    ),
  })),
});

const withIndexes = (cards: CachedCard[]) =>
  cards.map((card, index) => ({ ...card, index }));

export const moveCardToTop = (
  board: BoardDetail,
  cardPublicId: string,
  listPublicId: string,
): BoardDetail => {
  const card = findCardInList(board, cardPublicId)?.card;
  if (!card) return board;

  return {
    ...board,
    lists: board.lists.map((list) => {
      const rest = list.cards.filter((c) => c.publicId !== cardPublicId);
      if (list.publicId === listPublicId)
        return { ...list, cards: withIndexes([card, ...rest]) };
      return rest.length === list.cards.length
        ? list
        : { ...list, cards: withIndexes(rest) };
    }),
  };
};

export const toggleId = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];
