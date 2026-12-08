-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alternate_addresses" (
    "id" TEXT NOT NULL,
    "sap_client_id" TEXT NOT NULL,
    "hospital_name" TEXT NOT NULL,
    "sap_address_ref" TEXT NOT NULL DEFAULT '',
    "override_address" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "alternate_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_representatives" (
    "shift_code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "schedule" TEXT NOT NULL,
    "representative_name" TEXT NOT NULL,
    "role_title" TEXT NOT NULL,
    "notary_power" TEXT NOT NULL DEFAULT '',
    "seal_code" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shift_representatives_pkey" PRIMARY KEY ("shift_code")
);

-- CreateTable
CREATE TABLE "print_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "delivery_numbers" TEXT NOT NULL,
    "client_types" TEXT NOT NULL,
    "templates_used" TEXT NOT NULL,
    "pdf_sha256" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'GENERATED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "print_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_remissions" (
    "delivery_number" TEXT NOT NULL,
    "remission_number" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_remissions_pkey" PRIMARY KEY ("delivery_number")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "alternate_addresses_sap_client_id_key" ON "alternate_addresses"("sap_client_id");

-- CreateIndex
CREATE INDEX "print_logs_created_at_idx" ON "print_logs"("created_at");

-- AddForeignKey
ALTER TABLE "print_logs" ADD CONSTRAINT "print_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
