import { BUSINESS_DOCUMENTS, PARTICIPANT_DOCUMENTS } from "../constants/compliance-options"
import type {
  BusinessInfo,
  ComplianceApplication,
  Participant,
  SettlementAccount,
} from "../types/compliance-application.types"

export type ComplianceSectionId = "business" | "documents" | "participants" | "settlement" | "additional"

export interface ComplianceSectionProgress {
  id: ComplianceSectionId
  label: string
  complete: boolean
  done: number
  total: number
  /** Human-readable names of what is still outstanding, for the progress card. */
  missing: string[]
}

export interface ComplianceProgress {
  /** 0–100, derived from what is actually filled in. Never seeded or estimated. */
  overall: number
  sections: ComplianceSectionProgress[]
  canSubmit: boolean
  /** Everything outstanding, section by section, for the submit failure message. */
  blockers: string[]
}

const isFilled = (value: string | undefined): boolean => Boolean(value && value.trim())

/** The required business fields, in the order the form asks for them. */
function businessRequirements(business: BusinessInfo): { label: string; value: string }[] {
  const requirements = [
    { label: "Business name", value: business.businessName },
    { label: "Business type", value: business.businessType },
    { label: "Registration number", value: business.registrationNumber },
    { label: "Address", value: business.address },
    { label: "Phone number", value: business.phone },
    { label: "Email", value: business.email },
    { label: "Nature of business", value: business.natureOfBusiness },
    { label: "Channel type", value: business.channelType },
    { label: "Contact first name", value: business.contactFirstName },
    { label: "Contact last name", value: business.contactLastName },
  ]
  // "Other" is the only type that has to be named, so the field is only required there.
  if (business.businessType === "Other") {
    requirements.splice(2, 0, { label: "Business type name", value: business.businessTypeName })
  }
  return requirements
}

/** What one participant still owes: personal details first, then required documents. */
export function participantMissing(participant: Participant): string[] {
  const personal = participant.personal
  const details = [
    { label: "First name", value: personal.firstName },
    { label: "Last name", value: personal.lastName },
    { label: "Email", value: personal.email },
    { label: "Phone", value: personal.phone },
    { label: "Date of birth", value: personal.dateOfBirth },
    { label: "Gender", value: personal.gender },
    { label: "BVN", value: personal.bvn },
    { label: "NIN", value: personal.nin },
    { label: "Address", value: personal.address },
    { label: "City", value: personal.city },
    { label: "Nationality", value: personal.nationality },
    { label: "Next of kin", value: personal.nextOfKin },
    { label: "Next of kin phone", value: personal.nextOfKinPhone },
    { label: "Customer type", value: personal.customerType },
  ]
    .filter((field) => !isFilled(field.value))
    .map((field) => field.label)

  const documents = PARTICIPANT_DOCUMENTS.filter(
    (document) => document.required && !participant.documents[document.key],
  ).map((document) => document.label)

  if (!participant.roles.length) details.push("Role (director, signatory or both)")

  return [...details, ...documents]
}

export function participantComplete(participant: Participant): boolean {
  return participantMissing(participant).length === 0
}

export function participantName(participant: Participant): string {
  const name = [participant.personal.firstName, participant.personal.lastName].filter(Boolean).join(" ")
  return name || "Unnamed participant"
}

function businessSection(business: BusinessInfo): ComplianceSectionProgress {
  const requirements = businessRequirements(business)
  const missing = requirements.filter((requirement) => !isFilled(requirement.value)).map((requirement) => requirement.label)
  return {
    id: "business",
    label: "Business information",
    complete: missing.length === 0,
    done: requirements.length - missing.length,
    total: requirements.length,
    missing,
  }
}

function documentsSection(application: ComplianceApplication): ComplianceSectionProgress {
  const required = BUSINESS_DOCUMENTS.filter((document) => document.required)
  const missing = required
    .filter((document) => !application.businessDocuments[document.key])
    .map((document) => document.label)
  return {
    id: "documents",
    label: "Business documents",
    complete: missing.length === 0,
    done: required.length - missing.length,
    total: required.length,
    missing,
  }
}

function participantsSection(participants: Participant[]): ComplianceSectionProgress {
  const complete = participants.filter(participantComplete)
  const missing: string[] = []
  if (!participants.length) {
    missing.push("Add at least one director or signatory")
  } else {
    for (const participant of participants) {
      const outstanding = participantMissing(participant)
      if (outstanding.length) missing.push(`${participantName(participant)}: ${outstanding.join(", ")}`)
    }
    if (!participants.some((participant) => participant.roles.includes("Signatory"))) {
      missing.push("Tag at least one participant as a signatory")
    }
  }
  const hasSignatory = participants.some((participant) => participant.roles.includes("Signatory"))
  return {
    id: "participants",
    label: "Participants",
    complete: participants.length > 0 && complete.length === participants.length && hasSignatory,
    done: complete.length,
    // An empty list still has one thing to do, so the section can never read as complete.
    total: Math.max(1, participants.length),
    missing,
  }
}

function settlementSection(settlement: SettlementAccount): ComplianceSectionProgress {
  const required = [
    { label: "Bank", value: settlement.bankName },
    { label: "Account number", value: /^\d{10}$/.test(settlement.accountNumber) ? settlement.accountNumber : "" },
    { label: "Account name", value: settlement.accountName },
    { label: "Account holder", value: settlement.accountHolder },
  ]
  const missing = required.filter((field) => !isFilled(field.value)).map((field) => field.label)
  return {
    id: "settlement",
    label: "Settlement account",
    complete: missing.length === 0,
    done: required.length - missing.length,
    total: required.length,
    missing,
  }
}

function additionalSection(application: ComplianceApplication): ComplianceSectionProgress {
  const requests = application.additional.requests
  const outstanding = requests.filter((request) => !request.resolvedAt && !request.response)
  return {
    id: "additional",
    label: "Additional information",
    complete: outstanding.length === 0,
    done: requests.length - outstanding.length,
    total: requests.length,
    missing: outstanding.map((request) => request.item),
  }
}

/**
 * The whole compliance picture: one percentage derived from real state, plus what each section
 * still needs. `settlement` lives on the community's corporate details, which is why it is passed in
 * rather than read from the application.
 */
export function complianceProgress(
  application: ComplianceApplication,
  settlement: SettlementAccount,
): ComplianceProgress {
  const sections = [
    businessSection(application.business),
    documentsSection(application),
    participantsSection(application.participants),
    settlementSection(settlement),
    additionalSection(application),
  ]
  const total = sections.reduce((sum, section) => sum + section.total, 0)
  const done = sections.reduce((sum, section) => sum + section.done, 0)
  const overall = total === 0 ? 0 : Math.round((done / total) * 100)
  return {
    overall,
    sections,
    canSubmit: sections.every((section) => section.complete),
    blockers: sections.flatMap((section) => section.missing),
  }
}
