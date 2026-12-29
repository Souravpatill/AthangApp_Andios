import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

// Enums
export const userRoleEnum = pgEnum("user_role", ["customer", "admin"]);

export const productCategoryEnum = pgEnum("product_category", [
  "milk",
  "ghee",
  "butter",
]);

export const subscriptionFrequencyEnum = pgEnum("subscription_frequency", [
  "daily",
  "alternate",
  "weekdays",
  "weekends",
  "custom",
]);

export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "active",
  "paused",
  "cancelled",
]);

export const orderStatusEnum = pgEnum("order_status", [
  "scheduled",
  "out_for_delivery",
  "delivered",
  "not_delivered",
]);

export const walletTxTypeEnum = pgEnum("wallet_tx_type", [
  "credit_manual",
  "debit_delivery",
  "refund",
  "credit_razorpay",
]);

export const paymentIntentStatusEnum = pgEnum("payment_intent_status", [
  "created",
  "authorized",
  "captured",
  "failed",
]);

// 1. users (id accepts explicit UUID from Supabase Auth)
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    phone: varchar("phone", { length: 10 }).unique(),
    name: varchar("name", { length: 120 }).notNull(),
    role: userRoleEnum("role").notNull().default("customer"),
    walletBalance: numeric("wallet_balance", { precision: 10, scale: 2 })
      .notNull()
      .default("0.00"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("users_role_idx").on(t.role)]
);

// 2. delivery_zones
export const deliveryZones = pgTable(
  "delivery_zones",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    pincode: varchar("pincode", { length: 6 }).notNull(),
    isServiceable: boolean("is_serviceable").notNull().default(true),
  },
  (t) => [
    index("delivery_zones_pincode_idx").on(t.pincode),
    uniqueIndex("delivery_zones_name_pincode_uidx").on(t.name, t.pincode),
  ]
);

// 3. addresses
export const addresses = pgTable(
  "addresses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id")
      .notNull()
      .references(() => deliveryZones.id, { onDelete: "restrict" }),
    societyName: varchar("society_name", { length: 160 }).notNull(),
    wing: varchar("wing", { length: 30 }),
    flatNo: varchar("flat_no", { length: 30 }).notNull(),
    landmark: varchar("landmark", { length: 200 }),
    deliveryNote: text("delivery_note"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    isDefault: boolean("is_default").notNull().default(false),
  },
  (t) => [
    index("addresses_user_id_idx").on(t.userId),
    index("addresses_zone_id_idx").on(t.zoneId),
  ]
);

// 4. products
export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    category: productCategoryEnum("category").notNull(),
    unitLabel: varchar("unit_label", { length: 30 }).notNull(),
    price: numeric("price", { precision: 10, scale: 2 }).notNull(),
    isSubscriptionEligible: boolean("is_subscription_eligible")
      .notNull()
      .default(false),
    inStock: boolean("in_stock").notNull().default(true),
  },
  (t) => [uniqueIndex("products_name_unit_uidx").on(t.name, t.unitLabel)]
);

// 5. subscriptions
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    addressId: uuid("address_id")
      .notNull()
      .references(() => addresses.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull().default(1),
    frequency: subscriptionFrequencyEnum("frequency").notNull(),
    customDays: jsonb("custom_days").$type<number[]>(),
    status: subscriptionStatusEnum("status").notNull().default("active"),
    pauseFrom: date("pause_from"),
    pauseTo: date("pause_to"),
    startDate: date("start_date").notNull(),
  },
  (t) => [
    index("subscriptions_user_id_idx").on(t.userId),
    index("subscriptions_product_id_idx").on(t.productId),
    index("subscriptions_address_id_idx").on(t.addressId),
    index("subscriptions_status_idx").on(t.status),
  ]
);

// 6. subscription_overrides (one-day edits / skips before 10:00 PM IST)
export const subscriptionOverrides = pgTable(
  "subscription_overrides",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => subscriptions.id, { onDelete: "cascade" }),
    deliveryDate: date("delivery_date").notNull(),
    overrideQuantity: integer("override_quantity").notNull(),
  },
  (t) => [
    index("subscription_overrides_subscription_id_idx").on(t.subscriptionId),
    index("subscription_overrides_delivery_date_idx").on(t.deliveryDate),
    uniqueIndex("subscription_overrides_sub_date_uidx").on(
      t.subscriptionId,
      t.deliveryDate
    ),
  ]
);

