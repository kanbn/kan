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

export const badCursorAs400 = (error: unknown): never => {
  if (error instanceof InvalidCursorError)
    throw new BadRequestException(error.message);
  throw error;
};
