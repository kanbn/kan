import Link from "next/link";
import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { HiXMark } from "react-icons/hi2";
import { IoChevronForwardSharp } from "react-icons/io5";

import { useAddCardLabel, useGetCard } from "@kan/api-client/hooks";
import { authClient } from "@kan/auth/client";

import Button from "~/components/Button";
import Editor from "~/components/Editor";
import FeedbackModal from "~/components/FeedbackModal";
import { LabelForm } from "~/components/LabelForm";
import LabelIcon from "~/components/LabelIcon";
import Modal from "~/components/modal";
import { NewWorkspaceForm } from "~/components/NewWorkspaceForm";
import { PageHead } from "~/components/PageHead";
import { EditYouTubeModal } from "~/components/YouTubeEmbed/EditYouTubeModal";
import {
  setActivitySortOrder,
  useActivitySortOrder,
} from "~/hooks/useActivitySortOrder";
import { useBoardEvents } from "~/hooks/useBoardEvents";
import { useCardArchive } from "~/hooks/useCardArchive";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useWorkspace } from "~/providers/workspace";
import { getApiErrorStatus } from "~/utils/apiError";
import { getBoardReturnUrl } from "~/utils/board-return-url";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { updateCardFromInput } from "~/utils/cardMutations";
import { CustomFieldManager } from "~/views/board/components/custom-fields/custom-field-manager";
import { DeleteLabelConfirmation } from "../../components/DeleteLabelConfirmation";
import ActivityList from "./components/ActivityList";
import { ActivitySortOrderToggle } from "./components/ActivitySortOrderToggle";
import { AttachmentThumbnails } from "./components/AttachmentThumbnails";
import { AttachmentUpload } from "./components/AttachmentUpload";
import Checklists from "./components/Checklists";
import { CustomFields } from "./components/custom-fields/custom-fields";
import { DeleteCardConfirmation } from "./components/DeleteCardConfirmation";
import { DeleteChecklistConfirmation } from "./components/DeleteChecklistConfirmation";
import { DeleteCommentConfirmation } from "./components/DeleteCommentConfirmation";
import Dropdown from "./components/Dropdown";
import { DueDateSelector } from "./components/DueDateSelector";
import LabelSelector from "./components/LabelSelector";
import ListSelector from "./components/ListSelector";
import {
  getCardMemberOptions,
  getMentionableMembers,
  useBoardAssignableMembers,
} from "./components/memberOptions";
import MemberSelector from "./components/MemberSelector";
import { NewChecklistForm } from "./components/NewChecklistForm";
import NewCommentForm from "./components/NewCommentForm";

interface FormValues {
  cardId: string;
  title: string;
  description: string;
}

export function CardRightPanel({ isTemplate }: { isTemplate?: boolean }) {
  const router = useRouter();
  const { canEditBoard, canEditCard } = usePermissions();
  const { openModal } = useModal();
  const { data: session } = authClient.useSession();
  const cardId = Array.isArray(router.query.cardId)
    ? router.query.cardId[0]
    : router.query.cardId;

  const { data: card } = useGetCard(cardId ?? "", {
    query: {
      enabled: !!cardId && cardId.length >= 12,
      select: (res) => res.data,
    },
  });

  const isCreator = card?.createdBy && session?.user.id === card.createdBy;
  const canEdit = canEditCard || isCreator;

  const board = card?.list.board;
  const labels = board?.labels;
  const workspaceMembers = useBoardAssignableMembers(board);
  const selectedLabels = card?.labels;
  const selectedMembers = card?.members;

  const formattedLabels =
    labels?.map((label) => {
      const isSelected = selectedLabels?.some(
        (selectedLabel) => selectedLabel.publicId === label.publicId,
      );

      return {
        key: label.publicId,
        value: label.name,
        selected: isSelected ?? false,
        leftIcon: <LabelIcon colourCode={label.colourCode} />,
      };
    }) ?? [];

  const formattedLists =
    board?.lists.map((list) => ({
      key: list.publicId,
      value: list.name,
      selected: list.publicId === card?.list.publicId,
    })) ?? [];

  const formattedMembers = getCardMemberOptions(
    workspaceMembers ?? [],
    selectedMembers?.map((member) => member.publicId) ?? [],
  );

  return (
    <div className="h-full w-[360px] border-l border-light-300 bg-light-50 p-8 text-light-900 dark:border-dark-300 dark:bg-dark-50 dark:text-dark-900">
      <div className="mb-4 flex w-full flex-row pt-[18px]">
        <p className="my-2 mb-2 w-[100px] text-sm font-medium">{t`List`}</p>
        <ListSelector
          cardPublicId={cardId ?? ""}
          lists={formattedLists}
          isLoading={!card}
          disabled={!canEdit || !!card?.archivedAt}
        />
      </div>
      <div className="mb-4 flex w-full flex-row">
        <p className="my-2 mb-2 w-[100px] text-sm font-medium">{t`Labels`}</p>
        <LabelSelector
          cardPublicId={cardId ?? ""}
          labels={formattedLabels}
          isLoading={!card}
          disabled={!canEdit}
        />
      </div>
      {!isTemplate && (
        <div className="mb-4 flex w-full flex-row">
          <p className="my-2 mb-2 w-[100px] text-sm font-medium">{t`Members`}</p>
          <MemberSelector
            cardPublicId={cardId ?? ""}
            members={formattedMembers}
            isLoading={!card}
            disabled={!canEdit}
          />
        </div>
      )}
      <div className="mb-4 flex w-full flex-row">
        <p className="my-2 mb-2 w-[100px] text-sm font-medium">{t`Due date`}</p>
        <DueDateSelector
          cardPublicId={cardId ?? ""}
          dueDate={card?.dueDate}
          isLoading={!card}
          disabled={!canEdit}
        />
      </div>
      <CustomFields
        cardPublicId={cardId ?? ""}
        definitions={card?.list.board.customFields ?? []}
        values={card?.customFieldValues ?? []}
        disabled={!canEdit}
        placement="sidebar"
        onManageDefinitions={
          canEditBoard && !isTemplate
            ? () => openModal("CUSTOM_FIELDS")
            : undefined
        }
      />
    </div>
  );
}

