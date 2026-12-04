-- Classement du mini-jeu « Cosmetic Smash » : joueurs (pseudo) et parties.
-- Rien n'est supprimé ni modifié : un type et deux tables nouvelles. Aucune donnée existante n'est touchée.

CREATE TYPE "GameSessionStatus" AS ENUM ('STARTED', 'VALID', 'REJECTED');

CREATE TABLE "GamePlayer" (
    "id" TEXT NOT NULL,
    "pseudo" TEXT NOT NULL,
    "pseudoKey" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "gamesCount" INTEGER NOT NULL DEFAULT 0,
    "bestSeconds" INTEGER NOT NULL DEFAULT 0,
    "bestScore" INTEGER NOT NULL DEFAULT 0,
    "bestAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GamePlayer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GameSession" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "status" "GameSessionStatus" NOT NULL DEFAULT 'STARTED',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "durationMs" INTEGER,
    "durationSeconds" INTEGER,
    "score" INTEGER,
    "smashed" INTEGER,
    "trapsHit" INTEGER,
    "bestStreak" INTEGER,
    "rejectReason" TEXT,

    CONSTRAINT "GameSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GamePlayer_pseudoKey_key" ON "GamePlayer"("pseudoKey");
CREATE UNIQUE INDEX "GamePlayer_tokenHash_key" ON "GamePlayer"("tokenHash");
CREATE INDEX "GamePlayer_hidden_bestSeconds_bestScore_bestAt_idx" ON "GamePlayer"("hidden", "bestSeconds", "bestScore", "bestAt");
CREATE INDEX "GamePlayer_lastSeenAt_idx" ON "GamePlayer"("lastSeenAt");
CREATE INDEX "GameSession_playerId_startedAt_idx" ON "GameSession"("playerId", "startedAt");
CREATE INDEX "GameSession_status_startedAt_idx" ON "GameSession"("status", "startedAt");

ALTER TABLE "GameSession" ADD CONSTRAINT "GameSession_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "GamePlayer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
