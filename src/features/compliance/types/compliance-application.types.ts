import type { CorporateAccountDetails } from "@/features/onboarding/types"

/**
 * One participant can be a director, a signatory, or both. The roles say what the person is
 * authorised to do; the record itself is a single human being and is never duplicated to hold
 * two roles.
 */
export const PARTICIPANT_ROLES = ["Director", "Signatory"] as const
export type ParticipantRole = (typeof PARTICIPANT_ROLES)[number]

export const BUSINESS_DOCUMENT_KEYS = [
  "cacCertificate",
  "scumlCertificate",
  "proofOfAddress",
  "regulatoryLicense",
  "utilityBill",
] as const
export type BusinessDocumentKey = (typeof BUSINESS_DOCUMENT_KEYS)[number]

export const PARTICIPANT_DOCUMENT_KEYS = [
  "passport",
  "idCardFront",
  "idCardBack",
  "signature",
  "utilityBill",
  "proofOfAddress",
] as const
export type ParticipantDocumentKey = (typeof PARTICIPANT_DOCUMENT_KEYS)[number]

/** A file the administrator uploaded through the signed Cloudinary flow. */
export interface DocumentRef {
  url: string
  fileName: string
  uploadedAt: string
}

export interface BusinessInfo {
  businessName: string
  businessType: string
  /** Only meaningful when the business type is "Other"; the schema requires it there. */
  businessTypeName: string
  registrationNumber: string
  taxId: string
  address: string
  postalAddress: string
  phone: string
  email: string
  commencementDate: string
  dateIncorporated: string
  natureOfBusiness: string
  industrialSector: string
  website: string
  channelType: string
  contactFirstName: string
  contactLastName: string
}

export interface ParticipantPersonalInfo {
  firstName: string
  lastName: string
  otherNames: string
  email: string
  phone: string
  dateOfBirth: string
  gender: string
  bvn: string
  nin: string
  address: string
  city: string
  nationality: string
  placeOfBirth: string
  nextOfKin: string
  nextOfKinPhone: string
  pep: boolean
  customerType: string
}

export interface Participant {
  id: string
  roles: ParticipantRole[]
  personal: ParticipantPersonalInfo
  documents: Partial<Record<ParticipantDocumentKey, DocumentRef>>
}

/** Something the reviewer asked for after the application was submitted. */
export interface InfoRequest {
  id: string
  item: string
  note?: string
  requestedAt: string
  resolvedAt?: string
  response?: DocumentRef
}

export interface AdditionalInformation {
  requests: InfoRequest[]
  /** Anything the administrator chose to attach beyond what was asked for. */
  extraDocuments: DocumentRef[]
}

export type ComplianceApplicationStatus = "draft" | "submitted"

export interface ComplianceApplication {
  status: ComplianceApplicationStatus
  business: BusinessInfo
  businessDocuments: Partial<Record<BusinessDocumentKey, DocumentRef>>
  participants: Participant[]
  additional: AdditionalInformation
  submittedAt?: string
}

/** The settlement account the corporate wallet pays out to. */
export interface SettlementAccount {
  bankName: string
  accountNumber: string
  accountName: string
  accountHolder: string
}

export function emptyBusinessInfo(): BusinessInfo {
  return {
    businessName: "",
    businessType: "",
    businessTypeName: "",
    registrationNumber: "",
    taxId: "",
    address: "",
    postalAddress: "",
    phone: "",
    email: "",
    commencementDate: "",
    dateIncorporated: "",
    natureOfBusiness: "",
    industrialSector: "",
    website: "",
    channelType: "",
    contactFirstName: "",
    contactLastName: "",
  }
}

export function emptyParticipantPersonalInfo(): ParticipantPersonalInfo {
  return {
    firstName: "",
    lastName: "",
    otherNames: "",
    email: "",
    phone: "",
    dateOfBirth: "",
    gender: "",
    bvn: "",
    nin: "",
    address: "",
    city: "",
    nationality: "Nigeria",
    placeOfBirth: "",
    nextOfKin: "",
    nextOfKinPhone: "",
    pep: false,
    customerType: "",
  }
}

/** A fresh participant, tagged with the role the administrator started from. */
export function createParticipant(roles: ParticipantRole[] = ["Director"]): Participant {
  return {
    id: `participant-${crypto.randomUUID()}`,
    roles: [...roles],
    personal: emptyParticipantPersonalInfo(),
    documents: {},
  }
}

export function emptyComplianceApplication(): ComplianceApplication {
  return {
    status: "draft",
    business: emptyBusinessInfo(),
    businessDocuments: {},
    participants: [],
    additional: { requests: [], extraDocuments: [] },
  }
}

/** The settlement fields the wizard owns; the rest of `CorporateAccountDetails` stays untouched. */
export function settlementFrom(details: CorporateAccountDetails): SettlementAccount {
  return {
    bankName: details.bankName,
    accountNumber: details.accountNumber,
    accountName: details.accountName,
    accountHolder: details.accountHolder,
  }
}

export function withSettlement(
  details: CorporateAccountDetails,
  settlement: SettlementAccount,
): CorporateAccountDetails {
  return { ...details, ...settlement }
}
