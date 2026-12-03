import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { memberStatuses } from "@kan/db/schema";

const PlanSchema = z.enum(["free", "team", "pro", "enterprise"]);

export const WorkspaceListItemSchema = z.object({
  role: z.string(),
  workspace: z.object({
    publicId: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    slug: z.string(),
    plan: PlanSchema,
    weekStartDay: z.number().nullable(),
    cardPrefix: z.string(),
    deletedAt: z.iso.datetime().nullable(),
  }),
});

export class WorkspaceListItemDto extends createZodDto(
  WorkspaceListItemSchema,
) {}

export const WorkspaceListResponseSchema = z.object({
  results: z.array(WorkspaceListItemSchema).describe("Your workspaces."),
});

export class WorkspaceListResponseDto extends createZodDto(
  WorkspaceListResponseSchema,
) {}

export const CheckSlugAvailabilityQuerySchema = z.object({
  workspaceSlug: z
    .string()
    .min(3)
    .max(64)
    .regex(/^(?![-]+$)[a-zA-Z0-9-]+$/)
    .describe("The slug to check."),
  workspacePublicId: z
    .string()
    .min(12)
    .optional()
    .describe(
      "When renaming, the public ID of the workspace being renamed, so its own slug counts as available.",
    ),
});

export class CheckSlugAvailabilityQueryDto extends createZodDto(
  CheckSlugAvailabilityQuerySchema,
) {}

export const CheckSlugAvailabilityResponseSchema = z.object({
  isAvailable: z.boolean(),
  isReserved: z.boolean(),
});

export class CheckSlugAvailabilityResponseDto extends createZodDto(
  CheckSlugAvailabilityResponseSchema,
) {}

export const WorkspaceSlugExistsResponseSchema = z.object({
  exists: z.boolean(),
});

export class WorkspaceSlugExistsResponseDto extends createZodDto(
  WorkspaceSlugExistsResponseSchema,
) {}

export const WorkspaceMemberDetailSchema = z.object({
  publicId: z.string(),
  email: z.string().optional(),
  role: z.string(),
  status: z.enum(memberStatuses),
  createdAt: z.iso.datetime(),
  user: z
    .object({
      id: z.string().nullable(),
      name: z.string().nullable(),
      email: z.string().optional(),
      image: z.string().nullable(),
    })
    .nullable(),
});

const WorkspaceSubscriptionSchema = z.object({
  plan: z.string(),
  status: z.string(),
  seats: z.number().nullable(),
  unlimitedSeats: z.boolean().nullable(),
  partnerTier: z.number().nullable(),
  periodStart: z.iso.datetime().nullable(),
  periodEnd: z.iso.datetime().nullable(),
});

export const WorkspaceDetailResponseSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  slug: z.string(),
  showEmailsToMembers: z.boolean().nullable(),
  weekStartDay: z.number().nullable(),
  members: z.array(WorkspaceMemberDetailSchema),
});

export class WorkspaceDetailResponseDto extends createZodDto(
  WorkspaceDetailResponseSchema,
) {}

export const WorkspaceSubscriptionListResponseSchema = z.object({
  results: z.array(WorkspaceSubscriptionSchema),
});

export class WorkspaceSubscriptionListResponseDto extends createZodDto(
  WorkspaceSubscriptionListResponseSchema,
) {}

export const WorkspaceMembersQuerySchema = z.object({
  boardPublicId: z
    .string()
    .min(12)
    .optional()
    .describe(
      "Only return members who can be assigned to cards on this board: workspace admins and the board's members. Needs access to the board rather than member:view.",
    ),
});

export class WorkspaceMembersQueryDto extends createZodDto(
  WorkspaceMembersQuerySchema,
) {}

export const WorkspaceMemberListResponseSchema = z.object({
  results: z
    .array(WorkspaceMemberDetailSchema)
    .describe("The workspace's members."),
});

export class WorkspaceMemberListResponseDto extends createZodDto(
  WorkspaceMemberListResponseSchema,
) {}

export const WorkspaceWithBoardsResponseSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  slug: z.string(),
  boards: z.array(
    z.object({
      publicId: z.string(),
      slug: z.string(),
      name: z.string(),
    }),
  ),
});

