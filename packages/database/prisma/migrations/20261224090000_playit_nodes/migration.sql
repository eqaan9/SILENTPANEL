-- Per-node PlayIt agent state and verified tunnel associations.
CREATE TABLE "PlayitAgent" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'playit',
    "status" TEXT NOT NULL DEFAULT 'not_configured',
    "secretEncrypted" TEXT,
    "containerName" TEXT NOT NULL DEFAULT 'silentpanel-playit',
    "method" TEXT NOT NULL DEFAULT 'docker',
    "providerReachable" BOOLEAN,
    "tunnelCount" INTEGER,
    "lastCheckAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlayitAgent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlayitAgent_nodeId_key" ON "PlayitAgent"("nodeId");
ALTER TABLE "PlayitAgent" ADD CONSTRAINT "PlayitAgent_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "Node"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Tunnel" ADD COLUMN "agentId" TEXT;
ALTER TABLE "Tunnel" ADD COLUMN "name" TEXT;
ALTER TABLE "Tunnel" ADD COLUMN "protocol" TEXT NOT NULL DEFAULT 'tcp';
ALTER TABLE "Tunnel" ADD COLUMN "edition" TEXT NOT NULL DEFAULT 'java';
ALTER TABLE "Tunnel" ADD COLUMN "tunnelOnline" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Tunnel" ADD COLUMN "serverReachable" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Tunnel" ADD COLUMN "verified" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Tunnel" ADD COLUMN "lastCheckAt" TIMESTAMP(3);
ALTER TABLE "Tunnel" ADD COLUMN "lastError" TEXT;
ALTER TABLE "Tunnel" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "Tunnel_agentId_idx" ON "Tunnel"("agentId");
ALTER TABLE "Tunnel" ADD CONSTRAINT "Tunnel_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "PlayitAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Tunnel" ADD CONSTRAINT "Tunnel_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "Server"("id") ON DELETE CASCADE ON UPDATE CASCADE;
