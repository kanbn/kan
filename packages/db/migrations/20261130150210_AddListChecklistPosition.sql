ALTER TABLE "card_checklist_item" ALTER COLUMN "index" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "card_checklist" ALTER COLUMN "index" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "list" ALTER COLUMN "index" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "card_checklist_item" ADD COLUMN "position" text COLLATE "C";--> statement-breakpoint
ALTER TABLE "card_checklist" ADD COLUMN "position" text COLLATE "C";--> statement-breakpoint
ALTER TABLE "list" ADD COLUMN "position" text COLLATE "C";--> statement-breakpoint
CREATE INDEX "card_checklist_item_checklist_position_idx" ON "card_checklist_item" USING btree ("checklistId","position") WHERE "card_checklist_item"."deletedAt" is null;--> statement-breakpoint
CREATE INDEX "card_checklist_card_position_idx" ON "card_checklist" USING btree ("cardId","position") WHERE "card_checklist"."deletedAt" is null;--> statement-breakpoint
CREATE INDEX "list_board_position_idx" ON "list" USING btree ("boardId","position") WHERE "list"."deletedAt" is null;