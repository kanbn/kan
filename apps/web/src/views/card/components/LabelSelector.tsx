import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";
import { HiMiniPlus } from "react-icons/hi2";

import { addCardLabel, removeCardLabel } from "@kan/api-client/hooks";

import Badge from "~/components/Badge";
import CheckboxDropdown from "~/components/CheckboxDropdown";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";

interface LabelSelectorProps {
  cardPublicId: string;
  labels: {
    key: string;
    value: string;
    selected: boolean;
    leftIcon: React.ReactNode;
  }[];
  isLoading: boolean;
  disabled?: boolean;
}

export default function LabelSelector({
  cardPublicId,
  labels,
  isLoading,
  disabled = false,
}: LabelSelectorProps) {
  const cardCache = useCardCache();
  const boardCache = useBoardCache();
  const { openModal } = useModal();
  const { showPopup } = usePopup();

  const setLabel = useMutation({
    mutationFn: (update: { labelPublicId: string; on: boolean }) =>
      (update.on ? addCardLabel : removeCardLabel)(
        cardPublicId,
        update.labelPublicId,
      ),
    onMutate: async (update) => {
      await cardCache.byId.cancel();

      const previousCard = cardCache.byId.getData({ cardPublicId });

      cardCache.byId.setData({ cardPublicId }, (oldCard) => {
        if (!oldCard) return oldCard;

        const labelToAdd = oldCard.labels.find(
          (label) => label.publicId === update.labelPublicId,
        );

        const updatedLabels = !update.on
          ? oldCard.labels.filter(
              (label) => label.publicId !== update.labelPublicId,
            )
          : [
              ...oldCard.labels,
              {
                publicId: update.labelPublicId,
                name: labelToAdd?.name ?? "",
                colourCode: labelToAdd?.colourCode ?? "",
              },
            ];

        return {
          ...oldCard,
          labels: updatedLabels,
        };
      });

      return { previousCard };
    },
    onError: (_error, _newList, context) => {
      cardCache.byId.setData({ cardPublicId }, context?.previousCard);
      showPopup({
        header: t`Unable to update labels`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    },
    onSettled: async () => {
      await invalidateCard(cardCache, cardPublicId);
      await boardCache.invalidate();
    },
  });

  const selectedLabels = labels.filter((label) => label.selected);

  return (
    <>
      {isLoading ? (
        <div className="flex w-full items-center pl-2.5">
          <div className="h-3 w-24 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
        </div>
      ) : (
        <CheckboxDropdown
          items={labels}
          handleSelect={(_, label) => {
            setLabel.mutate({
              labelPublicId: label.key,
              on: !labels.find(({ key }) => key === label.key)?.selected,
            });
          }}
          handleEdit={
            disabled
              ? undefined
              : (labelPublicId) => openModal("EDIT_LABEL", labelPublicId)
          }
          handleCreate={disabled ? undefined : () => openModal("NEW_LABEL")}
          createNewItemLabel={t`Create new label`}
          ariaLabel={t`Labels`}
          disabled={disabled}
          asChild
        >
          {selectedLabels.length ? (
            <div className="flex flex-wrap gap-x-0.5">
              {selectedLabels.map((label) => (
                <Badge
                  key={label.key}
                  value={label.value}
                  iconLeft={label.leftIcon}
                />
              ))}
              <Badge value={t`Add label`} iconLeft={<HiMiniPlus size={14} />} />
            </div>
          ) : (
            <div
              className={`flex h-full w-full items-center rounded-[5px] border border-light-50 pl-2 text-left text-sm text-neutral-900 dark:border-dark-50 dark:text-dark-1000 ${disabled ? "cursor-not-allowed opacity-60" : "hover:border-light-300 hover:bg-light-200 dark:hover:border-dark-200 dark:hover:bg-dark-100"}`}
            >
              <HiMiniPlus size={22} className="pr-2" />
              {t`Add label`}
            </div>
          )}
        </CheckboxDropdown>
      )}
    </>
  );
}
