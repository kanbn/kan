import type { CreateCardDto } from "@kan/api-client/hooks";
import { createCard, updateCard } from "@kan/api-client/hooks";

// Card create/update take a flat input (with Date due dates) so optimistic
// updates can read the mutation variables directly.

const toIso = (date: Date | null | undefined) =>
  date === undefined ? undefined : (date?.toISOString() ?? null);

export interface UpdateCardInput {
  cardPublicId: string;
  title?: string;
  description?: string;
  index?: number;
  afterCardPublicId?: string;
  beforeCardPublicId?: string;
  listPublicId?: string;
  dueDate?: Date | null;
}

export const updateCardFromInput = async ({
  cardPublicId,
  dueDate,
  ...fields
}: UpdateCardInput) =>
  (await updateCard(cardPublicId, { ...fields, dueDate: toIso(dueDate) })).data;

export interface CreateCardInput {
  title: string;
  description: string;
  listPublicId: string;
  labelPublicIds: string[];
  memberPublicIds: string[];
  position: "start" | "end";
  customFieldValues?: CreateCardDto["customFieldValues"];
  dueDate?: Date | null;
}

export const createCardFromInput = async ({
  dueDate,
  ...fields
}: CreateCardInput) =>
  (await createCard({ ...fields, dueDate: toIso(dueDate) })).data;
