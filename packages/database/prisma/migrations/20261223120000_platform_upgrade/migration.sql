-- Node capacity + allocation metadata + server settings/metrics + platform tables
ALTER TABLE "Node" ADD COLUMN "cpuCores" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "Node" ADD COLUMN "memoryMb" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Node" ADD COLUMN "diskMb" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Allocation" ADD COLUMN "alias" TEXT;
ALTER TABLE "Allocation" ADD COLUMN "primary" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Server" ADD COLUMN "primaryAllocationId" TEXT;
ALTER TABLE "Server" ADD COLUMN "settings" JSONB;
ALTER TABLE "Server" ADD COLUMN "lastStateChange" TIMESTAMP(3);

CREATE TABLE "SystemSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "PasswordResetToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PasswordResetToken_userId_idx" ON "PasswordResetToken"("userId");

CREATE TABLE "Invitation" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "invitedBy" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Invitation_email_idx" ON "Invitation"("email");

CREATE TABLE "ServerSubuser" (
    "id" TEXT NOT NULL,
    "serverId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "permissions" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ServerSubuser_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ServerSubuser_serverId_userId_key" ON "ServerSubuser"("serverId", "userId");
CREATE INDEX "ServerSubuser_userId_idx" ON "ServerSubuser"("userId");
ALTER TABLE "ServerSubuser" ADD CONSTRAINT "ServerSubuser_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "Server"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ServerMetric" (
    "id" TEXT NOT NULL,
    "serverId" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "cpuPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "memoryUsedMb" INTEGER NOT NULL DEFAULT 0,
    "memoryLimitMb" INTEGER NOT NULL DEFAULT 0,
    "diskUsedMb" INTEGER NOT NULL DEFAULT 0,
    "networkRx" BIGINT NOT NULL DEFAULT 0,
    "networkTx" BIGINT NOT NULL DEFAULT 0,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ServerMetric_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ServerMetric_serverId_recordedAt_idx" ON "ServerMetric"("serverId", "recordedAt");
ALTER TABLE "ServerMetric" ADD CONSTRAINT "ServerMetric_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "Server"("id") ON DELETE CASCADE ON UPDATE CASCADE;
