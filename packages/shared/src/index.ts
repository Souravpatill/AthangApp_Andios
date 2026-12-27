import { z } from "zod";

export const IST_TIMEZONE = "Asia/Kolkata" as const;

export const indianPhoneSchema = z
  .string()
  .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number");

export type UserRole = "customer" | "admin";
