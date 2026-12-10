-- Retours clients (lot B, 8 décembre 2026). Additive : deux enums et une table nouveaux ; aucune donnée existante n'est modifiée.

CREATE TYPE "FeedbackTopic" AS ENUM ('SITE_DESIGN', 'SITE_SPEED', 'PRODUCTS', 'PRICES', 'ORDERING', 'PAYMENT', 'DELIVERY', 'SERVICE', 'OTHER');
CREATE TYPE "FeedbackStatus" AS ENUM ('NEW', 'SEEN', 'TREATED');

CREATE TABLE "Feedback" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "siteRating" INTEGER NOT NULL,
    "serviceRating" INTEGER,
    "topics" "FeedbackTopic"[],
    "message" TEXT,
    "wantsReply" BOOLEAN NOT NULL DEFAULT false,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "contactPurgedAt" TIMESTAMP(3),
    "publishConsent" BOOLEAN NOT NULL DEFAULT false,
    "firstName" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "orderId" TEXT,
    "customerId" TEXT,
    "status" "FeedbackStatus" NOT NULL DEFAULT 'NEW',
    "treatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Feedback_idempotencyKey_key" ON "Feedback"("idempotencyKey");
CREATE INDEX "Feedback_status_createdAt_idx" ON "Feedback"("status", "createdAt");
CREATE INDEX "Feedback_isPublished_publishConsent_createdAt_idx" ON "Feedback"("isPublished", "publishConsent", "createdAt");
CREATE INDEX "Feedback_createdAt_idx" ON "Feedback"("createdAt");
CREATE INDEX "Feedback_customerId_idx" ON "Feedback"("customerId");
CREATE INDEX "Feedback_orderId_idx" ON "Feedback"("orderId");

ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
