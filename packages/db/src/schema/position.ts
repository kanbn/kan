import { customType } from "drizzle-orm/pg-core";

// Fractional-indexing keys only sort correctly byte by byte, so never by locale.
export const positionKey = customType<{ data: string }>({
  dataType: () => 'text COLLATE "C"',
});
