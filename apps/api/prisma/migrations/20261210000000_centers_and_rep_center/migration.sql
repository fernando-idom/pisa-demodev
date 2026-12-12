CREATE TABLE "sap_centers" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "society_name" TEXT NOT NULL,
    "erp_system" TEXT NOT NULL DEFAULT '',
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sap_centers_pkey" PRIMARY KEY ("code")
);

INSERT INTO "sap_centers" ("code", "name", "society_name", "erp_system", "updated_at")
SELECT 'DN16', 'Almacén General PISA Texcoco', 'PISA', 'ECC', CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "shift_representatives")
ON CONFLICT ("code") DO NOTHING;

ALTER TABLE "shift_representatives" ADD COLUMN "center_code" TEXT NOT NULL DEFAULT 'DN16';

DROP INDEX IF EXISTS "shift_representatives_shift_code_idx";
CREATE INDEX "shift_representatives_center_code_shift_code_idx" ON "shift_representatives"("center_code", "shift_code");

ALTER TABLE "shift_representatives"
ADD CONSTRAINT "shift_representatives_center_code_fkey"
FOREIGN KEY ("center_code") REFERENCES "sap_centers"("code") ON DELETE CASCADE ON UPDATE CASCADE;
