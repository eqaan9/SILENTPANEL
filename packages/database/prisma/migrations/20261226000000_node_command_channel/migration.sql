-- CreateTable
CREATE TABLE "NodeCommand" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "httpStatus" INTEGER,
    "response" TEXT,
    "encoding" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "NodeCommand_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NodeCommand_nodeId_status_createdAt_idx" ON "NodeCommand"("nodeId", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "NodeCommand" ADD CONSTRAINT "NodeCommand_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "Node"("id") ON DELETE CASCADE ON UPDATE CASCADE;
