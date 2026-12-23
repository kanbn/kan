import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { memberStatuses } from "@kan/db/schema";

import { nextCursor, paginationQuery } from "../../../common/pagination.js";
import { EMAIL_VISIBILITY } from "../../board-member/dto/board-member.dto.js";
import { cardCoverSchema } from "../../card/dto/card-cover.dto.js";

const slugSchema = z
  .string()
  .min(1)
  .max(60)
  .regex(/^(?![-]+$)[a-zA-Z0-9-]+$/);

// Repeated query params (?members=a&members=b) parse as an array, a single
// one as a plain string.
const queryArray = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (value === undefined || Array.isArray(value) ? value : [value]),
    schema,
  );

const dueDateFilterSchema = z.enum([
  "overdue",
  "today",
  "tomorrow",
  "next-week",
  "next-month",
  "no-due-date",
]);

const boardFilterQuery = {
  members: queryArray(z.array(z.string().min(12)).optional()),
  labels: queryArray(z.array(z.string().min(12)).optional()),
  lists: queryArray(z.array(z.string().min(12)).optional()),
  dueDateFilters: queryArray(z.array(dueDateFilterSchema).optional()),
};

const coverWidth = z.union([z.literal(320), z.literal(640), z.literal(1280)]);
export class BoardCoverUrlsQueryDto extends createZodDto(
  z.object({
    attachmentPublicIds: queryArray(
      z.array(z.string().length(12)).min(1).max(50),
    ),
    widths: queryArray(
      z
        .array(
          z.preprocess(
            (value) => (typeof value === "string" ? Number(value) : value),
            coverWidth,
          ),
        )
        .min(1)
        .max(3),
    ),
  }),
) {}

export class BoardCoverUrlsDto extends createZodDto(
  z.record(
    z.string(),
    z.array(z.object({ width: coverWidth, url: z.string() })),
  ),
) {}

const labelSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  colourCode: z.string().nullable(),
});

const checklistSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  index: z.number(),
  items: z.array(
    z.object({
      publicId: z.string(),
      title: z.string(),
      completed: z.boolean(),
      index: z.number(),
    }),
  ),
});

const allListsSchema = z.array(
  z.object({ publicId: z.string(), name: z.string() }),
);

export const BoardListQuerySchema = z.object({
  type: z.enum(["regular", "template"]).optional(),
  archived: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});

export class BoardListQueryDto extends createZodDto(BoardListQuerySchema) {}

export const BoardListItemSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  favorite: z.boolean(),
  lists: z.array(
    z.object({ publicId: z.string(), name: z.string(), index: z.number() }),
  ),
  labels: z.array(labelSchema),
  boardLabels: z.array(labelSchema),
});

export class BoardListItemDto extends createZodDto(BoardListItemSchema) {}

export const BoardListResponseSchema = z.object({
  results: z.array(BoardListItemSchema).describe("The workspace's boards."),
});

export class BoardListResponseDto extends createZodDto(
  BoardListResponseSchema,
) {}

export const BoardDetailQuerySchema = z.object({
  ...boardFilterQuery,
  type: z.enum(["regular", "template"]).optional(),
  cardView: z.enum(["full", "summary"]).default("summary"),
});

export class BoardDetailQueryDto extends createZodDto(BoardDetailQuerySchema) {}

const boardDetailCardSchema = z.object({
  publicId: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  index: z.number(),
  cardNumber: z.number().nullable(),
  dueDate: z.iso.datetime().nullable(),
  labelPublicIds: z
    .array(z.string())
    .describe("The card's labels, found in the board's labels."),
  memberPublicIds: z
    .array(z.string())
    .describe("The card's members, found in the board's members."),
  attachments: z.array(z.object({ publicId: z.string() })),
  checklists: z.array(checklistSchema),
  comments: z.array(z.object({ publicId: z.string() })),
  cover: cardCoverSchema,
  summary: z
    .object({
      hasDescription: z.boolean(),
      attachmentCount: z.number().int().nonnegative(),
      hasComments: z.boolean(),
      checklistItemCount: z.number().int().nonnegative(),
      completedChecklistItemCount: z.number().int().nonnegative(),
    })
    .optional(),
});

export const BoardDetailSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  slug: z.string(),
  visibility: z.enum(["private", "public"]),
  isArchived: z.boolean(),
  favorite: z.boolean(),
  assignedMemberPublicIds: z
    .array(z.string())
    .describe("Members assigned to at least one card on the board."),
  workspace: z.object({
    publicId: z.string(),
    cardPrefix: z.string(),
    members: z.array(
      z.object({
        publicId: z.string(),
        email: z.string().optional().describe(EMAIL_VISIBILITY),
        status: z.enum(memberStatuses),
        user: z
          .object({
            id: z.string().nullable(),
            name: z.string().nullable(),
            email: z.string().optional().describe(EMAIL_VISIBILITY),
            image: z.string().nullable(),
          })
          .nullable(),
      }),
    ),
  }),
  labels: z.array(labelSchema),
  members: z
    .array(
      z.object({
        publicId: z.string(),
        email: z.string().optional().describe(EMAIL_VISIBILITY),
        status: z.enum(memberStatuses),
        user: z
          .object({
            name: z.string().nullable(),
            email: z.string().optional().describe(EMAIL_VISIBILITY),
            image: z.string().nullable(),
          })
          .nullable(),
      }),
    )
    .describe("Everyone assigned to a card in this response."),
  lists: z.array(
    z.object({
      publicId: z.string(),
      name: z.string(),
      index: z.number(),
      cards: z.array(boardDetailCardSchema),
    }),
  ),
  allLists: allListsSchema,
});

