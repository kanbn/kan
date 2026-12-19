import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";

import * as boardRepo from "@kan/db/repository/board.repo";
import * as cardRepo from "@kan/db/repository/card.repo";
import * as customFieldRepo from "@kan/db/repository/custom-field.repo";
import {
  assertBoardAccess,
  assertCanEdit,
  assertPermission,
} from "@kan/server/utils/permissions";

import type {
  CustomFieldBoardParamsDto,
  CustomFieldCardParamsDto,
  CustomFieldCardValueParamsDto,
  CustomFieldCreateDefinitionInputDto,
  CustomFieldCreateOptionInputDto,
  CustomFieldFieldParamsDto,
  CustomFieldOptionParamsDto,
  CustomFieldReorderDefinitionsInputDto,
  CustomFieldReorderOptionsInputDto,
  CustomFieldSaveDefinitionInputDto,
  CustomFieldSetValueInputDto,
  CustomFieldUpdateDefinitionInputDto,
  CustomFieldUpdateOptionInputDto,
  customFieldValueInputSchema as valueInputSchema,
} from "./dto/custom-field.dto.js";
import { db } from "../../common/session.util.js";

const throwRepositoryError = (error: unknown): never => {
  if (!(error instanceof customFieldRepo.CustomFieldRepositoryError))
    throw error;

  const notFoundCodes = new Set([
    "BOARD_NOT_FOUND",
    "CARD_NOT_FOUND",
    "FIELD_NOT_FOUND",
    "OPTION_NOT_FOUND",
  ]);
  if (notFoundCodes.has(error.code))
    throw new NotFoundException(error.message, { cause: error });
  throw new BadRequestException(error.message, { cause: error });
};

const mapDefinition = (definition: {
  publicId: string;
  name: string;
  description: string | null;
  placeholder: string | null;
  sectionLabel: string | null;
  placement: "main" | "sidebar";
  type: "text" | "number" | "date" | "checkbox" | "select";
  position: number;
  showOnCard: boolean;
  showEmptyOnCard: boolean;
  options: {
    publicId: string;
    name: string;
    colourCode: string | null;
    position: number;
    deletedAt?: Date | null;
  }[];
  defaultValue: z.infer<typeof valueInputSchema> | null;
}) => ({
  ...definition,
  options: definition.options.map(({ deletedAt, ...option }) => ({
    ...option,
    isArchived: !!deletedAt,
  })),
});

@Injectable()
export class CustomFieldService {
  async definitionsByBoard(userId: string, input: CustomFieldBoardParamsDto) {
    const board = await boardRepo.getWorkspaceAndBoardIdByBoardPublicId(
      db,
      input.boardPublicId,
    );
    if (!board)
      throw new NotFoundException(
        `Board with public ID ${input.boardPublicId} not found`,
      );
    await assertPermission(db, userId, board.workspaceId, "board:view");
    await assertBoardAccess(db, userId, board);

    const definitions = await customFieldRepo.listDefinitionsByBoardPublicId(
      db,
      input.boardPublicId,
    );
    return definitions.map(mapDefinition);
  }

  async createDefinition(
    userId: string,
    input: CustomFieldBoardParamsDto & CustomFieldCreateDefinitionInputDto,
  ) {
    const board = await boardRepo.getWorkspaceAndBoardIdByBoardPublicId(
      db,
      input.boardPublicId,
    );
    if (!board)
      throw new NotFoundException(
        `Board with public ID ${input.boardPublicId} not found`,
      );
    await assertPermission(db, userId, board.workspaceId, "board:edit");
    await assertBoardAccess(db, userId, board);

    try {
      const definition = await customFieldRepo.createDefinition(db, {
        ...input,
        actorUserId: userId,
      });
      return mapDefinition(definition);
    } catch (error) {
      return throwRepositoryError(error);
    }
  }

  async updateDefinition(
    userId: string,
    input: CustomFieldFieldParamsDto & CustomFieldUpdateDefinitionInputDto,
  ) {
    const field = await customFieldRepo.getWorkspaceAndDefinitionIdByPublicId(
      db,
      input.fieldPublicId,
    );
    if (!field)
      throw new NotFoundException(
        `Custom field ${input.fieldPublicId} not found`,
      );
    await assertPermission(db, userId, field.workspaceId, "board:edit");
    await assertBoardAccess(db, userId, {
      id: field.boardId,
      workspaceId: field.workspaceId,
      type: field.boardType,
    });

    try {
      return await customFieldRepo.updateDefinition(db, {
        ...input,
        actorUserId: userId,
      });
    } catch (error) {
      return throwRepositoryError(error);
    }
  }

  async saveDefinition(
    userId: string,
    input: CustomFieldFieldParamsDto & CustomFieldSaveDefinitionInputDto,
  ) {
    const field = await customFieldRepo.getWorkspaceAndDefinitionIdByPublicId(
      db,
      input.fieldPublicId,
    );
    if (!field)
      throw new NotFoundException(
        `Custom field ${input.fieldPublicId} not found`,
      );
    await assertPermission(db, userId, field.workspaceId, "board:edit");
    await assertBoardAccess(db, userId, {
      id: field.boardId,
      workspaceId: field.workspaceId,
      type: field.boardType,
    });

    try {
      return await customFieldRepo.saveDefinition(db, {
        ...input,
        actorUserId: userId,
      });
    } catch (error) {
      return throwRepositoryError(error);
    }
  }

