import type { SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { and, eq, gt, lt, or } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";

export class InvalidCursorError extends Error {
  constructor() {
    super("Cursor is no longer valid, start again from the first page");
  }
}

/** Rows after the cursor row (given by its publicId) in (sort, publicId) order. */
export async function afterCursor(
  db: dbClient,
  s: {
    table: PgTable;
    sort: AnyPgColumn;
    publicId: AnyPgColumn;
    scope: SQL | undefined;
    order: "asc" | "desc";
  },
  cursor: string | undefined,
): Promise<SQL | undefined> {
  if (!cursor) return undefined;
  const at = db
    .select({ sort: s.sort })
    .from(s.table)
    .where(and(eq(s.publicId, cursor), s.scope));
  const [row] = await at;
  if (row?.sort == null) throw new InvalidCursorError();
  // Compared in SQL: a JS Date would drop the timestamp's microseconds.
  const past = s.order === "asc" ? gt : lt;
  return or(past(s.sort, at), and(eq(s.sort, at), past(s.publicId, cursor)));
}

/** Expects `limit + 1` rows; the extra one only signals another page. */
export const toPage = <T extends { publicId: string }>(
  rows: T[],
  limit: number,
) => ({
  items: rows.slice(0, limit),
  nextCursor: rows.length > limit ? (rows[limit - 1]?.publicId ?? null) : null,
});