export class BoardDetailDto extends createZodDto(BoardDetailSchema) {}

export const ArchivedCardsQuerySchema = z.object({
  ...paginationQuery(50),
  query: z
    .string()
    .max(200)
    .optional()
    .describe("Only return cards whose title contains this text."),
});

export class ArchivedCardsQueryDto extends createZodDto(
  ArchivedCardsQuerySchema,
) {}

export const ArchivedCardsSchema = z.object({
  results: z.array(
    z.object({
      publicId: z.string(),
      title: z.string(),
      cardNumber: z.number().nullable(),
      createdBy: z.string().nullable(),
      archivedAt: z.iso.datetime(),
      cover: cardCoverSchema,
      archivedBy: z.object({ name: z.string().nullable() }).nullable(),
      labels: z.array(labelSchema),
      list: z.object({ publicId: z.string(), name: z.string() }),
    }),
  ),
  nextCursor,
});

export class ArchivedCardsDto extends createZodDto(ArchivedCardsSchema) {}

export const BoardBySlugQuerySchema = z.object(boardFilterQuery);

export class BoardBySlugQueryDto extends createZodDto(BoardBySlugQuerySchema) {}

export const BoardBySlugSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  slug: z.string(),
  visibility: z.enum(["private", "public"]),
  workspace: z.object({
    publicId: z.string(),
    name: z.string(),
    slug: z.string(),
  }),
  labels: z.array(labelSchema),
  lists: z.array(
    z.object({
      publicId: z.string(),
      name: z.string(),
      index: z.number(),
      cards: z.array(
        z.object({
          publicId: z.string(),
          title: z.string(),
          description: z.string().nullable(),
          index: z.number(),
          dueDate: z.iso.datetime().nullable(),
          labelPublicIds: z
            .array(z.string())
            .describe("The card's labels, found in the board's labels."),
          attachments: z.array(z.object({ publicId: z.string() })),
          checklists: z.array(checklistSchema),
          comments: z.array(z.object({ publicId: z.string() })),
          cover: cardCoverSchema,
        }),
      ),
    }),
  ),
  allLists: allListsSchema,
});

export class BoardBySlugDto extends createZodDto(BoardBySlugSchema) {}

export const CreateBoardSchema = z.object({
  name: z.string().min(1).max(100).describe("Board name."),
  lists: z
    .array(z.string().min(1))
    .describe(
      "Names of the lists to create, in order, e.g. ['To do', 'Done'].",
    ),
  labels: z
    .array(z.string().min(1))
    .describe("Names of the labels to create, e.g. ['Bug', 'Feature']."),
  type: z
    .enum(["regular", "template"])
    .optional()
    .describe(
      "'regular' for a board (default), 'template' for a board template.",
    ),
  sourceBoardPublicId: z
    .string()
    .min(12)
    .optional()
    .describe(
      "Public ID of a board or template to copy lists and labels from.",
    ),
});

export class CreateBoardDto extends createZodDto(CreateBoardSchema) {}

export const BoardSummarySchema = z.object({
  publicId: z.string(),
  name: z.string(),
  slug: z.string(),
  visibility: z.enum(["private", "public"]),
  isArchived: z.boolean(),
});

export class BoardSummaryDto extends createZodDto(BoardSummarySchema) {}

export const UpdateBoardSchema = z.object({
  name: z.string().min(1).optional().describe("New board name."),
  slug: slugSchema
    .optional()
    .describe("New URL slug of letters, numbers and hyphens."),
  visibility: z
    .enum(["public", "private"])
    .optional()
    .describe(
      "'public' boards can be viewed by anyone with the link, 'private' only by members.",
    ),
  favorite: z
    .boolean()
    .optional()
    .describe("Whether the board is in the current user's favourites."),
  isArchived: z
    .boolean()
    .optional()
    .describe("Archive (true) or restore (false) the board."),
  labelPublicIds: z
    .array(z.string().min(12))
    .max(50)
    .optional()
    .describe(
      "Public IDs of the workspace board labels to set on the board, replacing the current ones.",
    ),
});

export class UpdateBoardDto extends createZodDto(UpdateBoardSchema) {}

// Favourite-only updates return { success }; field updates return the board.
export const SuccessResponseSchema = z.object({ success: z.boolean() });

export class SuccessResponseDto extends createZodDto(SuccessResponseSchema) {}

export const MoveBoardSchema = z.object({
  targetWorkspacePublicId: z
    .string()
    .min(12)
    .describe("Public ID of the workspace to move the board to."),
});

export class MoveBoardDto extends createZodDto(MoveBoardSchema) {}

export const BoardSlugAvailabilityQuerySchema = z.object({
  boardSlug: slugSchema,
});

export class BoardSlugAvailabilityQueryDto extends createZodDto(
  BoardSlugAvailabilityQuerySchema,
) {}

export const BoardSlugAvailabilitySchema = z.object({
  isAvailable: z.boolean(),
});

export class BoardSlugAvailabilityDto extends createZodDto(
  BoardSlugAvailabilitySchema,
) {}
