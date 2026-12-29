import { z } from "zod";
import { isValidCalendarDate } from "./ist";

export * from "./ist";

export const uuidSchema = z.string().uuid("Invalid ID format");

export const indianPhoneSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number");

export const pincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, "Enter a valid 6-digit Indian pincode");

export const dateStringSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, "Enter a valid calendar date (YYYY-MM-DD)");

export const addressInputSchema = z.object({
  pincode: pincodeSchema,
  societyName: z
    .string()
    .trim()
    .min(2, "Society or building name is required")
    .max(160, "Society name is too long"),
  wing: z.string().trim().max(30, "Wing is too long").optional(),
  flatNo: z
    .string()
    .trim()
    .min(1, "Flat / house number is required")
    .max(30, "Flat number is too long"),
  landmark: z.string().trim().max(200, "Landmark is too long").optional(),
  deliveryNote: z
    .string()
    .trim()
    .max(500, "Delivery note is too long")
    .optional(),
});

export const updateMeSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(120, "Name is too long")
      .optional(),
    phone: indianPhoneSchema.optional(),
    address: addressInputSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.phone !== undefined ||
      data.address !== undefined,
    { message: "Provide at least one field to update" }
  );

export const subscriptionFrequencySchema = z.enum([
  "daily",
  "alternate",
  "weekdays",
  "weekends",
  "custom",
]);

export const subscriptionStatusSchema = z.enum([
  "active",
  "paused",
  "cancelled",
]);

/**
 * 0 = Sunday ... 6 = Saturday
 */
export const customDaysSchema = z
  .array(z.number().int().min(0).max(6))
  .min(1, "Select at least one delivery day")
  .max(7, "At most 7 days can be selected")
  .refine((days) => new Set(days).size === days.length, {
    message: "Duplicate delivery days are not allowed",
  });

export const createSubscriptionSchema = z
  .object({
    productId: uuidSchema,
    addressId: uuidSchema,
    quantity: z.number().int().min(1).max(50).default(1),
    frequency: subscriptionFrequencySchema,
    customDays: customDaysSchema.nullable().optional(),
    startDate: dateStringSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.frequency === "custom" &&
      (!data.customDays || data.customDays.length === 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["customDays"],
        message: "Select at least one day for a custom delivery schedule",
      });
    }
  });

export const updateSubscriptionSchema = z
  .object({
    quantity: z.number().int().min(1).max(50).optional(),
    frequency: subscriptionFrequencySchema.optional(),
    customDays: customDaysSchema.nullable().optional(),
    status: subscriptionStatusSchema.optional(),
    pauseFrom: dateStringSchema.nullable().optional(),
    pauseTo: dateStringSchema.nullable().optional(),
  })
  .refine(
    (data) =>
      data.quantity !== undefined ||
      data.frequency !== undefined ||
      data.customDays !== undefined ||
      data.status !== undefined ||
      data.pauseFrom !== undefined ||
      data.pauseTo !== undefined,
    { message: "Provide at least one field to update" }
  )
  .superRefine((data, ctx) => {
    if (
      data.frequency === "custom" &&
      data.customDays !== undefined &&
      (!data.customDays || data.customDays.length === 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["customDays"],
        message: "Select at least one day for a custom delivery schedule",
      });
    }

    const hasFrom = data.pauseFrom !== undefined;
    const hasTo = data.pauseTo !== undefined;
    if (hasFrom !== hasTo) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasFrom ? "pauseTo" : "pauseFrom"],
        message: "Provide both pauseFrom and pauseTo, or set both to null",
      });
      return;
    }

    if (data.pauseFrom === null && data.pauseTo !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pauseTo"],
        message: "Both pauseFrom and pauseTo must be null to clear pause dates",
      });
      return;
    }

    if (data.pauseTo === null && data.pauseFrom !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pauseFrom"],
        message: "Both pauseFrom and pauseTo must be null to clear pause dates",
      });
      return;
    }

    if (data.pauseFrom && data.pauseTo && data.pauseFrom > data.pauseTo) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pauseTo"],
        message: "pauseTo must be on or after pauseFrom",
      });
    }
  });

