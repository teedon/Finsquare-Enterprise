import { ID_TYPES, doc, mockId, newVersion, num, renumber, slotKey, str, systemField as f, systemStep as step } from "@/features/forms/domain/forms"
import type { FormField, FormResponseValue, FormStep, FormVersion } from "@/features/forms/types/form.types"
import type { LoanApplicationForm } from "../types/form.types"
import type { Borrower, DisbursementDestination, LoanProduct, LoanTerms } from "../types/loan.types"

export const GUARANTOR_FIELDS: FormField[] = [
  f("g_type", "Guarantor type", "dropdown", true, true, ["Existing member", "External person"]),
  f("g_name", "Full name", "short_text", true, true), f("g_phone", "Phone number", "phone", true, true), f("g_email", "Email", "email", false),
  f("g_address", "Address", "address", false), f("g_relationship", "Relationship to applicant", "short_text", true, true),
  f("g_occupation", "Occupation / business", "short_text", false), f("g_idType", "Identification type", "dropdown", false, false, ID_TYPES),
  f("g_idNumber", "Identification number", "short_text", false),
].map((x, i) => ({ ...x, order: i }))

export const GUARANTOR_DOC_FIELDS: FormField[] = [
  doc("Guarantor ID", true, "A clear copy of the guarantor's identification."),
  doc("Signed guarantee form", false, "Signed and dated by the guarantor."),
]

/** A document inside a system step needs a stable id, so syncing the form never reshuffles it. */
const systemDoc = (systemField: string, label: string, required: boolean, description = ""): FormField => ({
  ...doc(label, required, description),
  id: `sys-${systemField}`,
  systemField,
})

/** Identity evidence, collected only when the product requires a verified identity (KYC). */
export const KYC_FIELDS = (): FormField[] => [
  f("kycIdType", "Identification type", "dropdown", true, true, ID_TYPES),
  f("kycIdNumber", "Identification number", "short_text", true, true),
  systemDoc("kycNationalId", "National ID", true, "A clear photo of the front and back."),
  systemDoc("kycPassportPhoto", "Passport photograph", true, "A recent passport-style photograph."),
]

/** Where an external payout goes. Only asked for when the product pays to a bank account. */
export const PAYOUT_FIELDS: FormField[] = [
  f("bankName", "Bank name", "short_text", true, true),
  f("accountNumber", "Account number", "short_text", true, true),
]

const PAYOUT_SYSTEM_FIELDS = new Set(PAYOUT_FIELDS.map((field) => field.systemField))

export interface SystemStepOptions {
  custom?: FormStep[]
  docs?: FormField[]
  /** Include the guarantors step. Defaults to false: the product does not ask for guarantors. */
  guarantors?: boolean
  /** Include the identity verification step. Defaults to false. */
  kyc?: boolean
  /** Ask the applicant for the account the loan is paid into. Defaults to false. */
  payoutAccount?: boolean
}

/** The steps a loan application always has, plus the ones this product's rules add. */
export function systemSteps(extra: SystemStepOptions = {}): FormStep[] {
  const loanFields = [
    f("loanAmount", "Loan amount", "currency", true, true), f("loanPurpose", "Loan purpose", "long_text", true, true), f("duration", "Requested duration", "number", true, true),
    ...(extra.payoutAccount ? PAYOUT_FIELDS : []),
  ]
  const steps = [
    step("personal", "Personal Information", [
      f("firstName", "First name", "short_text", true, true), f("lastName", "Last name", "short_text", true, true),
      f("phone", "Phone number", "phone", true, true), f("dob", "Date of birth", "date", true, true),
      f("street", "Street address", "short_text", true, true), f("city", "City", "short_text", true, true),
      f("lga", "LGA", "short_text", true, true), f("state", "State", "short_text", true, true),
      f("email", "Email", "email", false), f("gender", "Gender", "dropdown", false, false, ["Male", "Female", "Other"]),
    ], "The details needed to process a loan application."),
    ...(extra.kyc ? [step("kyc", "Identity verification", KYC_FIELDS(), "Upload the identity documents this loan requires.")] : []),
    step("loan", "Loan Information", loanFields),
    ...(extra.custom ?? []),
    // National ID lives in the identity step, so it is not duplicated in the general documents.
    step("documents", "Documents", extra.docs ?? [doc("Proof of address", true, "Utility bill or tenancy agreement from the last 3 months."), doc("Bank statement", false, "Last 3 months.", ["PDF"], 10)], "Upload the documents requested for this loan."),
    ...(extra.guarantors ? [step("guarantors", "Guarantors", GUARANTOR_FIELDS, "Guarantors do not need a FinSquare account.")] : []),
    step("review", "Review & Submit", []),
  ]
  return renumber(steps)
}

/** Builds the default form with exactly the sections this product uses. */
export function newForm(product: LoanProduct): LoanApplicationForm {
  return {
    id: mockId("frm"), name: `${product.name || "Loan"} application form`, productId: product.id,
    slug: (product.name || "loan").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "loan",
    status: "Draft",
    versions: [newVersion(1, "Draft", systemSteps({
      guarantors: product.requiresGuarantor,
      kyc: product.eligibility.requireKyc,
      payoutAccount: product.disbursementDestination === "External Account",
    }))],
    submissions: 0,
  }
}

/** Inserts a system step after `after` (or before Review) when wanted, and removes it when not. */
function ensureStep(steps: FormStep[], kind: FormStep["kind"], wanted: boolean, make: () => FormStep, after: FormStep["kind"]): FormStep[] {
  const present = steps.some((s) => s.kind === kind)
  if (wanted === present) return steps
  if (!wanted) return steps.filter((s) => s.kind !== kind)
  const anchor = steps.findIndex((s) => s.kind === after)
  const review = steps.findIndex((s) => s.kind === "review")
  const at = anchor >= 0 ? anchor + 1 : review >= 0 ? review : steps.length
  return [...steps.slice(0, at), make(), ...steps.slice(at)]
}