  async deleteDefinition(userId: string, input: CustomFieldFieldParamsDto) {
    const field = await customFieldRepo.getWorkspaceAndDefinitionIdByPublicId(
      db,
      input.fieldPublicId,
    );
    if (!field)
      throw new NotFoundException(
        `Custom field ${input.fieldPublicId} not found`,
      );
    await assertPermission(db, userId, field.workspaceId, "board:edit");
    await assertBoardAccess(db, userId, {
      id: field.boardId,
      workspaceId: field.workspaceId,
      type: field.boardType,
    });

    try {
      await customFieldRepo.deleteDefinition(db, {
        ...input,
        actorUserId: userId,
      });
      return { success: true };
    } catch (error) {
      return throwRepositoryError(error);
    }
  }

  async reorderDefinitions(
    userId: string,
    input: CustomFieldBoardParamsDto & CustomFieldReorderDefinitionsInputDto,
  ) {
    const board = await boardRepo.getWorkspaceAndBoardIdByBoardPublicId(
      db,
      input.boardPublicId,
    );
    if (!board)
      throw new NotFoundException(
        `Board with public ID ${input.boardPublicId} not found`,
      );
    await assertPermission(db, userId, board.workspaceId, "board:edit");
    await assertBoardAccess(db, userId, board);

    try {
      return await customFieldRepo.reorderDefinitions(db, {
        ...input,
        actorUserId: userId,
      });
    } catch (error) {
      return throwRepositoryError(error);
    }
  }

  async createOption(
    userId: string,
    input: CustomFieldFieldParamsDto & CustomFieldCreateOptionInputDto,
  ) {
    const field = await customFieldRepo.getWorkspaceAndDefinitionIdByPublicId(
      db,
      input.fieldPublicId,
    );
    if (!field)
      throw new NotFoundException(
        `Custom field ${input.fieldPublicId} not found`,
      );
    await assertPermission(db, userId, field.workspaceId, "board:edit");
    await assertBoardAccess(db, userId, {
      id: field.boardId,
      workspaceId: field.workspaceId,
      type: field.boardType,
    });

    try {
      const option = await customFieldRepo.createOption(db, {
        ...input,
        actorUserId: userId,
      });
      return { ...option, isArchived: false };
    } catch (error) {
      return throwRepositoryError(error);
    }
  }

  async updateOption(
    userId: string,
    input: CustomFieldOptionParamsDto & CustomFieldUpdateOptionInputDto,
  ) {
    const option = await customFieldRepo.getWorkspaceAndOptionIdByPublicId(
      db,
      input.optionPublicId,
    );
    if (!option)
      throw new NotFoundException(
        `Custom field option ${input.optionPublicId} not found`,
      );
    await assertPermission(db, userId, option.workspaceId, "board:edit");
    await assertBoardAccess(db, userId, {
      id: option.boardId,
      workspaceId: option.workspaceId,
      type: option.boardType,
    });

    try {
      const updated = await customFieldRepo.updateOption(db, {
        ...input,
        actorUserId: userId,
      });
      return { ...updated, isArchived: false };
    } catch (error) {
      return throwRepositoryError(error);
    }
  }

  async archiveOption(userId: string, input: CustomFieldOptionParamsDto) {
    const option = await customFieldRepo.getWorkspaceAndOptionIdByPublicId(
      db,
      input.optionPublicId,
    );
    if (!option)
      throw new NotFoundException(
        `Custom field option ${input.optionPublicId} not found`,
      );
    await assertPermission(db, userId, option.workspaceId, "board:edit");
    await assertBoardAccess(db, userId, {
      id: option.boardId,
      workspaceId: option.workspaceId,
      type: option.boardType,
    });

    try {
      await customFieldRepo.archiveOption(db, {
        ...input,
        actorUserId: userId,
      });
      return { success: true };
    } catch (error) {
      return throwRepositoryError(error);
    }
  }

  async reorderOptions(
    userId: string,
    input: CustomFieldFieldParamsDto & CustomFieldReorderOptionsInputDto,
  ) {
    const field = await customFieldRepo.getWorkspaceAndDefinitionIdByPublicId(
      db,
      input.fieldPublicId,
    );
    if (!field)
      throw new NotFoundException(
        `Custom field ${input.fieldPublicId} not found`,
      );
    await assertPermission(db, userId, field.workspaceId, "board:edit");
    await assertBoardAccess(db, userId, {
      id: field.boardId,
      workspaceId: field.workspaceId,
      type: field.boardType,
    });

    try {
      return await customFieldRepo.reorderOptions(db, {
        ...input,
        actorUserId: userId,
      });
    } catch (error) {
      return throwRepositoryError(error);
    }
  }

  async valuesByCard(userId: string, input: CustomFieldCardParamsDto) {
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );
    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );
    await assertPermission(db, userId, card.workspaceId, "card:view");
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    try {
      return await customFieldRepo.listValuesByCardPublicId(
        db,
        input.cardPublicId,
      );
    } catch (error) {
      return throwRepositoryError(error);
    }
  }

  async setValue(
    userId: string,
    input: CustomFieldCardValueParamsDto & CustomFieldSetValueInputDto,
  ) {
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );
    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );
    await assertCanEdit(
      db,
      userId,
      card.workspaceId,
      "card:edit",
      card.createdBy,
    );
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    try {
      return await customFieldRepo.setCardValue(db, {
        ...input,
        actorUserId: userId,
      });
    } catch (error) {
      return throwRepositoryError(error);
    }
  }

  async clearValue(userId: string, input: CustomFieldCardValueParamsDto) {
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );
    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );
    await assertCanEdit(
      db,
      userId,
      card.workspaceId,
      "card:edit",
      card.createdBy,
    );
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    try {
      return await customFieldRepo.clearCardValue(db, input);
    } catch (error) {
      return throwRepositoryError(error);
    }
  }
}
