import type { SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { and, asc, desc, eq, gt, isNotNull, lt, ne } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";

import type { dbClient } from "@kan/db/client";

export type DbTransaction = Parameters<
  Parameters<dbClient["transaction"]>[0]
>[0];

export interface Slot {
  index?: number;
  afterId?: number;
  beforeId?: number;
}

export interface Siblings {
  table: PgTable;
  id: AnyPgColumn;
  position: AnyPgColumn;
  /** The rows that share one ordering, e.g. a list's active cards. */
  where: SQL | undefined;
  /** The row they belong to, locked so concurrent writers can't produce the same key. */
  parent: { table: PgTable; id: AnyPgColumn; value: number };
}

/** The positions either side of `slot` (the end when empty), leaving out `excludeId`. */
export async function neighbours(
  tx: DbTransaction,
  s: Siblings,
  slot: Slot = {},
  excludeId?: number,
): Promise<readonly [string | null, string | null]> {
  await tx
    .select({ id: s.parent.id })
    .from(s.parent.table)
    .where(eq(s.parent.id, s.parent.value))
    .for("no key update");

  const others = and(s.where, excludeId ? ne(s.id, excludeId) : undefined);
  const placed = and(others, isNotNull(s.position));
  const first = async (where: SQL | undefined, ...orderBy: SQL[]) => {
    const [row] = await tx
      .select({ position: s.position })
      .from(s.table)
      .where(where)
      .orderBy(...orderBy)
      .limit(1);
    return (row?.position as string | null | undefined) ?? null;
  };
  const end = async () =>
    [await first(placed, desc(s.position), desc(s.id)), null] as const;

  const anchorId = slot.afterId ?? slot.beforeId;
  if (anchorId) {
    const [anchor] = await tx
      .select({ position: s.position })
      .from(s.table)
      .where(and(others, eq(s.id, anchorId)));
    if (!anchor) throw new Error(`Row ${anchorId} is not a sibling`);
    const p = anchor.position as string | null;
    // Rows the previous release created have no position yet and sort last.
    if (!p) return end();
    return slot.afterId
      ? [p, await first(and(placed, gt(s.position, p)), asc(s.position))]
      : [await first(and(placed, lt(s.position, p)), desc(s.position)), p];
  }

  if (slot.index === undefined) return end();
  const i = Math.max(Math.trunc(slot.index), 0);
  const rows = await tx
    .select({ position: s.position })
    .from(s.table)
    .where(placed)
    .orderBy(asc(s.position), asc(s.id))
    .offset(Math.max(i - 1, 0))
    .limit(2);
  const at = (n: number) => (rows[n]?.position as string | undefined) ?? null;
  if (i === 0) return [null, at(0)];
  if (!rows[0]) return end();
  return [at(0), at(1)];
}

/**
 * Keys appending `rows` to the end of their groups, in `index` order within a
 * group, returned in input order so callers can pair rows with the results.
 */
export async function appendPositions<T extends { index: number }>(
  tx: DbTransaction,
  rows: T[],
  groupOf: (row: T) => number,
  siblings: (group: number) => Siblings,
): Promise<string[]> {
  const groups = new Map<number, { i: number; index: number }[]>();
  rows.forEach((row, i) =>
    groups.set(groupOf(row), [
      ...(groups.get(groupOf(row)) ?? []),
      { i, index: row.index },
    ]),
  );
  const keys: string[] = [];
  // Locked in id order so concurrent imports can't deadlock.
  for (const [group, entries] of [...groups].sort(([a], [b]) => a - b)) {
    const [after, before] = await neighbours(tx, siblings(group));
    let position = after;
    for (const { i } of entries.sort((a, b) => a.index - b.index))
      keys[i] = position = generateKeyBetween(position, before);
  }
  return keys;
}
