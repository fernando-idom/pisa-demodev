CREATE TABLE "legal_representatives" (
    "id" TEXT NOT NULL,
    "representative_name" TEXT NOT NULL,
    "role_title" TEXT NOT NULL,
    "seal_code" TEXT NOT NULL DEFAULT '',
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_representatives_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "sap_centers" ADD COLUMN "representative_id" TEXT;

CREATE INDEX "sap_centers_representative_id_idx" ON "sap_centers"("representative_id");

ALTER TABLE "sap_centers"
ADD CONSTRAINT "sap_centers_representative_id_fkey"
FOREIGN KEY ("representative_id") REFERENCES "legal_representatives"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "legal_representatives" ("id", "representative_name", "role_title", "seal_code", "updated_at")
SELECT DISTINCT ON ("representative_name")
    "id",
    "representative_name",
    "role_title",
    "seal_code",
    "updated_at"
FROM "shift_representatives"
WHERE "is_active" = true
ORDER BY "representative_name", "updated_at" DESC
ON CONFLICT ("id") DO NOTHING;

UPDATE "sap_centers" sc
SET "representative_id" = lr."id"
FROM (
    SELECT DISTINCT ON (sr."center_code")
        sr."center_code",
        sr."representative_name"
    FROM "shift_representatives" sr
    WHERE sr."is_active" = true
    ORDER BY sr."center_code", sr."updated_at" DESC
) active_sr
JOIN "legal_representatives" lr ON lr."representative_name" = active_sr."representative_name"
WHERE sc."code" = active_sr."center_code"
  AND sc."representative_id" IS NULL;

DROP TABLE IF EXISTS "shift_representatives";
