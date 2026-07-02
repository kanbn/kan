ALTER TABLE "workspace_members" ALTER COLUMN "role" SET DATA TYPE varchar(32) USING "role"::text;--> statement-breakpoint
DROP TYPE "public"."role";