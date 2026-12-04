import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";

import type { CardPriority } from "@kan/shared/constants";
import {
  addCardLabel,
  addCardMember,
  duplicateCard,
  removeCardLabel,
  removeCardMember,
} from "@kan/api-client/hooks";

import type { BoardDetail, BoardQueryParams } from "~/utils/boardCache";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { updateCardFromInput } from "~/utils/cardMutations";
import { moveCardToTop, setId, updateCardOnBoard } from "./boardUpdates";

interface CardInput {
  cardPublicId: string;
}

export function useCardQuickActions(queryParams: BoardQueryParams) {
  const boardCache = useBoardCache();
  const cardCache = useCardCache();
  const { showPopup } = usePopup();
  const inFlight = useRef(0);

  const options = <T extends CardInput>(
    update: (board: BoardDetail, input: T) => BoardDetail,
  ) => ({
    onMutate: async (input: T) => {
      inFlight.current++;
      await boardCache.cancel(queryParams.boardPublicId);
      const previous = boardCache.getData(queryParams);
      boardCache.setData(queryParams, (board) => board && update(board, input));
      return { previous };
    },
    onError: (
      _error: Error,
      _input: T,
      context?: { previous?: BoardDetail },
    ) => {
      boardCache.setData(queryParams, context?.previous);
      showPopup({
        header: t`Unable to update card`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    },
    onSettled: async (
      _data: unknown,
      _error: Error | null,
      { cardPublicId }: T,
    ) => {
      // A refetch while another change is in flight would undo it on screen.
      const isLast = --inFlight.current === 0;
      await Promise.all([
        invalidateCard(cardCache, cardPublicId),
        isLast && boardCache.invalidate(queryParams.boardPublicId),
      ]);
    },
  });

  const setLabel = useMutation({
    mutationFn: ({
      cardPublicId,
      labelPublicId,
      on,
    }: CardInput & { labelPublicId: string; on: boolean }) =>
      (on ? addCardLabel : removeCardLabel)(cardPublicId, labelPublicId),
    ...options<CardInput & { labelPublicId: string; on: boolean }>(
      (board, { cardPublicId, labelPublicId, on }) =>
        updateCardOnBoard(board, cardPublicId, (card) => ({
          ...card,
          labelPublicIds: setId(card.labelPublicIds, labelPublicId, on),
        })),
    ),
  });

  const setMember = useMutation({
    mutationFn: ({
      cardPublicId,
      memberPublicId,
      on,
    }: CardInput & { memberPublicId: string; on: boolean }) =>
      (on ? addCardMember : removeCardMember)(cardPublicId, memberPublicId),
    ...options<CardInput & { memberPublicId: string; on: boolean }>(
      (board, { cardPublicId, memberPublicId, on }) =>
        updateCardOnBoard(board, cardPublicId, (card) => ({
          ...card,
          memberPublicIds: setId(card.memberPublicIds, memberPublicId, on),
        })),
    ),
  });

  const setDueDate = useMutation({
    mutationFn: (input: CardInput & { dueDate: Date | null }) =>
      updateCardFromInput(input),
    ...options<CardInput & { dueDate: Date | null }>(
      (board, { cardPublicId, dueDate }) =>
        updateCardOnBoard(board, cardPublicId, (card) => ({
          ...card,
          dueDate: dueDate?.toISOString() ?? null,
        })),
    ),
  });

  const setPriority = useMutation({
    mutationFn: (input: CardInput & { priority: CardPriority | null }) =>
      updateCardFromInput(input),
    ...options<CardInput & { priority: CardPriority | null }>(
      (board, { cardPublicId, priority }) =>
        updateCardOnBoard(board, cardPublicId, (card) => ({
          ...card,
          priority,
        })),
    ),
  });

  const moveToList = useMutation({
    mutationFn: ({
      cardPublicId,
      listPublicId,
    }: CardInput & { listPublicId: string }) =>
      updateCardFromInput({ cardPublicId, listPublicId, index: 0 }),
    ...options<CardInput & { listPublicId: string }>(
      (board, { cardPublicId, listPublicId }) =>
        moveCardToTop(board, cardPublicId, listPublicId),
    ),
  });

  const duplicate = useMutation({
    mutationFn: ({
      cardPublicId,
      listPublicId,
      afterCardPublicId,
    }: CardInput & { listPublicId: string; afterCardPublicId: string }) =>
      duplicateCard(cardPublicId, {
        listPublicId,
        afterCardPublicId,
        copyLabels: true,
        copyMembers: true,
        copyChecklists: true,
      }),
    ...options<CardInput & { listPublicId: string; afterCardPublicId: string }>(
      (board) => board,
    ),
    onSuccess: () =>
      showPopup({
        header: t`Card duplicated`,
        message: t`Card duplicated successfully.`,
        icon: "success",
      }),
  });

  return {
    setLabel,
    setMember,
    setDueDate,
    setPriority,
    moveToList,
    duplicate,
  };
}
