import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import {
  HiArrowRightOnRectangle,
  HiEllipsisHorizontal,
  HiLink,
  HiOutlineDocumentDuplicate,
  HiOutlineInboxStack,
  HiOutlineLink,
  HiOutlinePhoto,
  HiOutlineStar,
  HiOutlineTag,
  HiOutlineTrash,
  HiOutlineUserGroup,
  HiStar,
} from "react-icons/hi2";
import { IoArchiveOutline } from "react-icons/io5";

import { useUpdateBoard } from "@kan/api-client/hooks";

import Dropdown from "~/components/Dropdown";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";

export default function BoardDropdown({
  isTemplate,
  isLoading,
  isArchived,
  boardPublicId,
  isFavorite,
  boardName,
  workspaceSlug,
  boardSlug,
  visibility,
}: {
  isTemplate: boolean;
  isLoading: boolean;
  boardPublicId: string;
  isArchived?: boolean;
  isFavorite?: boolean;
  boardName?: string;
  workspaceSlug?: string;
  boardSlug?: string;
  visibility?: string;
}) {
  const router = useRouter();
  const { openModal } = useModal();
  const { showPopup } = usePopup();
  const { canEditBoard, canDeleteBoard, canCreateBoard, canArchiveBoard } =
    usePermissions();
  const boardCache = useBoardCache();

  const updateBoard = useUpdateBoard({
    mutation: {
      onSuccess: (_data, { data: variables }) => {
        void boardCache.invalidateLists();
        void boardCache.invalidate();
        if (variables.isArchived !== undefined) {
          showPopup({
            header: variables.isArchived
              ? t`Board archived`
              : t`Board unarchived`,
            message: variables.isArchived
              ? t`The board has been archived.`
              : t`The board has been unarchived.`,
            icon: "success",
          });
          void router.push(`/boards`);
        } else if (variables.favorite !== undefined) {
          showPopup({
            header: variables.favorite
              ? t`Added to favorites`
              : t`Removed from favorites`,
            message: variables.favorite
              ? t`${boardName ?? "Board"} has been added to your favorites.`
              : t`${boardName ?? "Board"} has been removed from your favorites.`,
            icon: "success",
          });
        }
      },
      onError: () => {
        showPopup({
          header: t`Unable to update board`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
    },
  });

  const handleToggleFavorite = () => {
    updateBoard.mutate({ boardPublicId, data: { favorite: !isFavorite } });
  };

  const handleArchiveOrUnarchive = () => {
    updateBoard.mutate({ boardPublicId, data: { isArchived: !isArchived } });
  };

  const isArchiveActionPending = updateBoard.isPending;

  const copyLink = async (path: string, message: string) => {
    const url = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(url);
      showPopup({ header: t`Link copied`, icon: "success", message });
    } catch (error) {
      console.error(error);
      showPopup({
        header: t`Unable to copy link`,
        message: t`Please try again.`,
        icon: "error",
      });
    }
  };

  const handleCopyBoardLink = () =>
    copyLink(
      isTemplate ? `/templates/${boardPublicId}` : `/boards/${boardPublicId}`,
      isTemplate
        ? t`Template URL copied to clipboard`
        : t`Board URL copied to clipboard`,
    );

  const handleCopyPublicLink = () =>
    copyLink(
      `/${workspaceSlug}/${boardSlug}`,
      t`Public board URL copied to clipboard`,
    );

  const items = [
    {
      label: t`Copy board link`,
      action: handleCopyBoardLink,
      icon: <HiOutlineLink className="h-[16px] w-[16px] text-dark-900" />,
    },
    ...(!isTemplate && visibility === "public" && workspaceSlug && boardSlug
      ? [
          {
            label: t`Copy public link`,
            action: handleCopyPublicLink,
            icon: <HiOutlineLink className="h-[16px] w-[16px] text-dark-900" />,
          },
        ]
      : []),
    ...(!isTemplate
      ? [
          {
            label: t`Board members`,
            action: () => router.push(`/boards/${boardPublicId}/members`),
            icon: (
              <HiOutlineUserGroup className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(!isTemplate
      ? [
          {
            label: t`Archived cards`,
            action: () => router.push(`/boards/${boardPublicId}/archived`),
            icon: (
              <HiOutlineInboxStack className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(!isTemplate && canCreateBoard
      ? [
          {
            label: t`Make template`,
            action: () => openModal("CREATE_TEMPLATE"),
            icon: (
              <HiOutlineDocumentDuplicate className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(!isTemplate && canEditBoard
      ? [
          {
            label: t`Change background`,
            action: () => openModal("CHANGE_BOARD_BACKGROUND"),
            icon: (
              <HiOutlinePhoto className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(!isTemplate && canEditBoard
      ? [
          {
            label: t`Labels`,
            action: () => openModal("BOARD_LABELS"),
            icon: <HiOutlineTag className="h-[16px] w-[16px] text-dark-900" />,
          },
          {
            label: t`Edit board URL`,
            action: () => openModal("UPDATE_BOARD_SLUG"),
            icon: <HiLink className="h-[16px] w-[16px] text-dark-900" />,
          },
        ]
      : []),
    ...(!isTemplate && canArchiveBoard
      ? [
          {
            label: isArchived ? t`Unarchive board` : t`Archive board`,
            action: handleArchiveOrUnarchive,
            icon: (
              <IoArchiveOutline className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(!isTemplate && canEditBoard
      ? [
          {
            label: t`Move to workspace`,
            action: () => openModal("MOVE_BOARD"),
            icon: (
              <HiArrowRightOnRectangle className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    {
      label: isFavorite ? t`Remove from favorites` : t`Add to favorites`,
      action: handleToggleFavorite,
      icon: isFavorite ? (
        <HiStar className="h-[16px] w-[16px] text-dark-900" />
      ) : (
        <HiOutlineStar className="h-[16px] w-[16px] text-dark-900" />
      ),
    },
    ...(canDeleteBoard
      ? [
          {
            label: isTemplate ? t`Delete template` : t`Delete board`,
            action: () => openModal("DELETE_BOARD"),
            icon: (
              <HiOutlineTrash className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
  ];

  if (items.length === 0) {
    return null;
  }

  return (
    <Dropdown
      disabled={isLoading || isArchiveActionPending}
      items={items}
      ariaLabel={t`Board options`}
      menuGap="md"
    >
      <HiEllipsisHorizontal className="h-5 w-5 text-dark-900" />
    </Dropdown>
  );
}