export default function CardPage({ isTemplate }: { isTemplate?: boolean }) {
  const router = useRouter();
  const activitySortOrder = useActivitySortOrder();
  const cardCache = useCardCache();
  const { unarchive } = useCardArchive();
  const {
    modalContentType,
    entityId,
    getModalState,
    clearModalState,
    isOpen,
    modalStates,
    openModal,
  } = useModal();
  const { showPopup } = usePopup();
  const { workspace, selectWorkspaceById } = useWorkspace();
  const { canEditBoard, canEditCard } = usePermissions();
  const { data: session } = authClient.useSession();
  const [activeChecklistForm, setActiveChecklistForm] = useState<string | null>(
    null,
  );
  const [recentCommentPublicIds, setRecentCommentPublicIds] = useState<
    string[]
  >([]);

  const cardId = Array.isArray(router.query.cardId)
    ? router.query.cardId[0]
    : router.query.cardId;

  useEffect(() => {
    setRecentCommentPublicIds([]);
  }, [cardId]);

  const {
    data: card,
    isLoading,
    error,
  } = useGetCard(cardId ?? "", {
    query: {
      enabled: !!cardId && cardId.length >= 12,
      select: (res) => res.data,
    },
  });

  useEffect(() => {
    if (router.isReady && cardId && !isLoading) {
      if (getApiErrorStatus(error) === 404 || !card) {
        void router.replace("/404");
      }
    }
  }, [router, cardId, isLoading, error, card]);

  const cardWorkspacePublicId = card?.list.board.workspace.publicId;
  useEffect(() => {
    if (cardWorkspacePublicId) selectWorkspaceById(cardWorkspacePublicId);
  }, [cardWorkspacePublicId, selectWorkspaceById]);

  const isCreator = card?.createdBy && session?.user.id === card.createdBy;
  const canEdit = canEditCard || isCreator;

  const refetchCard = async () => {
    if (cardId) await cardCache.byId.refetch({ cardPublicId: cardId });
  };

  const board = card?.list.board;
  const workspaceMembers = useBoardAssignableMembers(board);
  const boardId = board?.publicId;
  useBoardEvents(boardId);
  const boardReturnUrl = getBoardReturnUrl(
    router.query.returnUrl,
    `/${isTemplate ? "templates" : "boards"}/${boardId}`,
  );

  const editorWorkspaceMembers = getMentionableMembers(workspaceMembers ?? []);

  const updateCard = useMutation({
    mutationFn: updateCardFromInput,
    onError: () => {
      showPopup({
        header: t`Unable to update card`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    },
    onSettled: async () => {
      if (cardId) await invalidateCard(cardCache, cardId);
    },
  });

  const addLabel = useAddCardLabel({
    mutation: {
      onError: () => {
        showPopup({
          header: t`Unable to add label`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
      onSettled: async () => {
        if (cardId) {
          await cardCache.byId.invalidate({ cardPublicId: cardId });
        }
      },
    },
  });

  const { register, handleSubmit, setValue, reset, getValues, resetField } =
    useForm<FormValues>({
      values: {
        cardId: cardId ?? "",
        title: card?.title ?? "",
        description: card?.description ?? "",
      },
      // keepDirtyValues: a card.byId refetch shouldn't overwrite a field still being edited.
      resetOptions: { keepDirtyValues: true },
    });

  // The editor isn't an input, so it isn't registered otherwise.
  useEffect(() => {
    register("description");
  }, [register]);

  // Force a clean reset on card switch, since keepDirtyValues would otherwise carry a dirty field over.
  useEffect(() => {
    reset({
      cardId: cardId ?? "",
      title: card?.title ?? "",
      description: card?.description ?? "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId]);

  const onSubmit = (values: FormValues) => {
    const { title, description } = values;
    updateCard.mutate(
      { cardPublicId: values.cardId, title, description },
      {
        // Otherwise they'd still count as unsaved, and overwrite later changes
        // made by someone else.
        onSuccess: () => {
          if (getValues("title") === title)
            resetField("title", { defaultValue: title });
          if (getValues("description") === description)
            resetField("description", { defaultValue: description });
        },
      },
    );
  };

  const handleCommentCreated = (commentPublicId: string) => {
    setRecentCommentPublicIds((current) => [...current, commentPublicId]);
  };

  useEffect(() => {
    const newLabelId = modalStates.NEW_LABEL_CREATED as string | undefined;
    if (newLabelId && cardId) {
      const isAlreadyAdded = card?.labels.some(
        (label) => label.publicId === newLabelId,
      );

      if (!isAlreadyAdded) {
        addLabel.mutate({
          cardPublicId: cardId,
          labelPublicId: newLabelId,
        });
      }
      clearModalState("NEW_LABEL_CREATED");
    }
  }, [modalStates.NEW_LABEL_CREATED, card, cardId, addLabel, clearModalState]);

  useEffect(() => {
    if (!card) return;
    const state = getModalState("ADD_CHECKLIST") as
      { createdChecklistId?: string } | undefined;
    const createdId = state?.createdChecklistId;
    if (createdId) {
      setActiveChecklistForm(createdId);
      clearModalState("ADD_CHECKLIST");
    }
  }, [card, getModalState, clearModalState]);

  useEffect(() => {
    const titleTextarea = document.getElementById(
      "title",
    ) as HTMLTextAreaElement | null;
    if (titleTextarea) {
      titleTextarea.style.height = "auto";
      titleTextarea.style.height = `${titleTextarea.scrollHeight}px`;
    }
  }, [card]);

  if (!cardId) return <></>;

  return (
    <>
      <PageHead
        title={t`${card?.title ?? t`Card`} | ${board?.name ?? t`Board`}`}
      />
      <div className="flex h-full flex-1 flex-col overflow-hidden">
        {/* Full-width top strip with board link and dropdown */}
        <div className="flex w-full items-center justify-between border-b border-light-300 bg-light-50 px-8 py-2 dark:border-dark-300 dark:bg-dark-50">
          {!card && isLoading && (
            <div className="flex h-7 items-center">
              <div className="h-3 w-40 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
            </div>
          )}
          {card && (
            <>
              <div className="flex items-center gap-1">
                <Link
                  className="whitespace-nowrapleading-[1.5rem] text-sm font-bold text-light-900 dark:text-dark-950"
                  href={`${isTemplate ? "/templates" : "/boards"}`}
                >
                  {workspace.name}
                </Link>
                <IoChevronForwardSharp className="h-[10px] w-[10px] text-light-900 dark:text-dark-900" />
                <Link
                  className="text-sm leading-6 font-bold whitespace-nowrap text-light-900 dark:text-dark-950"
                  href={boardReturnUrl}
                >
                  {board?.name}
                </Link>
                {card.cardNumber != null &&
                  card.list.board.workspace.cardPrefix && (
                    <>
                      <IoChevronForwardSharp className="h-[10px] w-[10px] text-light-900 dark:text-dark-900" />
                      <span className="text-sm leading-6 font-bold whitespace-nowrap text-light-700 dark:text-dark-800">
                        {card.list.board.workspace.cardPrefix}-{card.cardNumber}
                      </span>
                    </>
                  )}
              </div>
              <div className="flex items-center gap-2">
                <Dropdown
                  cardPublicId={cardId}
                  isTemplate={isTemplate}
                  boardPublicId={boardId}
                  cardCreatedBy={card.createdBy}
                  ticketNumber={
                    card.cardNumber != null &&
                    card.list.board.workspace.cardPrefix
                      ? `${card.list.board.workspace.cardPrefix}-${card.cardNumber}`
                      : null
                  }
                  listPublicId={card.list.publicId}
                  isArchived={!!card.archivedAt}
                />
                <Link
                  href={boardReturnUrl}
                  className="flex h-7 w-7 items-center justify-center rounded-[5px] text-light-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-200"
                  aria-label={t`Close`}
                >
                  <HiXMark className="h-4 w-4" />
                </Link>
              </div>
            </>
          )}
          {!card && !isLoading && (
            <p className="block p-0 py-0 leading-6 font-bold tracking-tight text-light-900 sm:text-[1rem] dark:text-dark-900">
              {t`Card not found`}
            </p>
          )}
        </div>
        {card?.archivedAt && (
          <div className="flex items-center justify-between gap-4 border-b border-light-300 bg-light-200 px-8 py-2 text-sm text-light-1000 dark:border-dark-300 dark:bg-dark-100 dark:text-dark-1000">
            <p>{t`This card is archived.`}</p>
            {canEdit && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => unarchive.mutate({ cardPublicId: cardId })}
                isLoading={unarchive.isPending}
              >
                {t`Unarchive`}
              </Button>
            )}
          </div>
        )}
        <div className="scrollbar-thumb-rounded-[4px] scrollbar-track-rounded-[4px] scrollbar w-full flex-1 scrollbar-thumb-light-400 scrollbar-track-light-200 overflow-y-auto hover:scrollbar-thumb-light-400 dark:scrollbar-thumb-dark-300 dark:scrollbar-track-dark-100 dark:hover:scrollbar-thumb-dark-300">
          <div className="p-auto mx-auto flex h-full w-full max-w-[800px] flex-col">
            <div className="p-6 md:p-8">
              <div className="mb-8 md:mt-4">
                {!card && isLoading && (
                  <>
                    <div className="flex h-[1.95rem] items-center">
                      <div className="h-4 w-56 max-w-full animate-pulse rounded bg-light-300 dark:bg-dark-300" />
                    </div>
                    <div className="mt-10">
                      <div className="flex h-6 items-center">
                        <div className="h-3 w-4/5 max-w-lg animate-pulse rounded bg-light-300 dark:bg-dark-300" />
                      </div>
                      <div className="flex h-6 items-center">
                        <div className="h-3 w-1/2 max-w-xs animate-pulse rounded bg-light-300 dark:bg-dark-300" />
                      </div>
                    </div>
                  </>
                )}
                {card && (
                  <form
                    onSubmit={handleSubmit(onSubmit)}
                    className="w-full space-y-6"
                  >
                    <div>
                      <textarea
                        id="title"
                        {...register("title")}
                        onBlur={canEdit ? handleSubmit(onSubmit) : undefined}
                        rows={1}
                        disabled={!canEdit}
                        className={`block w-full resize-none overflow-hidden border-0 bg-transparent p-0 py-0 leading-relaxed font-bold text-neutral-900 focus:ring-0 sm:text-[1.2rem] dark:text-dark-1000 ${!canEdit ? "cursor-default" : ""}`}
                        onInput={(e) => {
                          const target = e.target as HTMLTextAreaElement;
                          target.style.height = "auto";
                          target.style.height = `${target.scrollHeight}px`;
                        }}
                      />
                    </div>
                  </form>
                )}
                {!card && !isLoading && (
                  <p className="block p-0 py-0 leading-[2.3rem] font-bold tracking-tight text-neutral-900 sm:text-[1.2rem] dark:text-dark-1000">
                    {t`Card not found`}
                  </p>
                )}
              </div>
              {card && (
                <>
                  <div className="mb-10 flex w-full max-w-2xl flex-col justify-between">
                    <form
                      onSubmit={handleSubmit(onSubmit)}
                      className="w-full space-y-6"
                    >
                      <div className="mt-2">
                        <Editor
                          content={card.description}
                          onChange={
                            canEdit
                              ? (e) =>
                                  setValue("description", e, {
                                    shouldDirty: true,
                                  })
                              : undefined
                          }
                          onBlur={
                            canEdit ? () => handleSubmit(onSubmit)() : undefined
                          }
                          workspaceMembers={editorWorkspaceMembers}
                          readOnly={!canEdit}
                        />
                      </div>
                    </form>
                  </div>
                  <CustomFields
                    cardPublicId={card.publicId}
                    definitions={card.list.board.customFields}
                    values={card.customFieldValues}
                    disabled={!canEdit}
                    placement="main"
                    onManageDefinitions={
                      canEditBoard && !isTemplate
                        ? () => openModal("CUSTOM_FIELDS")
                        : undefined
                    }
                  />
                  <Checklists
                    checklists={card.checklists}
                    cardPublicId={cardId}
                    activeChecklistForm={activeChecklistForm}
                    setActiveChecklistForm={setActiveChecklistForm}
                    viewOnly={!canEdit}
                  />
                  {!isTemplate && (
                    <>
                      {card.attachments.length > 0 && (
                        <div className="mt-6">
                          <AttachmentThumbnails
                            attachments={card.attachments}
                            cardPublicId={cardId}
                            isReadOnly={!canEdit}
                          />
                        </div>
                      )}
                      {canEdit && (
                        <div className="mt-6">
                          <AttachmentUpload cardPublicId={cardId} />
                        </div>
                      )}
                    </>
                  )}
                  <div className="border-t border-light-300 pt-12 dark:border-dark-300">
                    <header className="flex items-center justify-between pb-4">
                      <h2 className="text-md font-medium text-light-1000 dark:text-dark-1000">
                        {t`Activity`}
                      </h2>
                      <ActivitySortOrderToggle
                        order={activitySortOrder}
                        onChange={setActivitySortOrder}
                      />
                    </header>
                    {!isTemplate && activitySortOrder === "newest" && (
                      <div className="mb-2">
                        <NewCommentForm
                          cardPublicId={cardId}
                          workspaceMembers={editorWorkspaceMembers}
                          onCommentCreated={handleCommentCreated}
                        />
                      </div>
                    )}
                    <div>
                      <ActivityList
                        cardPublicId={cardId}
                        isLoading={!card}
                        order={activitySortOrder}
                        recentCommentPublicIds={recentCommentPublicIds}
                      />
                    </div>
                    {!isTemplate && activitySortOrder === "oldest" && (
                      <div className="mt-6">
                        <NewCommentForm
                          cardPublicId={cardId}
                          workspaceMembers={editorWorkspaceMembers}
                          onCommentCreated={handleCommentCreated}
                        />
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <>
          <Modal
            modalSize="lg"
            positionFromTop="sm"
            backdropVariant="dimmed"
            isVisible={isOpen && modalContentType === "CUSTOM_FIELDS"}
          >
            <CustomFieldManager boardPublicId={boardId ?? ""} />
          </Modal>

          <Modal
            modalSize="md"
            isVisible={isOpen && modalContentType === "NEW_FEEDBACK"}
          >
            <FeedbackModal />
          </Modal>

          <Modal
            modalSize="sm"
            isVisible={isOpen && modalContentType === "NEW_LABEL"}
          >
            <LabelForm boardPublicId={boardId ?? ""} refetch={refetchCard} />
          </Modal>

          <Modal
            modalSize="sm"
            isVisible={isOpen && modalContentType === "EDIT_LABEL"}
          >
            <LabelForm
              boardPublicId={boardId ?? ""}
              refetch={refetchCard}
              isEdit
            />
          </Modal>

          <Modal
            modalSize="sm"
            isVisible={isOpen && modalContentType === "DELETE_LABEL"}
          >
            <DeleteLabelConfirmation
              refetch={refetchCard}
              labelPublicId={entityId}
            />
          </Modal>

          <Modal
            modalSize="sm"
            isVisible={isOpen && modalContentType === "DELETE_CARD"}
          >
            <DeleteCardConfirmation
              boardPublicId={boardId ?? ""}
              cardPublicId={cardId}
              returnUrl={boardReturnUrl}
            />
          </Modal>

          <Modal
            modalSize="sm"
            isVisible={isOpen && modalContentType === "DELETE_COMMENT"}
          >
            <DeleteCommentConfirmation
              cardPublicId={cardId}
              commentPublicId={entityId}
            />
          </Modal>

          <Modal
            modalSize="sm"
            isVisible={isOpen && modalContentType === "NEW_WORKSPACE"}
          >
            <NewWorkspaceForm />
          </Modal>

          <Modal
            modalSize="sm"
            isVisible={isOpen && modalContentType === "ADD_CHECKLIST"}
          >
            <NewChecklistForm cardPublicId={cardId} />
          </Modal>

          <Modal
            modalSize="sm"
            isVisible={isOpen && modalContentType === "DELETE_CHECKLIST"}
          >
            <DeleteChecklistConfirmation
              cardPublicId={cardId}
              checklistPublicId={entityId}
            />
          </Modal>

          <Modal
            modalSize="sm"
            isVisible={isOpen && modalContentType === "EDIT_YOUTUBE"}
          >
            <EditYouTubeModal />
          </Modal>
        </>
      </div>
    </>
  );
}
