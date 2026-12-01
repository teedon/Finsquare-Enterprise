import { describe, expect, it } from "vitest"
import { newVersion, rangeStrings, slotKey } from "@/features/forms/domain/forms"
import type { FormResponseValue } from "@/features/forms/types/form.types"
import type { Borrower, LoanProduct } from "../types/loan.types"
import {
  applicantName,
  composeAddress,
  extractSubmission,
  GUARANTOR_FIELDS,
  newForm,
  systemSteps,
  syncFormWithProduct,
} from "./loan-forms"
import { buildPublicForm, buildPublicPayload } from "./public-application"

const product: LoanProduct = {
  id: "lp-1",
  name: "Business Loan",
  description: "",
  minAmount: 10_000,
  maxAmount: 500_000,
  minDuration: 1,
  maxDuration: 12,
  durationUnit: "Months",
  interestType: "Flat",
  interestRate: 5,
  applicationFeePct: 0,
  deductionModel: "None",
  frequency: "Monthly",
  maxActiveLoans: 1,
  graceDays: 0,
  requiresApproval: true,
  requiresGuarantor: true,
  guarantorsRequired: 2,
  applicationType: "Both",
  disbursementDestination: "External Account",
  allowExternalGuarantors: true,
  requireGuarantorVerification: false,
  requireGuarantorDocuments: false,
  eligibility: { minMembershipMonths: 0, minSavingsBalance: 0, blockIfOverdueLoan: false, requireKyc: true },
  status: "Active",
  updatedAt: "",
}

/** A product with every conditional section switched off. */
const bare: LoanProduct = {
  ...product,
  requiresGuarantor: false,
  guarantorsRequired: 0,
  disbursementDestination: "Member Wallet",
  applicationType: "Internal",
  eligibility: { ...product.eligibility, requireKyc: false },
}

const personalFields = systemSteps().find((step) => step.kind === "personal")!.fields
const personal = (key: string) => personalFields.find((field) => field.systemField === key)
const kinds = (steps: { kind: string }[]) => steps.map((step) => step.kind)
const loanFieldKeys = (steps: ReturnType<typeof systemSteps>) =>
  steps.find((step) => step.kind === "loan")!.fields.map((field) => field.systemField)

const requiredPersonal = {
  "sys-firstName": "Ada",
  "sys-lastName": "Nwosu",
  "sys-phone": "+2348032147780",
  "sys-dob": "1990-02-01",
  "sys-street": "12 Market Road",
  "sys-city": "Ikeja",
  "sys-lga": "Ikeja",
  "sys-state": "Lagos",
  "sys-loanAmount": 200_000,
  "sys-duration": "6",
  "sys-loanPurpose": "Stock for the shop",
} as Record<string, FormResponseValue>

describe("rangeStrings", () => {
  it("lists every whole value in the loan type's range", () => {
    const months = rangeStrings(1, 12)
    expect(months).toHaveLength(12)
    expect(months[0]).toBe("1")
    expect(months.at(-1)).toBe("12")
  })

  it("handles a single-value range", () => {
    expect(rangeStrings(6, 6)).toEqual(["6"])
  })

  it("returns nothing when the loan type has no valid range", () => {
    expect(rangeStrings(5, 1)).toEqual([])
  })
})

describe("applicantName", () => {
  it("reads the two parts", () => {
    expect(applicantName({ "sys-firstName": "Ada", "sys-lastName": "Nwosu" })).toEqual({ firstName: "Ada", lastName: "Nwosu" })
  })

  it("falls back to a legacy full name", () => {
    expect(applicantName({ "sys-fullName": "Ada Nwosu" })).toEqual({ firstName: "Ada", lastName: "Nwosu" })
  })

  it("returns empty parts when nothing was answered", () => {
    expect(applicantName({})).toEqual({ firstName: "", lastName: "" })
  })
})

describe("composeAddress", () => {
  it("reads street, city, LGA and state in order", () => {
    expect(
      composeAddress({ "sys-street": "12 Market Road", "sys-city": "Ikeja", "sys-lga": "Ikeja", "sys-state": "Lagos" }),
    ).toBe("12 Market Road, Ikeja, Ikeja, Lagos")
  })

  it("skips the parts left blank", () => {
    expect(composeAddress({ "sys-street": "12 Market Road", "sys-state": "Lagos" })).toBe("12 Market Road, Lagos")
  })

  it("falls back to a legacy single address", () => {
    expect(composeAddress({ "sys-address": "12 Market Road, Ikeja" })).toBe("12 Market Road, Ikeja")
  })
})

