-- PS5 Sticker Gewinnspiel («Sticker sammeln & PS5 freischalten»)
-- Safe idempotent DDL (does not touch existing orders/coupons columns).

CREATE TABLE IF NOT EXISTS "promo_campaigns" (
  "id" text PRIMARY KEY NOT NULL,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "is_active" boolean DEFAULT false NOT NULL,
  "show_in_modal" boolean DEFAULT true NOT NULL,
  "starts_at" timestamp with time zone NOT NULL,
  "collect_ends_at" timestamp with time zone NOT NULL,
  "completion_cutoff_at" timestamp with time zone NOT NULL,
  "draw_at" timestamp with time zone NOT NULL,
  "ps5_unlock_tickets" integer DEFAULT 15 NOT NULL,
  "prize_title" text DEFAULT 'Sony PlayStation 5 Digital Edition (Slim)' NOT NULL,
  "fallback_voucher_count" integer DEFAULT 4 NOT NULL,
  "fallback_voucher_amount_eur" double precision DEFAULT 25 NOT NULL,
  "fallback_valid_from" timestamp with time zone NOT NULL,
  "fallback_valid_to" timestamp with time zone NOT NULL,
  "eur_per_sticker" double precision DEFAULT 30 NOT NULL,
  "min_order_eur" double precision DEFAULT 30 NOT NULL,
  "stickers_per_ticket" integer DEFAULT 15 NOT NULL,
  "first_order_bonus" integer DEFAULT 1 NOT NULL,
  "consolation_min_stickers" integer DEFAULT 3 NOT NULL,
  "consolation_discount_pct" double precision DEFAULT 10 NOT NULL,
  "consolation_valid_from" timestamp with time zone NOT NULL,
  "consolation_valid_to" timestamp with time zone NOT NULL,
  "instagram_handle" text DEFAULT '' NOT NULL,
  "popup_image_url" text DEFAULT '/images/ps5-aktion-hero.jpg' NOT NULL,
  "popup_image_is_symbolbild" boolean DEFAULT true NOT NULL,
  "excluded_phones_e164" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "consolation_issued_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "promo_campaigns_slug_uq" ON "promo_campaigns" USING btree ("slug");

CREATE TABLE IF NOT EXISTS "promo_sticker_ledger" (
  "id" text PRIMARY KEY NOT NULL,
  "campaign_id" text NOT NULL,
  "phone_e164" text NOT NULL,
  "order_id" text,
  "order_number" text,
  "customer_name" text,
  "delta" integer NOT NULL,
  "reason" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "eligible_amount_eur" double precision,
  "created_by" text,
  "note" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "promo_ledger_order_reason_uq"
  ON "promo_sticker_ledger" USING btree ("campaign_id", "order_id", "reason")
  WHERE "order_id" IS NOT NULL AND "reason" IN ('order', 'first_order_bonus', 'cancel');
CREATE UNIQUE INDEX IF NOT EXISTS "promo_ledger_first_bonus_phone_uq"
  ON "promo_sticker_ledger" USING btree ("campaign_id", "phone_e164")
  WHERE "reason" = 'first_order_bonus' AND "status" <> 'void';
CREATE INDEX IF NOT EXISTS "promo_ledger_campaign_phone_idx"
  ON "promo_sticker_ledger" USING btree ("campaign_id", "phone_e164", "status");
CREATE INDEX IF NOT EXISTS "promo_ledger_campaign_order_idx"
  ON "promo_sticker_ledger" USING btree ("campaign_id", "order_id");

CREATE TABLE IF NOT EXISTS "promo_draws" (
  "id" text PRIMARY KEY NOT NULL,
  "campaign_id" text NOT NULL,
  "executed_at" timestamp with time zone DEFAULT now() NOT NULL,
  "executed_by" text NOT NULL,
  "random_source" text NOT NULL,
  "random_proof_note" text,
  "total_tickets" integer NOT NULL,
  "ps5_threshold_at_draw" integer NOT NULL,
  "winner_ticket_no" integer NOT NULL,
  "winner_phone_e164" text NOT NULL,
  "winner_display_name" text,
  "publish_name_consent" boolean DEFAULT false NOT NULL,
  "prize_type" text NOT NULL,
  "voucher_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "tickets_snapshot" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "status" text DEFAULT 'done' NOT NULL,
  "redraw_reason" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "promo_draws_campaign_idx"
  ON "promo_draws" USING btree ("campaign_id", "executed_at");

CREATE TABLE IF NOT EXISTS "promo_coupon_bindings" (
  "id" text PRIMARY KEY NOT NULL,
  "campaign_id" text NOT NULL,
  "coupon_code" text NOT NULL,
  "phone_e164" text NOT NULL,
  "kind" text NOT NULL,
  "sms_sent_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "promo_coupon_bindings_code_uq"
  ON "promo_coupon_bindings" USING btree ("coupon_code");
CREATE INDEX IF NOT EXISTS "promo_coupon_bindings_phone_idx"
  ON "promo_coupon_bindings" USING btree ("campaign_id", "phone_e164");
