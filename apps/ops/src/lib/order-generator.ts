import { and, eq, inArray, ne } from "drizzle-orm";
import {
  db,
  orderItems,
  orders,
  products,
  subscriptionOverrides,
  subscriptions,
  users,
} from "@athang/db";
import {
  getTomorrowIST,
  isSubscriptionScheduledForDate,
} from "@athang/shared";

export interface GenerateOrdersSummary {
  date: string;
  createdCount: number;
  skippedExistingCount: number;
  skippedInactiveOrOverrideCount: number;
  totalItems: number;
}

export function priceToPaise(priceStr: string): number {
  const [rupeesStr = "0", paiseStr = ""] = priceStr.trim().split(".");
  const rupees = Number(rupeesStr);
  const paise = Number(paiseStr.padEnd(2, "0").slice(0, 2));
  return rupees * 100 + paise;
}

export function paiseToRupeesString(paise: number): string {
  const whole = Math.floor(paise / 100);
  const frac = String(paise % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}

/**
 * Idempotently generates delivery `orders` and `order_items` for `targetDate` (`YYYY-MM-DD`, defaults to tomorrow IST).
 * Safe to re-run at 10:05 PM IST or manually from the Owner dashboard without duplicate orders.
 */
export async function generateOrdersForDate(
  targetDate: string = getTomorrowIST()
): Promise<GenerateOrdersSummary> {
  const candidateSubs = await db
    .select({
      id: subscriptions.id,
      userId: subscriptions.userId,
      productId: subscriptions.productId,
      addressId: subscriptions.addressId,
      quantity: subscriptions.quantity,
      frequency: subscriptions.frequency,
      customDays: subscriptions.customDays,
      status: subscriptions.status,
      pauseFrom: subscriptions.pauseFrom,
      pauseTo: subscriptions.pauseTo,
      startDate: subscriptions.startDate,
      productPrice: products.price,
      productInStock: products.inStock,
      userIsActive: users.isActive,
    })
    .from(subscriptions)
    .innerJoin(products, eq(subscriptions.productId, products.id))
    .innerJoin(users, eq(subscriptions.userId, users.id))
    .where(ne(subscriptions.status, "cancelled"));

  const subIds = candidateSubs.map((s) => s.id);
  const overrideRows =
    subIds.length > 0
      ? await db
          .select({
            subscriptionId: subscriptionOverrides.subscriptionId,
            overrideQuantity: subscriptionOverrides.overrideQuantity,
          })
          .from(subscriptionOverrides)
          .where(
            and(
              inArray(subscriptionOverrides.subscriptionId, subIds),
              eq(subscriptionOverrides.deliveryDate, targetDate)
            )
          )
      : [];

  const overrideBySub = new Map<string, number>();
  for (const ov of overrideRows) {
    overrideBySub.set(ov.subscriptionId, ov.overrideQuantity);
  }

  let createdCount = 0;
  let skippedExistingCount = 0;
  let skippedInactiveOrOverrideCount = 0;
  let totalItems = 0;

  for (const sub of candidateSubs) {
    if (!sub.userIsActive || !sub.productInStock) {
      skippedInactiveOrOverrideCount += 1;
      continue;
    }

    const overrideQty = overrideBySub.get(sub.id);
    let effectiveQty = 0;

    if (overrideQty !== undefined) {
      effectiveQty = overrideQty;
    } else if (isSubscriptionScheduledForDate(sub, targetDate)) {
      effectiveQty = sub.quantity;
    }

    if (effectiveQty <= 0) {
      skippedInactiveOrOverrideCount += 1;
      continue;
    }

    const unitPaise = priceToPaise(sub.productPrice);
    const totalAmount = paiseToRupeesString(unitPaise * effectiveQty);

    const insertedOrderId = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(orders)
        .values({
          userId: sub.userId,
          subscriptionId: sub.id,
          addressId: sub.addressId,
          deliveryDate: targetDate,
          status: "scheduled",
          totalAmount,
        })
        .onConflictDoNothing()
        .returning({ id: orders.id });

      if (!inserted) {
        return null;
      }

      await tx.insert(orderItems).values({
        orderId: inserted.id,
        productId: sub.productId,
        quantity: effectiveQty,
        unitPrice: sub.productPrice,
      });

      return inserted.id;
    });

    if (insertedOrderId) {
      createdCount += 1;
      totalItems += effectiveQty;
    } else {
      skippedExistingCount += 1;
    }
  }

  return {
    date: targetDate,
    createdCount,
    skippedExistingCount,
    skippedInactiveOrOverrideCount,
    totalItems,
  };
}
