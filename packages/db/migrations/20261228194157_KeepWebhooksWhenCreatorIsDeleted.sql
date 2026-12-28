ALTER TABLE "workspace_webhooks" DROP CONSTRAINT "workspace_webhooks_createdBy_user_id_fk";
--> statement-breakpoint
ALTER TABLE "workspace_webhooks" ALTER COLUMN "createdBy" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_webhooks" ADD CONSTRAINT "workspace_webhooks_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;