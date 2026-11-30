-- Keys in fractional-indexing's format: "d" plus four base62 digits, in the existing index order.
WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "boardId" ORDER BY "index", id) - 1 AS n
  FROM "list"
), digits AS (
  SELECT '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'::text AS d
)
UPDATE "list" x
SET "position" = 'd'
  || substr(d, ((o.n / 238328) % 62)::int + 1, 1)
  || substr(d, ((o.n / 3844) % 62)::int + 1, 1)
  || substr(d, ((o.n / 62) % 62)::int + 1, 1)
  || substr(d, (o.n % 62)::int + 1, 1)
FROM ordered o, digits
WHERE x.id = o.id AND x."position" IS NULL;
--> statement-breakpoint
WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "cardId" ORDER BY "index", id) - 1 AS n
  FROM "card_checklist"
), digits AS (
  SELECT '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'::text AS d
)
UPDATE "card_checklist" x
SET "position" = 'd'
  || substr(d, ((o.n / 238328) % 62)::int + 1, 1)
  || substr(d, ((o.n / 3844) % 62)::int + 1, 1)
  || substr(d, ((o.n / 62) % 62)::int + 1, 1)
  || substr(d, (o.n % 62)::int + 1, 1)
FROM ordered o, digits
WHERE x.id = o.id AND x."position" IS NULL;
--> statement-breakpoint
WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "checklistId" ORDER BY "index", id) - 1 AS n
  FROM "card_checklist_item"
), digits AS (
  SELECT '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'::text AS d
)
UPDATE "card_checklist_item" x
SET "position" = 'd'
  || substr(d, ((o.n / 238328) % 62)::int + 1, 1)
  || substr(d, ((o.n / 3844) % 62)::int + 1, 1)
  || substr(d, ((o.n / 62) % 62)::int + 1, 1)
  || substr(d, (o.n % 62)::int + 1, 1)
FROM ordered o, digits
WHERE x.id = o.id AND x."position" IS NULL;