describe("the loan personal step", () => {
  it("asks only for the details a loan needs", () => {
    expect(personalFields.map((field) => field.systemField)).toEqual([
      "firstName",
      "lastName",
      "phone",
      "dob",
      "street",
      "city",
      "lga",
      "state",
      "email",
      "gender",
    ])
  })

  it("requires the identity and address it cannot do without", () => {
    expect(personalFields.filter((field) => field.locked).map((field) => field.systemField)).toEqual([
      "firstName",
      "lastName",
      "phone",
      "dob",
      "street",
      "city",
      "lga",
      "state",
    ])
  })

  it("leaves email and gender optional and removable", () => {
    for (const key of ["email", "gender"]) {
      expect(personal(key)?.required).toBe(false)
      expect(personal(key)?.locked).toBe(false)
    }
  })

  it("no longer asks for identification or emergency contacts", () => {
    const keys = personalFields.map((field) => field.systemField)
    expect(keys).not.toContain("idType")
    expect(keys).not.toContain("idNumber")
    expect(keys).not.toContain("emergencyName")
    expect(keys).not.toContain("emergencyPhone")
  })

  it("has no guarantee amount on the guarantor step", () => {
    expect(GUARANTOR_FIELDS.map((field) => field.systemField)).not.toContain("g_amount")
  })
})

describe("form sections follow the product", () => {
  it("has no guarantors step when the product does not require guarantors", () => {
    expect(kinds(systemSteps())).not.toContain("guarantors")
    expect(kinds(newForm(bare).versions[0].steps)).not.toContain("guarantors")
  })

  it("adds the guarantors step only when asked", () => {
    expect(kinds(systemSteps({ guarantors: true }))).toContain("guarantors")
  })

  it("adds an identity step with the document uploads when KYC is required", () => {
    const steps = systemSteps({ kyc: true })
    expect(kinds(steps)).toContain("kyc")
    const fields = steps.find((step) => step.kind === "kyc")!.fields
    expect(fields.map((field) => field.systemField)).toEqual(["kycIdType", "kycIdNumber", "kycNationalId", "kycPassportPhoto"])
    expect(fields.filter((field) => field.type === "file").map((field) => field.label)).toEqual([
      "National ID",
      "Passport photograph",
    ])
  })

  it("no longer prints National ID in the general documents step", () => {
    const documents = systemSteps().find((step) => step.kind === "documents")!.fields
    expect(documents.map((field) => field.label)).not.toContain("National ID")
  })

  it("asks for the payout account only for an external destination", () => {
    expect(loanFieldKeys(systemSteps())).not.toContain("bankName")
    expect(loanFieldKeys(systemSteps({ payoutAccount: true }))).toEqual(
      expect.arrayContaining(["bankName", "accountNumber"]),
    )
  })

  it("builds a new form with exactly the product's sections", () => {
    const steps = newForm(bare).versions[0].steps
    expect(kinds(steps)).toEqual(["personal", "loan", "documents", "review"])
    const full = kinds(newForm(product).versions[0].steps)
    expect(full).toEqual(["personal", "kyc", "loan", "documents", "guarantors", "review"])
  })
})

