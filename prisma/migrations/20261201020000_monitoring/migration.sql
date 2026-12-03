-- Lot 4 : surveillance des services (Neon, Cloudinary, Vercel, Resend) dans /admin/infrastructure.
-- Rien n'est supprimé ni modifié : deux types, deux tables, une valeur ajoutée au type des e-mails automatiques.

CREATE TYPE "ServiceName" AS ENUM ('NEON', 'CLOUDINARY', 'VERCEL', 'RESEND');
CREATE TYPE "UsageSource" AS ENUM ('API', 'DATABASE', 'LOCAL_COUNT', 'MANUAL');

CREATE TABLE "ServiceUsageSnapshot" (
    "id" TEXT NOT NULL,
    "service" "ServiceName" NOT NULL,
    "metric" TEXT NOT NULL,
    "used" DOUBLE PRECISION NOT NULL,
    "limit" DOUBLE PRECISION,
    "unit" TEXT NOT NULL,
    "source" "UsageSource" NOT NULL,
    "takenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceUsageSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ServiceUsageSnapshot_service_metric_takenAt_idx" ON "ServiceUsageSnapshot"("service", "metric", "takenAt");

CREATE TABLE "ServiceAlert" (
    "id" TEXT NOT NULL,
    "service" "ServiceName" NOT NULL,
    "metric" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceAlert_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ServiceAlert_dedupeKey_key" ON "ServiceAlert"("dedupeKey");

-- Dernière instruction : la nouvelle valeur ne peut pas être utilisée dans cette même migration.
ALTER TYPE "EmailType" ADD VALUE 'MONITOR_ALERT';
