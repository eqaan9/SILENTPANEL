-- CreateTable
CREATE TABLE "InstalledModpack" (
    "id" TEXT NOT NULL,
    "serverId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "installedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InstalledModpack_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InstalledModpack_serverId_idx" ON "InstalledModpack"("serverId");

-- AddForeignKey
ALTER TABLE "InstalledModpack" ADD CONSTRAINT "InstalledModpack_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "Server"("id") ON DELETE CASCADE ON UPDATE CASCADE;
