import { t } from "@lingui/core/macro";
import { useEffect, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";

import { useUpdateChecklist } from "@kan/api-client/hooks";

import { usePopup } from "~/providers/popup";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { isCompositionKey } from "~/utils/keyboard";

export default function ChecklistNameInput({
  checklistPublicId,
  initialName,
  cardPublicId,
  viewOnly = false,
}: {
  checklistPublicId: string;
  initialName: string;
  cardPublicId: string;
  viewOnly?: boolean;
}) {
  const cardCache = useCardCache();
  const { showPopup } = usePopup();
  const [name, setName] = useState(initialName);
  const cancelOnBlur = useRef(false);

  useEffect(() => {
    setName(initialName);
  }, [initialName, checklistPublicId]);

  const update = useUpdateChecklist({
    mutation: {
      onMutate: async (vars) => {
        await cardCache.byId.cancel({ cardPublicId });
        const previous = cardCache.byId.getData({ cardPublicId });
        cardCache.byId.setData({ cardPublicId }, (old) => {
          if (!old) return old;
          const updated = old.checklists.map((cl) =>
            cl.publicId === checklistPublicId
              ? { ...cl, name: vars.data.name }
              : cl,
          );
          return { ...old, checklists: updated };
        });
        return { previous };
      },
      onError: (_err, _vars, ctx) => {
        if (ctx?.previous)
          cardCache.byId.setData({ cardPublicId }, ctx.previous);
        showPopup({
          header: t`Unable to update checklist`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
      onSettled: async () => {
        await invalidateCard(cardCache, cardPublicId);
      },
    },
  });

  const handleBlur = () => {
    if (cancelOnBlur.current) {
      cancelOnBlur.current = false;
      setName(initialName);
      return;
    }
    if (viewOnly) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed === initialName) return;
    update.mutate({ checklistPublicId, data: { name: trimmed } });
  };

  return (
    <input
      type="text"
      value={name}
      readOnly={viewOnly}
      onChange={(e) => setName(e.target.value)}
      onBlur={handleBlur}
      onKeyDown={(e) => {
        if (viewOnly || isCompositionKey(e.nativeEvent)) return;
        if (e.key !== "Enter" && e.key !== "Escape") return;
        e.preventDefault();
        cancelOnBlur.current = e.key === "Escape";
        e.currentTarget.blur();
      }}
      title={name}
      className={twMerge(
        "text-md block w-full truncate border-0 bg-transparent p-0 py-0 font-medium text-light-1000 outline-hidden focus:ring-0 dark:text-dark-1000",
        viewOnly && "cursor-default",
      )}
    />
  );
}
