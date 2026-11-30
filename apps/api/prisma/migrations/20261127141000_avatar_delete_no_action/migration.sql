-- DropForeignKey
ALTER TABLE "BusinessUnit" DROP CONSTRAINT "BusinessUnit_representativeAvatarId_fkey";

-- DropForeignKey
ALTER TABLE "Step" DROP CONSTRAINT "Step_avatarId_fkey";

-- AddForeignKey
ALTER TABLE "BusinessUnit" ADD CONSTRAINT "BusinessUnit_representativeAvatarId_fkey" FOREIGN KEY ("representativeAvatarId") REFERENCES "Avatar"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Step" ADD CONSTRAINT "Step_avatarId_fkey" FOREIGN KEY ("avatarId") REFERENCES "Avatar"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

