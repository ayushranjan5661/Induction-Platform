-- DropIndex
DROP INDEX "Completion_certificateSerial_key";

-- AlterTable
ALTER TABLE "Completion" DROP COLUMN "certificateSerial",
DROP COLUMN "issuedAt";