export class WorkspaceWithBoardsResponseDto extends createZodDto(
  WorkspaceWithBoardsResponseSchema,
) {}

export const CreateWorkspaceSchema = z.object({
  name: z.string().min(1).max(64).describe("Workspace name."),
  description: z
    .string()
    .max(280)
    .optional()
    .describe("Short description of the workspace."),
  // NewWorkspaceForm submits slug as "" when the user leaves the URL field
  // empty, so the server must accept the empty string too and fall back to
  // the generated public id below.
  slug: z
    .string()
    .min(3)
    .max(64)
    .regex(/^(?![-]+$)[a-zA-Z0-9-]+$/)
    .optional()
    .or(z.string().max(0))
    .describe(
      "URL slug of letters, numbers and hyphens. Generated if omitted or empty.",
    ),
});

export class CreateWorkspaceDto extends createZodDto(CreateWorkspaceSchema) {}

export const WorkspaceCreateResponseSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  plan: PlanSchema,
  cardPrefix: z.string(),
});

export class WorkspaceCreateResponseDto extends createZodDto(
  WorkspaceCreateResponseSchema,
) {}

export const UpdateWorkspaceSchema = z.object({
  name: z.string().min(3).max(64).optional().describe("New workspace name."),
  slug: z
    .string()
    .min(3)
    .max(64)
    .regex(/^(?![-]+$)[a-zA-Z0-9-]+$/)
    .optional()
    .describe("New URL slug of letters, numbers and hyphens."),
  description: z
    .string()
    .min(3)
    .max(280)
    .optional()
    .describe("New workspace description."),
  showEmailsToMembers: z
    .boolean()
    .optional()
    .describe("Whether members can see each other's email addresses."),
  weekStartDay: z
    .union([z.literal(0), z.literal(1), z.literal(6)])
    .optional()
    .describe("First day of the week: 0 Sunday, 1 Monday or 6 Saturday."),
});

export class UpdateWorkspaceDto extends createZodDto(UpdateWorkspaceSchema) {}

export const WorkspaceUpdateResponseSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  plan: PlanSchema,
  showEmailsToMembers: z.boolean().nullable(),
  weekStartDay: z.number().nullable(),
});

export class WorkspaceUpdateResponseDto extends createZodDto(
  WorkspaceUpdateResponseSchema,
) {}

export const WorkspaceDeleteResponseSchema = z.object({
  success: z.boolean(),
});

export class WorkspaceDeleteResponseDto extends createZodDto(
  WorkspaceDeleteResponseSchema,
) {}

export const SearchQuerySchema = z.object({
  query: z
    .string()
    .min(1)
    .max(100)
    .describe(
      "Words to search for in board names and card titles and descriptions. Also matches the start of words, part of a title, a near spelling, or a ticket ID like KAN-12.",
    ),
  type: z
    .enum(["board", "card"])
    .optional()
    .describe("Only return boards or only cards. Omit for both."),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .default(20)
    .describe("Maximum number of results."),
  cursor: z
    .string()
    .max(32)
    .optional()
    .describe("nextCursor from the previous page. Omit for the first page."),
});

export class SearchQueryDto extends createZodDto(SearchQuerySchema) {}

export const SearchBoardResultSchema = z.object({
  type: z.literal("board"),
  publicId: z.string(),
  title: z.string(),
  slug: z.string(),
  updatedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const SearchCardResultSchema = z.object({
  type: z.literal("card"),
  publicId: z.string(),
  title: z.string(),
  boardPublicId: z.string(),
  boardName: z.string(),
  listName: z.string(),
  cardNumber: z.number().nullable(),
  updatedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const SearchResponseSchema = z.object({
  results: z
    .array(
      z.discriminatedUnion("type", [
        SearchBoardResultSchema,
        SearchCardResultSchema,
      ]),
    )
    .describe("Best matches first."),
  nextCursor: z
    .string()
    .nullable()
    .describe("Pass as cursor to get the next page. Null on the last page."),
});

export class SearchResponseDto extends createZodDto(SearchResponseSchema) {}

// Same reasoning as the discriminated union above: `createZodDto` can't
// extend a class from a bare boolean schema, so this stays a plain schema
// and the controller documents it with a manual `schema: { type: "boolean" }`.
export const HasAvailablePartnerSlotResponseSchema = z.boolean();
