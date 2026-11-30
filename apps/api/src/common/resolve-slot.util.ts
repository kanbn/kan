import { BadRequestException } from "@nestjs/common";

import type { Slot } from "@kan/db/repository/position";

/**
 * Turns an index or an after/before anchor into a repo slot. `findSibling`
 * returns the anchor's id when it is another row in the same ordering.
 */
export async function resolveSlot(
  input: { index?: number; after?: string; before?: string },
  names: { after: string; before: string; sibling: string },
  findSibling: (publicId: string) => Promise<number | undefined>,
): Promise<Slot | undefined> {
  const given = [input.index, input.after, input.before].filter(
    (value) => value !== undefined,
  );
  if (!given.length) return undefined;
  if (given.length > 1)
    throw new BadRequestException(
      `Pass only one of index, ${names.after} or ${names.before}`,
    );

  const anchor = input.after ?? input.before;
  if (!anchor) return { index: input.index };

  const id = await findSibling(anchor);
  if (id === undefined)
    throw new BadRequestException(`${anchor} must be another ${names.sibling}`);

  return input.after ? { afterId: id } : { beforeId: id };
}
