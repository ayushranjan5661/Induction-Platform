-- CreateEnum
CREATE TYPE "Eligibility" AS ENUM ('ELIGIBLE', 'INELIGIBLE', 'PENDING');

-- CreateEnum
CREATE TYPE "RunOutcome" AS ENUM ('SUCCESS', 'FAILURE', 'BLOCKED', 'SKIPPED');

-- AlterTable
ALTER TABLE "BusinessUnit" ADD COLUMN     "representativeAvatarId" TEXT;

-- CreateTable
CREATE TABLE "LearnerContext" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "enrollmentEventId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "inputHash" TEXT NOT NULL,
    "eligibility" "Eligibility" NOT NULL,
    "reasons" TEXT[],
    "context" JSONB NOT NULL DEFAULT '{}',
    "moduleIds" TEXT[],
    "routes" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearnerContext_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentControl" (
    "agentId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "maxRunsPerMinute" INTEGER NOT NULL DEFAULT 60,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentControl_pkey" PRIMARY KEY ("agentId")
);

-- CreateTable
CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL,
    "stsVersion" TEXT NOT NULL DEFAULT '1.0',
    "process" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "telemetryClass" TEXT NOT NULL,
    "dataClassification" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "outcome" "RunOutcome" NOT NULL,
    "hitlRequired" BOOLEAN NOT NULL DEFAULT false,
    "hitlTier" INTEGER,
    "policyIds" TEXT[],
    "errorCode" TEXT,
    "durationMs" INTEGER NOT NULL,
    "correlationId" TEXT NOT NULL,
    "subjectUserId" TEXT,
    "details" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LearnerContext_userId_key" ON "LearnerContext"("userId");

-- CreateIndex
CREATE INDEX "LearnerContext_eligibility_idx" ON "LearnerContext"("eligibility");

-- CreateIndex
CREATE UNIQUE INDEX "LearnerContext_enrollmentEventId_employeeId_key" ON "LearnerContext"("enrollmentEventId", "employeeId");

-- CreateIndex
CREATE INDEX "AgentRun_agentId_createdAt_idx" ON "AgentRun"("agentId", "createdAt");

-- CreateIndex
CREATE INDEX "AgentRun_correlationId_idx" ON "AgentRun"("correlationId");

-- CreateIndex
CREATE INDEX "AgentRun_createdAt_idx" ON "AgentRun"("createdAt");

-- AddForeignKey
ALTER TABLE "BusinessUnit" ADD CONSTRAINT "BusinessUnit_representativeAvatarId_fkey" FOREIGN KEY ("representativeAvatarId") REFERENCES "Avatar"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerContext" ADD CONSTRAINT "LearnerContext_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

