ALTER TABLE "shift_representatives" ADD COLUMN "id" TEXT;
UPDATE "shift_representatives" SET "id" = 'shift-' || lower("shift_code") || '-1' WHERE "id" IS NULL;
ALTER TABLE "shift_representatives" ALTER COLUMN "id" SET NOT NULL;
ALTER TABLE "shift_representatives" DROP CONSTRAINT "shift_representatives_pkey";
ALTER TABLE "shift_representatives" ADD CONSTRAINT "shift_representatives_pkey" PRIMARY KEY ("id");
CREATE INDEX "shift_representatives_shift_code_idx" ON "shift_representatives"("shift_code");
UPDATE "shift_representatives" SET "is_active" = true;
ALTER TABLE "shift_representatives" DROP COLUMN IF EXISTS "notary_power";
