import type { getBoard } from "@kan/api-client/hooks";

import type { BoardDetail } from "~/utils/boardCache";

const pick = <T>(byId: Map<string, T>, ids: string[]) =>
  ids.flatMap((id) => byId.get(id) ?? []);

// Cards only carry label and member IDs; this puts the objects back for rendering.
export const resolveBoard = (board: BoardDetail) => {
  const labels = new Map(board.labels.map((label) => [label.publicId, label]));
  const members = new Map(
    [...board.workspace.members, ...board.members].map((member) => [
      member.publicId,
      member,
    ]),
  );
  return {
    ...board,
    lists: board.lists.map((list) => ({
      ...list,
      cards: list.cards.map((card) => ({
        ...card,
        labels: pick(labels, card.labelPublicIds),
        members: pick(members, card.memberPublicIds),
      })),
    })),
  };
};

export type ResolvedBoard = ReturnType<typeof resolveBoard>;

// Module-level so React Query only reruns it when the data changes.
export const selectResolvedBoard = (
  res: Awaited<ReturnType<typeof getBoard>>,
) => resolveBoard(res.data);
