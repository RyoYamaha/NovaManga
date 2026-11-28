ALTER TABLE "Publisher"
ADD COLUMN "verificationDocumentPreviewUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
