import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";
import { HiMiniPlus } from "react-icons/hi2";

import type { CardPriority } from "@kan/shared/constants";
import { CARD_PRIORITIES } from "@kan/shared/constants";

import CheckboxDropdown from "~/components/CheckboxDropdown";
import PriorityIcon, { getPriorityLabel } from "~/components/PriorityIcon";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { updateCardFromInput } from "~/utils/cardMutations";

const NONE = "none";

interface PrioritySelectorProps {
  cardPublicId: string;
  priority: CardPriority | null | undefined;
  isLoading?: boolean;
  disabled?: boolean;
}

export function PrioritySelector({
  cardPublicId,
  priority,
  isLoading = false,
  disabled = false,
}: PrioritySelectorProps) {
  const { showPopup } = usePopup();
  const cardCache = useCardCache();
  const boardCache = useBoardCache();

  const updatePriority = useMutation({
    mutationFn: updateCardFromInput,
    onMutate: async (update) => {
      await cardCache.byId.cancel();

      const previousCard = cardCache.byId.getData({ cardPublicId });

      cardCache.byId.setData({ cardPublicId }, (oldCard) => {
        if (!oldCard) return oldCard;

        return {
          ...oldCard,
          priority:
            update.priority !== undefined ? update.priority : oldCard.priority,
        };
      });

      return { previousCard };
    },
    onError: (_error, _update, context) => {
      cardCache.byId.setData({ cardPublicId }, context?.previousCard);
      showPopup({
        header: t`Unable to update priority`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    },
    onSettled: async () => {
      // The board is refetched with its filters, so a card that no longer
      // matches the priority filter leaves it.
      await invalidateCard(cardCache, cardPublicId);
      await boardCache.invalidate();
    },
  });

  const items = [
    ...CARD_PRIORITIES.map((value) => ({
      key: value,
      value: getPriorityLabel(value),
      selected: priority === value,
      leftIcon: <PriorityIcon priority={value} />,
    })),
    { key: NONE, value: t`No priority`, selected: !priority },
  ];

  // The trigger's label covers its text, so it carries the chosen value too.
  const priorityLabel = priority ? getPriorityLabel(priority) : null;
  const priorityAriaLabel = priorityLabel
    ? t`Priority: ${priorityLabel}`
    : t`Priority`;

  return (
    <CheckboxDropdown
      items={items}
      handleSelect={(_, item) => {
        const next = item.key === NONE ? null : (item.key as CardPriority);
        if (next === (priority ?? null)) return;
        updatePriority.mutate({ cardPublicId, priority: next });
      }}
      disabled={disabled || isLoading}
      asChild
      ariaLabel={priorityAriaLabel}
    >
      <div
        data-priority-trigger
        className={`flex h-full w-full items-center rounded-[5px] border border-light-50 py-1 pl-2 text-left text-xs text-neutral-900 dark:border-dark-50 dark:text-dark-1000 ${disabled ? "cursor-not-allowed opacity-60" : "hover:border-light-300 hover:bg-light-200 dark:hover:border-dark-200 dark:hover:bg-dark-100"}`}
      >
        {isLoading ? (
          <div className="h-3 w-20 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
        ) : priority ? (
          <span className="flex items-center gap-2">
            <PriorityIcon priority={priority} />
            {getPriorityLabel(priority)}
          </span>
        ) : (
          <>
            <HiMiniPlus size={22} className="pr-2" />
            {t`Set priority`}
          </>
        )}
      </div>
    </CheckboxDropdown>
  );
}
