import { t } from "@lingui/core/macro";
import { HiOutlineUsers } from "react-icons/hi2";

import Button from "~/components/Button";
import { Tooltip } from "~/components/Tooltip";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";

/**
 * Surfaces board access management next to the visibility control, rather than
 * hiding it behind the overflow menu.
 */
const BoardMembersButton = ({ isLoading }: { isLoading: boolean }) => {
  const { openModal } = useModal();
  const { canEditBoard } = usePermissions();

  return (
    <Tooltip content={!canEditBoard ? t`You don't have permission` : undefined}>
      <Button
        variant="secondary"
        iconLeft={<HiOutlineUsers />}
        disabled={isLoading || !canEditBoard}
        onClick={() => openModal("BOARD_ACCESS")}
      >
        {t`Board Members`}
      </Button>
    </Tooltip>
  );
};

export default BoardMembersButton;
