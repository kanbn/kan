import { createZodDto } from "nestjs-zod";
import { z } from "zod";

const colour = z.object({
  kind: z.literal("colour"),
  colourCode: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});
const image = z.object({ kind: z.literal("image"), version: z.string() });
export const boardBackgroundSchema = z
  .discriminatedUnion("kind", [colour, image])
  .nullable();
export class SetBoardBackgroundDto extends createZodDto(
  z.object({ background: colour.nullable() }),
) {}
export class BoardBackgroundUrlsQueryDto extends createZodDto(
  z.object({
    boardPublicIds: z.preprocess(
      (value) =>
        value === undefined || Array.isArray(value) ? value : [value],
      z.array(z.string().length(12)).min(1).max(40),
    ),
  }),
) {}
export class BoardBackgroundUrlsDto extends createZodDto(
  z.record(
    z.string(),
    z.array(z.object({ width: z.number(), url: z.string() })).nullable(),
  ),
) {}
