import { z } from "zod"

export const loanProductSchema = z
  .object({
    name: z.string().trim().min(2, "Enter a product name"),
    minAmount: z.number().positive("Minimum amount must be positive"),
    maxAmount: z.number().positive(),
    minDuration: z.number().positive(),
    maxDuration: z.number().positive(),
    interestRate: z.number().min(0).max(200),
    applicationFeePct: z.number().min(0).max(20),
    requiresGuarantor: z.boolean(),
    guarantorsRequired: z.number().int().min(0),
    applicationType: z.enum(["Internal", "External", "Both"]),
    disbursementDestination: z.enum(["Member Wallet", "External Account"]),
    maxActiveLoans: z.number().int().min(1),
  })
  .refine((v) => v.maxAmount >= v.minAmount, {
    message: "Maximum amount must be at least the minimum",
    path: ["maxAmount"],
  })
  .refine((v) => v.maxDuration >= v.minDuration, {
    message: "Maximum duration must be at least the minimum",
    path: ["maxDuration"],
  })
  .refine((v) => !v.requiresGuarantor || v.guarantorsRequired >= 1, {
    message: "A product that requires guarantors needs at least one",
    path: ["guarantorsRequired"],
  })
  // The UI hides the option, this is the rule that survives a bypassed client.
  .refine((v) => v.disbursementDestination !== "Member Wallet" || v.applicationType === "Internal", {
    message: "A member wallet payout is only available to internal-only loans",
    path: ["disbursementDestination"],
  })
