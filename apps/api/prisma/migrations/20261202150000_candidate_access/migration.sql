-- Candidate access set by HR (spec v1.17): attend the induction session, use the policy
-- chatbot, and take the modules in any order. Defaults keep every existing candidate as before.
ALTER TABLE "User" ADD COLUMN "inductionAccess" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "policyChatAccess" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "modulesUnlocked" BOOLEAN NOT NULL DEFAULT false;
