import { createZodDto } from "nestjs-zod";
import { z } from "zod";

const size = z.enum(["normal", "full"]);
const colourCode = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const attachmentPublicId = z.string().length(12);

export const cardCoverSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("colour"), colourCode, size }),
    z.object({ kind: z.literal("attachment"), attachmentPublicId, size }),
  ])
  .nullable();

export class SetCardCoverDto extends createZodDto(
  z.object({
    cover: z
      .discriminatedUnion("kind", [
        z.object({
          kind: z.literal("colour"),
          colourCode,
          size: size.optional(),
        }),
        z.object({
          kind: z.literal("attachment"),
          attachmentPublicId,
          size: size.optional(),
        }),
      ])
      .nullable(),
  }),
) {}

export class CardCoverDto extends createZodDto(
  z.object({ publicId: z.string(), cover: cardCoverSchema }),
) {}
