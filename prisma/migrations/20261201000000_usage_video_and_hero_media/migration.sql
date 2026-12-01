-- Vidéo d'utilisation d'un produit (soin, duo, gamme complète) et médias du héro modifiables depuis l'admin.
-- Rien n'est supprimé ni modifié : deux colonnes facultatives, un type, une table.

ALTER TABLE "Product" ADD COLUMN "usageVideoUrl" TEXT;
ALTER TABLE "Product" ADD COLUMN "usageVideoPublicId" TEXT;

CREATE TYPE "HeroMediaKind" AS ENUM ('IMAGE', 'VIDEO');

CREATE TABLE "HeroMedia" (
    "id" TEXT NOT NULL,
    "kind" "HeroMediaKind" NOT NULL,
    "url" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "alt" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "startsOn" TIMESTAMP(3),
    "endsOn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HeroMedia_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "HeroMedia_publicId_key" ON "HeroMedia"("publicId");
CREATE INDEX "HeroMedia_isActive_createdAt_idx" ON "HeroMedia"("isActive", "createdAt");
