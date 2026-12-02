import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

import { InvalidCursorError } from "@kan/db/repository/pagination";

export const paginationQuery = (defaultLimit: number) => ({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .default(defaultLimit)
    .describe("Maximum number of items to return."),
  cursor: z
    .string()
    .length(12)
    .optional()
    .describe("nextCursor from the previous page. Omit for the first page."),
});

export const nextCursor = z
  .string()
  .length(12)
  .nullable()
  .describe("Pass as cursor to get the next page. Null on the last page.");

export const invalidCursor = (message = "Invalid cursor") =>
  new BadRequestException({ code: "invalid_cursor", message });

export const badCursorAs400 = (error: unknown): never => {
  if (error instanceof InvalidCursorError) throw invalidCursor(error.message);
  throw error;
};

// Ranked results (search) have no row column to seek from, so their cursor is an offset.
export const offsetCursor = {
  encode: (offset: number) => Buffer.from(`o${offset}`).toString("base64url"),
  decode: (cursor: string) => {
    const offset = /^o(\d{1,6})$/.exec(
      Buffer.from(cursor, "base64url").toString(),
    )?.[1];
    if (offset === undefined) throw invalidCursor();
    return Number(offset);
  },
};
