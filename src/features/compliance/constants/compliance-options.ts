import {
  BUSINESS_DOCUMENT_KEYS,
  PARTICIPANT_DOCUMENT_KEYS,
  type BusinessDocumentKey,
  type ParticipantDocumentKey,
} from "../types/compliance-application.types"

/**
 * Every dropdown the compliance form offers. They are conventional financial-institution lists,
 * kept here so a correction is one edit rather than a hunt through components.
 */
export const BUSINESS_TYPES = [
  "Sole proprietorship",
  "Limited liability company",
  "Partnership",
  "Cooperative",
  "Non-governmental organization",
  "Public sector entity",
  "Other",
]

export const INDUSTRIAL_SECTORS = [
  "Agriculture",
  "Manufacturing",
  "Trade and commerce",
  "Services",
  "Construction",
  "Transport and logistics",
  "Financial services",
  "Oil and gas",
  "Information technology",
  "Health",
  "Education",
  "Real estate",
  "Other",
]

export const CHANNEL_TYPES = [
  "Physical branch",
  "Web portal",
  "Mobile application",
  "USSD",
  "API integration",
  "Agent network",
  "Other",
]

export const CUSTOMER_TYPES = ["Individual", "SME", "Corporate", "Government", "Mixed"]

export const NATIONALITIES = [
  "Nigeria",
  "Ghana",
  "Kenya",
  "South Africa",
  "Benin",
  "Cameroon",
  "Côte d'Ivoire",
  "Niger",
  "Togo",
  "United Kingdom",
  "United States",
  "Other",
]

export const GENDERS = ["Male", "Female", "Other"]

export const PEP_OPTIONS = ["No", "Yes"]

export interface DocumentRequirement<TKey extends string> {
  key: TKey
  label: string
  /** The form cannot be submitted while a required slot is empty. */
  required: boolean
  hint?: string
}

export const BUSINESS_DOCUMENTS: DocumentRequirement<BusinessDocumentKey>[] = [
  {
    key: "cacCertificate",
    label: "CAC certificate",
    required: true,
    hint: "Certificate of incorporation or registration",
  },
  { key: "scumlCertificate", label: "SCUML certificate", required: true },
  { key: "proofOfAddress", label: "Proof of address", required: true },
  { key: "regulatoryLicense", label: "Regulatory licence", required: true },
  { key: "utilityBill", label: "Utility bill", required: true },
]

export const PARTICIPANT_DOCUMENTS: DocumentRequirement<ParticipantDocumentKey>[] = [
  { key: "passport", label: "Passport photograph", required: true },
  { key: "idCardFront", label: "ID card (front)", required: true },
  { key: "idCardBack", label: "ID card (back)", required: true },
  { key: "signature", label: "Signature", required: false },
  { key: "utilityBill", label: "Utility bill", required: false },
  { key: "proofOfAddress", label: "Proof of address", required: false },
]

export const REQUIRED_BUSINESS_DOCUMENTS = BUSINESS_DOCUMENTS.filter((document) => document.required)
export const REQUIRED_PARTICIPANT_DOCUMENTS = PARTICIPANT_DOCUMENTS.filter((document) => document.required)

/** Guards the persisted shape: a stale or hand-edited slice can never smuggle in an unknown key. */
export const BUSINESS_DOCUMENT_KEY_SET = new Set<string>(BUSINESS_DOCUMENT_KEYS)
export const PARTICIPANT_DOCUMENT_KEY_SET = new Set<string>(PARTICIPANT_DOCUMENT_KEYS)
