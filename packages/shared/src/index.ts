import { z } from "zod";

export const IST_TIMEZONE = "Asia/Kolkata" as const;

export const indianPhoneSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number");

export const pincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, "Enter a valid 6-digit Indian pincode");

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

export type AddressInput = z.infer<typeof addressInputSchema>;
export type UpdateMeInput = z.infer<typeof updateMeSchema>;
export type UserRole = "customer" | "admin";
