-- Keys in fractional-indexing's format: "d" plus four base62 digits, in the existing index order.
WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "listId" ORDER BY "index", id) - 1 AS n
  FROM "card"
), digits AS (
  SELECT '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'::text AS d
)
UPDATE "card" c
SET "position" = 'd'
  || substr(d, ((o.n / 238328) % 62)::int + 1, 1)
  || substr(d, ((o.n / 3844) % 62)::int + 1, 1)
  || substr(d, ((o.n / 62) % 62)::int + 1, 1)
  || substr(d, (o.n % 62)::int + 1, 1)
FROM ordered o, digits
WHERE c.id = o.id AND c."position" IS NULL;