export const subscriptionOverrideSchema = z.object({
  deliveryDate: dateStringSchema,
  overrideQuantity: z.number().int().min(0).max(50),
});

export const orderIssueReasonSchema = z.enum([
  "gate_closed",
  "customer_unreachable",
  "out_of_stock",
]);

export const generateOrdersSchema = z.object({
  date: dateStringSchema.optional(),
});

export const updateOrderStatusSchema = z
  .object({
    status: z.enum(["delivered", "not_delivered"]),
    failureReason: orderIssueReasonSchema.optional(),
    proofImageUrl: z
      .string()
      .trim()
      .url("Invalid photo URL")
      .max(2000)
      .refine((u) => u.startsWith("https://"), "Photo URL must use https://")
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status === "not_delivered" && !data.failureReason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["failureReason"],
        message: "Select a reason when marking an order as not delivered",
      });
    }
  });

export const manualLedgerCreditSchema = z.object({
  userId: uuidSchema,
  amount: z
    .union([z.number(), z.string()])
    .transform((val) =>
      typeof val === "number" ? val.toFixed(2) : val.trim()
    )
    .refine(
      (s) => /^\d+(\.\d{1,2})?$/.test(s),
      "Enter a valid amount with at most 2 decimal places"
    )
    .refine((s) => {
      const [r = "0", p = ""] = s.split(".");
      const paise = Number(r) * 100 + Number(p.padEnd(2, "0").slice(0, 2));
      return paise > 0 && paise <= 100_000 * 100;
    }, "Amount must be between ₹0.01 and ₹1,00,000.00")
    .transform((s) => {
      const [r = "0", p = ""] = s.split(".");
      return `${Number(r)}.${p.padEnd(2, "0").slice(0, 2)}`;
    }),
  idempotencyKey: uuidSchema,
  paymentRef: z.string().trim().max(160, "Payment reference is too long").optional(),
  note: z.string().trim().max(500, "Note is too long").optional(),
});

export const RAZORPAY_MIN_TOPUP_PAISE = 10_000; // ₹100.00
export const RAZORPAY_MAX_TOPUP_PAISE = 5_000_000; // ₹50,000.00

export const razorpayCreateOrderSchema = z.object({
  amountPaise: z
    .number()
    .int("Amount must be an integer in paise")
    .min(RAZORPAY_MIN_TOPUP_PAISE, "Minimum wallet top-up is ₹100")
    .max(RAZORPAY_MAX_TOPUP_PAISE, "Maximum wallet top-up is ₹50,000"),
});

export const razorpayVerifySchema = z.object({
  razorpayOrderId: z
    .string()
    .trim()
    .min(1, "Razorpay order ID is required")
    .max(120, "Invalid Razorpay order ID"),
  razorpayPaymentId: z
    .string()
    .trim()
    .min(1, "Razorpay payment ID is required")
    .max(120, "Invalid Razorpay payment ID"),
  razorpaySignature: z
    .string()
    .trim()
    .regex(/^[0-9a-f]{64}$/i, "Invalid Razorpay signature format"),
});

export type AddressInput = z.infer<typeof addressInputSchema>;
export type UpdateMeInput = z.infer<typeof updateMeSchema>;
export type CreateSubscriptionInput = z.infer<typeof createSubscriptionSchema>;
export type UpdateSubscriptionInput = z.infer<typeof updateSubscriptionSchema>;
export type SubscriptionOverrideInput = z.infer<
  typeof subscriptionOverrideSchema
>;
export type OrderIssueReason = z.infer<typeof orderIssueReasonSchema>;
export type GenerateOrdersInput = z.infer<typeof generateOrdersSchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
export type ManualLedgerCreditInput = z.infer<typeof manualLedgerCreditSchema>;
export type RazorpayCreateOrderInput = z.infer<
  typeof razorpayCreateOrderSchema
>;
export type RazorpayVerifyInput = z.infer<typeof razorpayVerifySchema>;
export type UserRole = "customer" | "admin";