const withPayoutFields = (fields: FormField[], wanted: boolean): FormField[] => {
  const withoutPayout = fields.filter((field) => !PAYOUT_SYSTEM_FIELDS.has(field.systemField ?? ""))
  // Keep any payout fields the administrator already positioned instead of re-appending them.
  if (!wanted) return withoutPayout
  if (withoutPayout.length !== fields.length) return fields
  return [...fields, ...PAYOUT_FIELDS]
}

/**
 * Keeps a working form version honest when a product rule changes: the guarantors step, the identity
 * verification step and the payout account fields follow the product, while every custom step,
 * question, edit and the applicant's own ordering are left untouched.
 */
export function syncFormWithProduct(product: LoanProduct, version: FormVersion): FormVersion {
  let steps = version.steps.map((s) => ({ ...s, fields: [...s.fields] }))
  steps = ensureStep(steps, "kyc", product.eligibility.requireKyc, () => step("kyc", "Identity verification", KYC_FIELDS(), "Upload the identity documents this loan requires."), "personal")
  steps = ensureStep(steps, "guarantors", product.requiresGuarantor, () => step("guarantors", "Guarantors", GUARANTOR_FIELDS, "Guarantors do not need a FinSquare account."), "documents")
  steps = steps.map((s) =>
    s.kind === "loan" ? { ...s, fields: withPayoutFields(s.fields, product.disbursementDestination === "External Account") } : s,
  )
  return { ...version, steps: renumber(steps) }
}

/**
 * The applicant's name from its two parts, falling back to a single legacy `fullName` answer so a
 * form published before the split still maps correctly.
 */
export function applicantName(values: Record<string, FormResponseValue>): { firstName: string; lastName: string } {
  const firstName = str(values["sys-firstName"]).trim()
  const lastName = str(values["sys-lastName"]).trim()
  if (firstName || lastName) return { firstName, lastName }
  const parts = str(values["sys-fullName"]).trim().split(/\s+/).filter(Boolean)
  return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") }
}

/**
 * The applicant's address, from its parts, in the order a postal address reads. Falls back to the
 * legacy single `address` answer.
 */
export function composeAddress(values: Record<string, FormResponseValue>): string {
  const parts = ["sys-street", "sys-city", "sys-lga", "sys-state"].map((key) => str(values[key]).trim())
  return parts.filter(Boolean).join(", ") || str(values["sys-address"]).trim()
}

/** Turns a submitted form into the data the loan service needs. */
export function extractSubmission(version: FormVersion, values: Record<string, FormResponseValue>, product: LoanProduct, members: Borrower[]) {
  const sys = (k: string) => values[`sys-${k}`]
  const member = members.find((m) => m.id === values.__member)
  const custom = version.steps.filter((s) => s.kind === "custom").flatMap((s) => s.fields)
  const occupation = str(values[custom.find((x) => x.type === "short_text" && values[x.id])?.id ?? ""]) || "—"
  const name = applicantName(values)
  const applicant: Borrower = member ?? {
    id: mockId("b"), name: [name.firstName, name.lastName].filter(Boolean).join(" "), phone: str(sys("phone")), email: str(sys("email")) || undefined, type: "External", branch: "Online",
    address: composeAddress(values) || "—", occupation, membershipMonths: 0, savingsBalance: 0, kycVerified: false,
  }
  const terms: LoanTerms = {
    amount: num(sys("loanAmount")), duration: num(sys("duration")), durationUnit: product.durationUnit, interestType: product.interestType, interestRate: product.interestRate,
    applicationFeePct: product.applicationFeePct, deductionModel: product.deductionModel, frequency: product.frequency, graceDays: product.graceDays,
  }
  const gStep = version.steps.find((s) => s.kind === "guarantors")
  // The form no longer asks for an amount: a guarantor stands behind the whole loan.
  const guarantors = product.requiresGuarantor && gStep
    ? Array.from({ length: product.guarantorsRequired }, (_, i) => {
        const g = (k: string) => values[slotKey(`sys-${k}`, i)]
        return {
          guarantor: { id: mockId("g"), name: str(g("g_name")), phone: str(g("g_phone")), relationship: str(g("g_relationship")), type: (g("g_type") === "Existing member" ? "Member" : "External") as "Member" | "External", occupation: str(g("g_occupation")) || "—" },
          amount: terms.amount,
        }
      })
    : []
  // Identity uploads belong to the loan's documents as much as the general ones do.
  const docs = version.steps
    .filter((s) => s.kind === "documents" || s.kind === "kyc")
    .flatMap((s) => s.fields)
    .filter((x) => typeof values[x.id] === "object" && !Array.isArray(values[x.id]))
    .map((x) => x.label)
  const incomeField = custom.find((x) => x.type === "currency" && /income|revenue|salary/i.test(x.label))
  const destination: DisbursementDestination = product.disbursementDestination
  return {
    applicant, terms, purpose: str(sys("loanPurpose")), guarantors, documents: docs,
    employment: applicant.occupation, monthlyIncome: incomeField ? num(values[incomeField.id]) : 0,
    disbursement: {
      destination,
      bankName: str(sys("bankName")).trim() || undefined,
      accountNumber: str(sys("accountNumber")).trim() || undefined,
    },
    identity: { type: str(sys("kycIdType")).trim() || undefined, number: str(sys("kycIdNumber")).trim() || undefined },
  }
}
