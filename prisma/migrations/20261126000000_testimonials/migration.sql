-- Témoignages : captures d'écran de retours clients, envoyées depuis le back-office (Cloudinary) et affichées en slide sur la landing.
CREATE TABLE "Testimonial" (
    "id" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "imagePublicId" TEXT NOT NULL,
    "alt" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Testimonial_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Testimonial_imagePublicId_key" ON "Testimonial"("imagePublicId");

CREATE INDEX "Testimonial_isPublished_position_idx" ON "Testimonial"("isPublished", "position");
