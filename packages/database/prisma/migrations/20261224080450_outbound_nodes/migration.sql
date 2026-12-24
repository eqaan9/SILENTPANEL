-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NodeStatus" ADD VALUE 'pending';
ALTER TYPE "NodeStatus" ADD VALUE 'reconnecting';

-- AlterTable
ALTER TABLE "Node" ADD COLUMN     "connectionMode" TEXT NOT NULL DEFAULT 'outbound',
ADD COLUMN     "description" TEXT,
ALTER COLUMN "publicAddress" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Tunnel" ALTER COLUMN "provider" SET DEFAULT 'playit';
