-- CreateEnum
CREATE TYPE "IdeaStage" AS ENUM ('HAS_ABSTRACT', 'HAS_IDEA', 'NEEDS_IDEA');

-- AlterEnum
ALTER TYPE "ReferralSource" ADD VALUE 'CLIENT_FORM';

-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "formKey" TEXT,
ADD COLUMN     "ideaStage" "IdeaStage",
ADD COLUMN     "neededBy" DATE;

-- AlterTable
ALTER TABLE "Document" ALTER COLUMN "uploadedById" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Lead_formKey_key" ON "Lead"("formKey");