describe("syncFormWithProduct", () => {
  const base = newVersion(1, "Draft", systemSteps())

  it("adds the sections a newly enabled rule asks for", () => {
    const synced = syncFormWithProduct(product, base)
    expect(kinds(synced.steps)).toEqual(["personal", "kyc", "loan", "documents", "guarantors", "review"])
    expect(loanFieldKeys(synced.steps)).toEqual(expect.arrayContaining(["bankName", "accountNumber"]))
  })

  it("removes them again when the rules are switched off", () => {
    const withAll = syncFormWithProduct(product, base)
    const stripped = syncFormWithProduct(bare, withAll)
    expect(kinds(stripped.steps)).toEqual(["personal", "loan", "documents", "review"])
    expect(loanFieldKeys(stripped.steps)).not.toContain("bankName")
  })

  it("is idempotent", () => {
    const once = syncFormWithProduct(product, base)
    const twice = syncFormWithProduct(product, once)
    expect(twice.steps.map((step) => step.kind)).toEqual(once.steps.map((step) => step.kind))
    expect(loanFieldKeys(twice.steps).filter((key) => key === "bankName")).toHaveLength(1)
  })

  it("leaves the administrator's own steps and questions alone", () => {
    const custom = {
      id: "step-custom",
      kind: "custom" as const,
      type: "custom" as const,
      title: "Business details",
      order: 2,
      fields: [{ id: "q-1", type: "short_text" as const, label: "Business name", required: true, order: 0 }],
    }
    const version = newVersion(1, "Draft", systemSteps({ custom: [custom] }))
    const stripped = syncFormWithProduct(bare, version)
    expect(stripped.steps.some((step) => step.id === "step-custom")).toBe(true)
    expect(stripped.steps.find((step) => step.id === "step-custom")!.fields[0].label).toBe("Business name")
  })
})

describe("extractSubmission", () => {
  const version = newVersion(1, "Published", systemSteps({ guarantors: true, kyc: true, payoutAccount: true }))
  const guarantors = {
    [slotKey("sys-g_name", 0)]: "Ibrahim Sani",
    [slotKey("sys-g_phone", 0)]: "+2348030001122",
    [slotKey("sys-g_relationship", 0)]: "Brother",
    [slotKey("sys-g_type", 0)]: "External person",
    [slotKey("sys-g_name", 1)]: "Halima Bello",
    [slotKey("sys-g_phone", 1)]: "+2348030003344",
    [slotKey("sys-g_relationship", 1)]: "Colleague",
    [slotKey("sys-g_type", 1)]: "External person",
  } as Record<string, FormResponseValue>

  it("maps the split name and address parts onto the applicant", () => {
    const submission = extractSubmission(version, { ...requiredPersonal, ...guarantors }, product, [] as Borrower[])
    expect(submission.applicant.name).toBe("Ada Nwosu")
    expect(submission.applicant.address).toBe("12 Market Road, Ikeja, Ikeja, Lagos")
    expect(submission.terms.duration).toBe(6)
  })

  it("still maps a form published with one full name and one address", () => {
    const legacy = {
      ...requiredPersonal,
      "sys-fullName": "Ada Nwosu",
      "sys-address": "12 Market Road, Ikeja",
    } as Record<string, FormResponseValue>
    delete legacy["sys-firstName"]
    delete legacy["sys-lastName"]
    delete legacy["sys-street"]
    delete legacy["sys-city"]
    delete legacy["sys-lga"]
    delete legacy["sys-state"]
    const submission = extractSubmission(version, { ...legacy, ...guarantors }, product, [] as Borrower[])
    expect(submission.applicant.name).toBe("Ada Nwosu")
    expect(submission.applicant.address).toBe("12 Market Road, Ikeja")
  })

  it("makes every guarantor stand behind the whole loan", () => {
    const submission = extractSubmission(version, { ...requiredPersonal, ...guarantors }, product, [] as Borrower[])
    expect(submission.guarantors).toHaveLength(2)
    expect(submission.guarantors.map((entry) => entry.amount)).toEqual([200_000, 200_000])
  })

  it("carries the payout destination and account", () => {
    const submission = extractSubmission(
      version,
      { ...requiredPersonal, ...guarantors, "sys-bankName": "9PSB", "sys-accountNumber": "0123456789" },
      product,
      [] as Borrower[],
    )
    expect(submission.disbursement).toEqual({ destination: "External Account", bankName: "9PSB", accountNumber: "0123456789" })
  })

  it("records no payout account for a member wallet product", () => {
    const submission = extractSubmission(version, { ...requiredPersonal, ...guarantors }, bare, [] as Borrower[])
    expect(submission.disbursement.destination).toBe("Member Wallet")
    expect(submission.disbursement.accountNumber).toBeUndefined()
  })

  it("counts identity uploads among the documents", () => {
    const submission = extractSubmission(
      version,
      {
        ...requiredPersonal,
        ...guarantors,
        "sys-kycIdType": "National ID (NIN)",
        "sys-kycIdNumber": "12345678901",
        "sys-kycNationalId": { fileName: "nin.pdf", uploadedAt: "2025-02-01" },
        "sys-kycPassportPhoto": { fileName: "me.png", uploadedAt: "2025-02-01" },
      },
      product,
      [] as Borrower[],
    )
    expect(submission.documents).toEqual(expect.arrayContaining(["National ID", "Passport photograph"]))
    expect(submission.identity).toEqual({ type: "National ID (NIN)", number: "12345678901" })
  })

  it("does not invent guarantors when the product needs none", () => {
    const submission = extractSubmission(version, { ...requiredPersonal, ...guarantors }, bare, [] as Borrower[])
    expect(submission.guarantors).toEqual([])
  })
})