// 7. orders
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id").references(
      () => subscriptions.id,
      { onDelete: "set null" }
    ),
    addressId: uuid("address_id")
      .notNull()
      .references(() => addresses.id, { onDelete: "restrict" }),
    deliveryDate: date("delivery_date").notNull(),
    status: orderStatusEnum("status").notNull().default("scheduled"),
    totalAmount: numeric("total_amount", { precision: 10, scale: 2 }).notNull(),
    proofImageUrl: text("proof_image_url"),
    failureReason: text("failure_reason"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  },
  (t) => [
    index("orders_user_id_idx").on(t.userId),
    index("orders_subscription_id_idx").on(t.subscriptionId),
    index("orders_address_id_idx").on(t.addressId),
    index("orders_delivery_date_idx").on(t.deliveryDate),
    index("orders_status_idx").on(t.status),
    uniqueIndex("orders_sub_date_uidx").on(t.subscriptionId, t.deliveryDate),
  ]
);

// 8. order_items
export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull(),
    unitPrice: numeric("unit_price", { precision: 10, scale: 2 }).notNull(),
  },
  (t) => [
    index("order_items_order_id_idx").on(t.orderId),
    index("order_items_product_id_idx").on(t.productId),
  ]
);

// 9. wallet_transactions (atomic ledger with idempotency_key)
export const walletTransactions = pgTable(
  "wallet_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    type: walletTxTypeEnum("type").notNull(),
    amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 160 })
      .notNull()
      .unique(),
    paymentRef: varchar("payment_ref", { length: 160 }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("wallet_transactions_user_id_idx").on(t.userId),
    index("wallet_transactions_order_id_idx").on(t.orderId),
  ]
);

// 10. payment_intents (server-verified Razorpay order amounts & status)
export const paymentIntents = pgTable(
  "payment_intents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    razorpayOrderId: varchar("razorpay_order_id", { length: 120 })
      .notNull()
      .unique(),
    razorpayPaymentId: varchar("razorpay_payment_id", { length: 120 }),
    amountPaise: integer("amount_paise").notNull(),
    currency: varchar("currency", { length: 10 }).notNull().default("INR"),
    status: paymentIntentStatusEnum("status").notNull().default("created"),
    paymentMethod: varchar("payment_method", { length: 50 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("payment_intents_user_id_idx").on(t.userId),
    index("payment_intents_status_idx").on(t.status),
    check("payment_intents_amount_paise_positive", sql`${t.amountPaise} > 0`),
  ]
).enableRLS();

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  addresses: many(addresses),
  subscriptions: many(subscriptions),
  orders: many(orders),
  walletTransactions: many(walletTransactions),
  paymentIntents: many(paymentIntents),
}));

export const deliveryZonesRelations = relations(deliveryZones, ({ many }) => ({
  addresses: many(addresses),
}));

export const addressesRelations = relations(addresses, ({ one, many }) => ({
  user: one(users, { fields: [addresses.userId], references: [users.id] }),
  zone: one(deliveryZones, {
    fields: [addresses.zoneId],
    references: [deliveryZones.id],
  }),
  subscriptions: many(subscriptions),
  orders: many(orders),
}));

export const productsRelations = relations(products, ({ many }) => ({
  subscriptions: many(subscriptions),
  orderItems: many(orderItems),
}));

export const subscriptionsRelations = relations(
  subscriptions,
  ({ one, many }) => ({
    user: one(users, {
      fields: [subscriptions.userId],
      references: [users.id],
    }),
    product: one(products, {
      fields: [subscriptions.productId],
      references: [products.id],
    }),
    address: one(addresses, {
      fields: [subscriptions.addressId],
      references: [addresses.id],
    }),
    overrides: many(subscriptionOverrides),
    orders: many(orders),
  })
);

export const subscriptionOverridesRelations = relations(
  subscriptionOverrides,
  ({ one }) => ({
    subscription: one(subscriptions, {
      fields: [subscriptionOverrides.subscriptionId],
      references: [subscriptions.id],
    }),
  })
);

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(users, { fields: [orders.userId], references: [users.id] }),
  subscription: one(subscriptions, {
    fields: [orders.subscriptionId],
    references: [subscriptions.id],
  }),
  address: one(addresses, {
    fields: [orders.addressId],
    references: [addresses.id],
  }),
  items: many(orderItems),
  walletTransactions: many(walletTransactions),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
}));

export const walletTransactionsRelations = relations(
  walletTransactions,
  ({ one }) => ({
    user: one(users, {
      fields: [walletTransactions.userId],
      references: [users.id],
    }),
    order: one(orders, {
      fields: [walletTransactions.orderId],
      references: [orders.id],
    }),
  })
);

export const paymentIntentsRelations = relations(paymentIntents, ({ one }) => ({
  user: one(users, {
    fields: [paymentIntents.userId],
    references: [users.id],
  }),
}));
