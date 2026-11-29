ALTER TABLE "card" ALTER COLUMN "index" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "position" text COLLATE "C";--> statement-breakpoint
CREATE INDEX "card_list_position_idx" ON "card" USING btree ("listId","position") WHERE "card"."deletedAt" is null and "card"."archivedAt" is null;