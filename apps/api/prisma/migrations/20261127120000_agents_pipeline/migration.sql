-- CreateEnum
CREATE TYPE "RiskLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "GovernanceDecision" AS ENUM ('APPROVED', 'APPROVED_WITH_REMEDIATION', 'REJECTED');

-- CreateEnum
CREATE TYPE "DraftStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "EvidenceIntegrity" AS ENUM ('VALID', 'INVALID', 'INCOMPLETE');

-- CreateEnum
CREATE TYPE "HandoverStatus" AS ENUM ('READY', 'INCOMPLETE', 'EXCEPTION');

-- AlterTable
ALTER TABLE "LearnerContext" ADD COLUMN     "lockedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ExperienceDraft" (
    "id" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "stepId" TEXT,
    "title" TEXT NOT NULL,
    "topic" TEXT NOT NULL DEFAULT '',
    "speakerIds" TEXT[],
    "segments" JSONB NOT NULL DEFAULT '[]',
    "validation" JSONB NOT NULL DEFAULT '{}',
    "status" "DraftStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "createdById" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "comment" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExperienceDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GovernanceReview" (
    "id" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "risk" "RiskLevel" NOT NULL,
    "decision" "GovernanceDecision" NOT NULL,
    "remediation" JSONB NOT NULL DEFAULT '[]',
    "approvedById" TEXT,
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GovernanceReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModuleVersion" (
    "id" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "manifest" JSONB NOT NULL,
    "manifestHash" TEXT NOT NULL,
    "risk" "RiskLevel" NOT NULL,
    "decision" "GovernanceDecision" NOT NULL,
    "governanceReviewId" TEXT,
    "baseline" BOOLEAN NOT NULL DEFAULT false,
    "publishedById" TEXT,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModuleVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SessionEvidence" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "moduleVersion" INTEGER NOT NULL,
    "manifestHash" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "stepType" "StepType" NOT NULL,
    "transcript" TEXT NOT NULL DEFAULT '',
    "expressions" JSONB NOT NULL DEFAULT '[]',
    "checkpoint" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SessionEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Completion" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "integrity" "EvidenceIntegrity" NOT NULL,
    "status" "HandoverStatus" NOT NULL,
    "reasons" TEXT[],
    "certificateSerial" TEXT,
    "evidenceDigest" TEXT,
    "pointers" JSONB NOT NULL DEFAULT '{}',
    "evidenceCount" INTEGER NOT NULL DEFAULT 0,
    "issuedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Completion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExperienceDraft_status_createdAt_idx" ON "ExperienceDraft"("status", "createdAt");

-- CreateIndex
CREATE INDEX "GovernanceReview_moduleId_version_idx" ON "GovernanceReview"("moduleId", "version");

-- CreateIndex
CREATE INDEX "ModuleVersion_manifestHash_idx" ON "ModuleVersion"("manifestHash");

-- CreateIndex
CREATE UNIQUE INDEX "ModuleVersion_moduleId_version_key" ON "ModuleVersion"("moduleId", "version");

-- CreateIndex
CREATE INDEX "SessionEvidence_userId_moduleId_idx" ON "SessionEvidence"("userId", "moduleId");

-- CreateIndex
CREATE INDEX "SessionEvidence_moduleId_createdAt_idx" ON "SessionEvidence"("moduleId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SessionEvidence_userId_stepId_manifestHash_key" ON "SessionEvidence"("userId", "stepId", "manifestHash");

-- CreateIndex
CREATE UNIQUE INDEX "Completion_userId_key" ON "Completion"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Completion_certificateSerial_key" ON "Completion"("certificateSerial");

-- CreateIndex
CREATE INDEX "Completion_status_idx" ON "Completion"("status");

-- AddForeignKey
ALTER TABLE "SessionEvidence" ADD CONSTRAINT "SessionEvidence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Completion" ADD CONSTRAINT "Completion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The version registry is immutable: rows can be added, never changed or removed.
CREATE OR REPLACE FUNCTION module_version_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ModuleVersion rows are immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER module_version_no_update_delete
  BEFORE UPDATE OR DELETE ON "ModuleVersion"
  FOR EACH ROW EXECUTE FUNCTION module_version_immutable();
