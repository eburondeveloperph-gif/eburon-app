PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS "Org" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL UNIQUE,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "User" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "orgId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "displayName" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "User_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "User_orgId_email_key" ON "User"("orgId", "email");
CREATE INDEX IF NOT EXISTS "User_orgId_idx" ON "User"("orgId");

CREATE TABLE IF NOT EXISTS "VoiceCatalog" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "label" TEXT NOT NULL,
  "locale" TEXT NOT NULL,
  "upstreamProvider" TEXT NOT NULL,
  "upstreamVoiceId" TEXT NOT NULL,
  "previewSampleUrl" TEXT,
  "isApproved" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Agent" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "orgId" TEXT NOT NULL,
  "createdById" TEXT,
  "name" TEXT NOT NULL,
  "intro" TEXT NOT NULL,
  "systemPrompt" TEXT NOT NULL,
  "voiceId" TEXT NOT NULL,
  "vapiAssistantId" TEXT UNIQUE,
  "status" TEXT NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft', 'deployed')),
  "isLocked" BOOLEAN NOT NULL DEFAULT false,
  "deployedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Agent_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Agent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Agent_voiceId_fkey" FOREIGN KEY ("voiceId") REFERENCES "VoiceCatalog" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "Agent_orgId_status_idx" ON "Agent"("orgId", "status");
CREATE INDEX IF NOT EXISTS "Agent_orgId_updatedAt_idx" ON "Agent"("orgId", "updatedAt");

CREATE TABLE IF NOT EXISTS "CallLog" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "orgId" TEXT NOT NULL,
  "agentId" TEXT,
  "vapiCallId" TEXT NOT NULL UNIQUE,
  "fromNumber" TEXT,
  "toNumber" TEXT,
  "startedAt" DATETIME,
  "endedAt" DATETIME,
  "durationSeconds" INTEGER,
  "costUsd" REAL,
  "status" TEXT NOT NULL,
  "direction" TEXT,
  "transcript" JSON,
  "recordingUrl" TEXT,
  "metadata" JSON,
  "source" TEXT NOT NULL DEFAULT 'sync' CHECK ("source" IN ('preview', 'production', 'sync')),
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CallLog_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CallLog_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "CallLog_orgId_startedAt_idx" ON "CallLog"("orgId", "startedAt");
CREATE INDEX IF NOT EXISTS "CallLog_orgId_status_idx" ON "CallLog"("orgId", "status");
CREATE INDEX IF NOT EXISTS "CallLog_orgId_agentId_idx" ON "CallLog"("orgId", "agentId");

CREATE TABLE IF NOT EXISTS "Contact" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "orgId" TEXT NOT NULL,
  "fullName" TEXT NOT NULL,
  "phoneNumber" TEXT NOT NULL,
  "email" TEXT,
  "tags" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Contact_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Contact_orgId_phoneNumber_key" ON "Contact"("orgId", "phoneNumber");
CREATE INDEX IF NOT EXISTS "Contact_orgId_fullName_idx" ON "Contact"("orgId", "fullName");

CREATE TABLE IF NOT EXISTS "BillingLedger" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "orgId" TEXT NOT NULL,
  "entryType" TEXT NOT NULL CHECK ("entryType" IN ('credit', 'usage', 'number_purchase', 'adjustment')),
  "amountCents" INTEGER NOT NULL,
  "description" TEXT NOT NULL,
  "referenceId" TEXT,
  "metadata" JSON,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BillingLedger_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "BillingLedger_orgId_createdAt_idx" ON "BillingLedger"("orgId", "createdAt");

CREATE TABLE IF NOT EXISTS "PhoneNumber" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "orgId" TEXT NOT NULL,
  "displayNumber" TEXT NOT NULL,
  "vapiPhoneNumberId" TEXT UNIQUE,
  "assignedAgentId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'active', 'suspended', 'released')),
  "monthlyPriceCents" INTEGER NOT NULL DEFAULT 1500,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PhoneNumber_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PhoneNumber_assignedAgentId_fkey" FOREIGN KEY ("assignedAgentId") REFERENCES "Agent" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "PhoneNumber_orgId_displayNumber_key" ON "PhoneNumber"("orgId", "displayNumber");
CREATE INDEX IF NOT EXISTS "PhoneNumber_orgId_status_idx" ON "PhoneNumber"("orgId", "status");

CREATE TABLE IF NOT EXISTS "PreviewSession" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "orgId" TEXT NOT NULL,
  "agentId" TEXT NOT NULL,
  "userId" TEXT,
  "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" DATETIME,
  "status" TEXT NOT NULL,
  "transcript" JSON,
  CONSTRAINT "PreviewSession_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PreviewSession_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PreviewSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "PreviewSession_orgId_agentId_startedAt_idx" ON "PreviewSession"("orgId", "agentId", "startedAt");

CREATE TABLE IF NOT EXISTS "GatewayAuditLog" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "orgId" TEXT NOT NULL,
  "userId" TEXT,
  "requestType" TEXT NOT NULL,
  "resourceId" TEXT,
  "method" TEXT NOT NULL,
  "path" TEXT NOT NULL,
  "statusCode" INTEGER NOT NULL,
  "success" BOOLEAN NOT NULL,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GatewayAuditLog_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GatewayAuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "GatewayAuditLog_orgId_createdAt_idx" ON "GatewayAuditLog"("orgId", "createdAt");
CREATE INDEX IF NOT EXISTS "GatewayAuditLog_orgId_userId_createdAt_idx" ON "GatewayAuditLog"("orgId", "userId", "createdAt");
CREATE INDEX IF NOT EXISTS "GatewayAuditLog_orgId_requestType_createdAt_idx" ON "GatewayAuditLog"("orgId", "requestType", "createdAt");
