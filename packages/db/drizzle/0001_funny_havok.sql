CREATE TYPE "public"."payment_intent_status" AS ENUM('created', 'authorized', 'captured', 'failed');--> statement-breakpoint
CREATE TABLE "payment_intents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"razorpay_order_id" varchar(120) NOT NULL,
	"razorpay_payment_id" varchar(120),
	"amount_paise" integer NOT NULL,
	"currency" varchar(10) DEFAULT 'INR' NOT NULL,
	"status" "payment_intent_status" DEFAULT 'created' NOT NULL,
	"payment_method" varchar(50),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_intents_razorpay_order_id_unique" UNIQUE("razorpay_order_id"),
	CONSTRAINT "payment_intents_amount_paise_positive" CHECK ("payment_intents"."amount_paise" > 0)
);
--> statement-breakpoint
ALTER TABLE "payment_intents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payment_intents" ADD CONSTRAINT "payment_intents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_intents_user_id_idx" ON "payment_intents" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "payment_intents_status_idx" ON "payment_intents" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_zones_name_pincode_uidx" ON "delivery_zones" USING btree ("name","pincode");--> statement-breakpoint
CREATE UNIQUE INDEX "products_name_unit_uidx" ON "products" USING btree ("name","unit_label");