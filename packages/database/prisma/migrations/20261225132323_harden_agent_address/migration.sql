-- AlterTable
ALTER TABLE "Node" ADD COLUMN     "agentAddressSuspect" BOOLEAN NOT NULL DEFAULT false;

-- Backfill: copy IP-like public addresses into the agent communication field.
UPDATE "Node"
SET "privateAddress" = "publicAddress"
WHERE "privateAddress" IS NULL
  AND "publicAddress" ~ '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$';

-- Flag nodes whose stored agent address looks like an FQDN rather than an IP.
UPDATE "Node"
SET "agentAddressSuspect" = true
WHERE COALESCE("privateAddress", "publicAddress") IS NOT NULL
  AND COALESCE("privateAddress", "publicAddress") !~ '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$';
