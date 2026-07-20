CREATE TABLE IF NOT EXISTS "pending_teams_conversation" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"aadObjectId" varchar(255) NOT NULL,
	"tenantId" varchar(255),
	"serviceUrl" varchar(2048),
	"conversationReference" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp,
	CONSTRAINT "pending_teams_conversation_aadObjectId_unique" UNIQUE("aadObjectId")
);
--> statement-breakpoint
ALTER TABLE "pending_teams_conversation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pending_teams_conversation_aad_idx" ON "pending_teams_conversation" USING btree ("aadObjectId");