describe("buildPublicPayload", () => {
  const version = newVersion(1, "Published", systemSteps({ payoutAccount: true }))

  it("sends the split name and the composed address", () => {
    const payload = buildPublicPayload(version, product, requiredPersonal)
    expect(payload.systemFields.firstName).toBe("Ada")
    expect(payload.systemFields.lastName).toBe("Nwosu")
    expect(payload.systemFields.address).toBe("12 Market Road, Ikeja, Ikeja, Lagos")
    expect(payload.systemFields.phoneNumber).toBe("+2348032147780")
    expect(payload.duration).toBe(6)
  })

  it("still splits a legacy full-name answer", () => {
    const legacy = { "sys-fullName": "Ada Nwosu", "sys-phone": "+2348032147780", "sys-address": "12 Market Road" } as Record<string, FormResponseValue>
    const payload = buildPublicPayload(version, product, legacy)
    expect(payload.systemFields.firstName).toBe("Ada")
    expect(payload.systemFields.lastName).toBe("Nwosu")
    expect(payload.systemFields.address).toBe("12 Market Road")
  })

  it("sends the payout account when the loan type pays to a bank", () => {
    const payload = buildPublicPayload(version, product, {
      ...requiredPersonal,
      "sys-bankName": "9PSB",
      "sys-accountNumber": "0123456789",
    })
    expect(payload.payoutAccount).toEqual({ bankName: "9PSB", accountNumber: "0123456789" })
  })

  it("sends no payout account for a member wallet loan type", () => {
    const payload = buildPublicPayload(version, bare, requiredPersonal)
    expect(payload.payoutAccount).toBeUndefined()
  })

  it("reads the NIN from the identity step", () => {
    const payload = buildPublicPayload(version, product, {
      ...requiredPersonal,
      "sys-kycIdType": "National ID (NIN)",
      "sys-kycIdNumber": "12345678901",
    })
    expect(payload.systemFields.nin).toBe("12345678901")
  })
})

describe("buildPublicForm", () => {
  const dto = {
    id: "frm-1",
    name: "Business Loan",
    shareToken: "abc",
    mfiName: "Lagos Farmers Cooperative",
    mfiLogo: null,
    steps: [],
    loanType: {
      id: "lt-1",
      name: "Business Loan",
      description: null,
      minAmount: 10_000,
      maxAmount: 500_000,
      minDuration: 1,
      maxDuration: 12,
      durationUnit: "MONTHS",
      interestRate: 5,
    },
  }

  it("builds a product that pays to a bank account by default", () => {
    const built = buildPublicForm(dto)!
    expect(built.product.disbursementDestination).toBe("External Account")
  })

  it("leaves the guarantor step out unless the loan type uses external guarantors", () => {
    expect(buildPublicForm(dto)!.version.steps.some((s) => s.kind === "guarantors")).toBe(false)
    const guarded = buildPublicForm({
      ...dto,
      loanType: { ...dto.loanType, requiresGuarantor: true, guarantorType: "EXTERNAL", guarantorCount: 2 },
    })!
    expect(guarded.version.steps.some((s) => s.kind === "guarantors")).toBe(true)
  })

  it("drops uploads the public endpoint cannot accept", () => {
    const built = buildPublicForm({ ...dto, loanType: { ...dto.loanType, requiresKyc: true } })!
    expect(built.version.steps.some((s) => s.kind === "documents")).toBe(false)
    const kyc = built.version.steps.find((s) => s.kind === "kyc")
    expect(kyc?.fields.some((field) => field.type === "file")).toBe(false)
    expect(kyc?.fields.map((field) => field.systemField)).toEqual(["kycIdType", "kycIdNumber"])
  })
})
