import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";
import { HiMiniPlus } from "react-icons/hi2";

import { addCardMember, removeCardMember } from "@kan/api-client/hooks";

import type { getCardMemberOptions } from "./memberOptions";
import Avatar from "~/components/Avatar";
import CheckboxDropdown from "~/components/CheckboxDropdown";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";

interface MemberSelectorProps {
  cardPublicId: string;
  members: ReturnType<typeof getCardMemberOptions>;
  isLoading: boolean;
  disabled?: boolean;
}

export default function MemberSelector({
  cardPublicId,
  members,
  isLoading,
  disabled = false,
}: MemberSelectorProps) {
  const router = useRouter();
  const cardCache = useCardCache();
  const boardCache = useBoardCache();
  const { openModal } = useModal();
  const { showPopup } = usePopup();

  const setMember = useMutation({
    mutationFn: (update: { workspaceMemberPublicId: string; on: boolean }) =>
      (update.on ? addCardMember : removeCardMember)(
        cardPublicId,
        update.workspaceMemberPublicId,
      ),
    onMutate: async (update) => {
      await cardCache.byId.cancel();

      const previousCard = cardCache.byId.getData({ cardPublicId });

      cardCache.byId.setData({ cardPublicId }, (oldCard) => {
        if (!oldCard) return oldCard;

        const memberToAdd = members.find(
          (member) => member.key === update.workspaceMemberPublicId,
        );

        const updatedMembers = !update.on
          ? oldCard.members.filter(
              (member) => member.publicId !== update.workspaceMemberPublicId,
            )
          : [
              ...oldCard.members,
              {
                publicId: update.workspaceMemberPublicId,
                email: memberToAdd?.email ?? "",
                status: memberToAdd?.status ?? "active",
                user: {
                  id: memberToAdd?.userId ?? null,
                  name: memberToAdd?.name ?? null,
                },
              },
            ];

        return {
          ...oldCard,
          members: updatedMembers,
        };
      });

      return { previousCard };
    },
    onError: (_error, _newList, context) => {
      cardCache.byId.setData({ cardPublicId }, context?.previousCard);
      showPopup({
        header: t`Unable to update members`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    },
    onSettled: async () => {
      await invalidateCard(cardCache, cardPublicId);
      await boardCache.invalidate();
    },
  });

  const selectedMembers = members.filter((member) => member.selected);

  const handleInviteMember = async () => {
    await router.push(`/members`);
    openModal("INVITE_MEMBER");
  };

  return (
    <>
      {isLoading ? (
        <div className="flex w-full items-center pl-2.5">
          <div className="h-3 w-20 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
        </div>
      ) : (
        <CheckboxDropdown
          items={members}
          handleSelect={(_, member) => {
            setMember.mutate({
              workspaceMemberPublicId: member.key,
              on: !members.find(({ key }) => key === member.key)?.selected,
            });
          }}
          handleCreate={disabled ? undefined : handleInviteMember}
          createNewItemLabel={t`Invite member`}
          ariaLabel={t`Members`}
          disabled={disabled}
          asChild
        >
          <div
            className={`flex h-full w-full items-center rounded-[5px] border border-light-50 py-1 pl-2 text-left text-xs text-neutral-900 dark:border-dark-50 dark:text-dark-1000 ${disabled ? "cursor-not-allowed opacity-60" : "hover:border-light-300 hover:bg-light-200 dark:hover:border-dark-200 dark:hover:bg-dark-100"}`}
          >
            {selectedMembers.length ? (
              <div className="isolate flex justify-end -space-x-1 overflow-hidden">
                {selectedMembers.map(({ key, value, imageUrl, status }) => (
                  <Avatar
                    key={key}
                    size="sm"
                    name={value}
                    imageUrl={imageUrl}
                    email={value}
                    paused={status === "paused"}
                  />
                ))}
              </div>
            ) : (
              <>
                <HiMiniPlus size={22} className="pr-2" />
                {t`Add member`}
              </>
            )}
          </div>
        </CheckboxDropdown>
      )}
    </>
  );
}
