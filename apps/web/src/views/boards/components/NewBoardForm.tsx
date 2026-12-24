import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { t } from "@lingui/core/macro";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { HiXMark } from "react-icons/hi2";
import { z } from "zod";

import { useCreateBoard, useGetBoards } from "@kan/api-client/hooks";

import type { Template } from "./TemplateBoards";
import Button from "~/components/Button";
import Input from "~/components/Input";
import Toggle from "~/components/Toggle";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useWorkspace } from "~/providers/workspace";
import { useBoardCache } from "~/utils/boardCache";
import TemplateBoards, { getTemplates } from "./TemplateBoards";

const schema = z.object({
  name: z
    .string()
    .min(1, { message: t`Board name is required` })
    .max(100, { message: t`Board name cannot exceed 100 characters` }),
  workspacePublicId: z.string(),
  template: z.custom<Template | null>(),
});

interface NewBoardInputWithTemplate {
  name: string;
  workspacePublicId: string;
  template: Template | null;
}

export function NewBoardForm({ isTemplate }: { isTemplate?: boolean }) {
  const boardCache = useBoardCache();
  const { closeModal } = useModal();
  const router = useRouter();
  const { showPopup } = usePopup();
  const { workspace } = useWorkspace();
  const [showTemplates, setShowTemplates] = useState(!isTemplate);
  const { data: templates } = useGetBoards(
    workspace.publicId,
    { type: "template" },
    {
      query: {
        enabled: !!workspace.publicId,
        select: (res) => res.data.results,
      },
    },
  );

  const formattedTemplates = templates?.map((template) => ({
    id: template.publicId,
    sourceBoardPublicId: template.publicId,
    name: template.name,
    lists: template.lists.map((list) => list.name),
    labels: template.labels.map((label) => label.name),
  }));

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<NewBoardInputWithTemplate>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      workspacePublicId: workspace.publicId || "",
      template: isTemplate ? null : (getTemplates()[0] ?? null),
    },
  });

  const currentTemplate = watch("template");

  const refetchBoards = () => boardCache.refetchLists();

  const createBoard = useCreateBoard({
    mutation: {
      onSuccess: async ({ data: board }) => {
        router.push(
          `${isTemplate ? "/templates" : "/boards"}/${board.publicId}`,
        );
        closeModal();

        await refetchBoards();
      },
      onError: () => {
        showPopup({
          header: t`Error`,
          message: t`Failed to create board`,
          icon: "error",
        });
      },
    },
  });

  const onSubmit = (data: NewBoardInputWithTemplate) => {
    // The picked template stays in the form while the switch is off, so it
    // can come back when switched on again; only use it while switched on.
    const template = showTemplates ? data.template : null;
    createBoard.mutate({
      workspacePublicId: data.workspacePublicId,
      data: {
        name: data.name,
        sourceBoardPublicId: template?.sourceBoardPublicId ?? undefined,
        lists: template?.lists ?? [],
        labels: template?.labels ?? [],
        type: isTemplate ? "template" : "regular",
      },
    });
  };

  useEffect(() => {
    const titleElement: HTMLElement | null =
      document.querySelector<HTMLElement>("#name");
    if (titleElement) titleElement.focus();
  }, []);

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <div className="px-5 pt-5">
        <div className="flex w-full items-center justify-between pb-4 dark:text-dark-1000">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-dark-1000">{t`New ${isTemplate ? "template" : "board"}`}</h2>
          <button
            type="button"
            className="hover:bg-li ght-300 rounded-sm p-1 focus:outline-hidden dark:hover:bg-dark-300"
            onClick={(e) => {
              e.preventDefault();
              closeModal();
            }}
          >
            <HiXMark size={16} className="dark:text-dark-9000 text-light-900" />
          </button>
        </div>
        <Input
          id="name"
          placeholder={t`Name`}
          {...register("name", { required: true })}
          errorMessage={errors.name?.message}
          onKeyDown={async (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              await handleSubmit(onSubmit)();
            }
          }}
        />
      </div>
      <TemplateBoards
        currentBoard={currentTemplate}
        setCurrentBoard={(t) => setValue("template", t)}
        showTemplates={showTemplates}
        customTemplates={formattedTemplates ?? []}
      />
      <div className="mt-5 flex items-center justify-end space-x-4 border-t border-light-400 px-5 py-4 dark:border-dark-400">
        {!isTemplate && (
          <Toggle
            label={t`Use template`}
            isChecked={showTemplates}
            onChange={() => {
              setShowTemplates(!showTemplates);
              if (!showTemplates && !currentTemplate) {
                setValue(
                  "template",
                  formattedTemplates?.[0] ?? getTemplates()[0] ?? null,
                );
              }
            }}
          />
        )}
        <div>
          <Button size="sm" type="submit" isLoading={createBoard.isPending}>
            {t`Create ${isTemplate ? "template" : "board"}`}
          </Button>
        </div>
      </div>
    </form>
  );
}
