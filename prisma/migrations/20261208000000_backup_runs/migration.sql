-- Sauvegardes automatiques (lot A, 8 décembre 2026). Additive : un type d'e-mail, deux enums et une table nouveaux ; aucune donnée existante n'est modifiée.

ALTER TYPE "EmailType" ADD VALUE 'BACKUP_ALERT_SELLER';
ALTER TYPE "EmailType" ADD VALUE 'FEEDBACK_ALERT_SELLER';

CREATE TYPE "BackupRunStatus" AS ENUM ('OK', 'INCOMPLETE', 'EMAIL_FAILED', 'FAILED');
CREATE TYPE "BackupTrigger" AS ENUM ('CRON', 'MANUAL');

CREATE TABLE "BackupRun" (
    "id" TEXT NOT NULL,
    "trigger" "BackupTrigger" NOT NULL,
    "status" "BackupRunStatus" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bytes" INTEGER NOT NULL DEFAULT 0,
    "counts" JSONB,
    "errorCode" TEXT,
    "emailsSent" INTEGER NOT NULL DEFAULT 0,
    "adminUserId" TEXT,

    CONSTRAINT "BackupRun_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BackupRun_finishedAt_idx" ON "BackupRun"("finishedAt");
CREATE INDEX "BackupRun_status_finishedAt_idx" ON "BackupRun"("status", "finishedAt");
