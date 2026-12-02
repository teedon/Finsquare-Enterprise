import { describe, expect, it } from "vitest"
import { validate } from "@/lib/validation/zod"
import { loanProductSchema } from "./loan-product.schema"

const base = {
  name: "Emergency Loan",
  minAmount: 10_000,
  maxAmount: 150_000,
  minDuration: 4,
  maxDuration: 12,
  interestRate: 12,
  applicationFeePct: 0.5,
  requiresGuarantor: false,
  guarantorsRequired: 0,
  applicationType: "Internal" as const,
  disbursementDestination: "Member Wallet" as const,
  maxActiveLoans: 1,
}

describe("loan product schema", () => {
  it("accepts an internal product that pays into the member wallet", () => {
    expect(validate(loanProductSchema, base)).toEqual({})
  })

  it("accepts an external product that pays to a bank account", () => {
    expect(
      validate(loanProductSchema, {
        ...base,
        applicationType: "Both",
        disbursementDestination: "External Account",
      }),
    ).toEqual({})
  })

  it("rejects a member wallet payout for a product that accepts external applicants", () => {
    for (const applicationType of ["External", "Both"] as const) {
      const errors = validate(loanProductSchema, { ...base, applicationType })
      expect(errors.disbursementDestination).toMatch(/internal-only/i)
    }
  })

  it("requires at least one guarantor when the product needs guarantors", () => {
    const errors = validate(loanProductSchema, { ...base, requiresGuarantor: true, guarantorsRequired: 0 })
    expect(errors.guarantorsRequired).toBeTruthy()
  })

  it("accepts a guarantor count once guarantors are switched on", () => {
    expect(validate(loanProductSchema, { ...base, requiresGuarantor: true, guarantorsRequired: 2 })).toEqual({})
  })

  it("still rejects an inverted amount range", () => {
    expect(validate(loanProductSchema, { ...base, maxAmount: 1_000 }).maxAmount).toBeTruthy()
  })
})
