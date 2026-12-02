import { describe, expect, it } from "vitest"
import { complianceProgress, participantMissing, participantComplete } from "./progress"
import {
  emptyBusinessInfo,
  emptyComplianceApplication,
  type BusinessInfo,
  type ComplianceApplication,
  type DocumentRef,
  type Participant,
  type ParticipantRole,
  type SettlementAccount,
} from "../types/compliance-application.types"

const document: DocumentRef = { url: "https://files.example/doc.pdf", fileName: "doc.pdf", uploadedAt: "2025-01-01T00:00:00.000Z" }

const business = (over: Partial<BusinessInfo> = {}): BusinessInfo => ({
  ...emptyBusinessInfo(),
  businessName: "Lagos Farmers Ltd",
  businessType: "Limited liability company",
  registrationNumber: "RC-1048223",
  address: "12 Agric Road, Ikeja",
  phone: "+2348012345678",
  email: "info@lagosfarmers.ng",
  natureOfBusiness: "Agricultural produce trading",
  channelType: "Physical branch",
  contactFirstName: "Ada",
  contactLastName: "Okoye",
  ...over,
})

const participant = (roles: ParticipantRole[] = ["Signatory"]): Participant => ({
  id: `participant-${roles.join("-")}`,
  roles,
  personal: {
    firstName: "Ada",
    lastName: "Okoye",
    otherNames: "",
    email: "ada@lagosfarmers.ng",
    phone: "+2348012345678",
    dateOfBirth: "1990-02-01",
    gender: "Female",
    bvn: "12345678901",
    nin: "12345678901",
    address: "12 Market Road",
    city: "Ikeja",
    nationality: "Nigeria",
    placeOfBirth: "",
    nextOfKin: "Chidi Okoye",
    nextOfKinPhone: "+2348012345679",
    pep: false,
    customerType: "Individual",
  },
  documents: { passport: document, idCardFront: document, idCardBack: document },
})

const settlement = (over: Partial<SettlementAccount> = {}): SettlementAccount => ({
  bankName: "9PSB",
  accountNumber: "0123456789",
  accountName: "Lagos Farmers Ltd",
  accountHolder: "Lagos Farmers Ltd",
  ...over,
})

const application = (over: Partial<ComplianceApplication> = {}): ComplianceApplication => ({
  ...emptyComplianceApplication(),
  business: business(),
  businessDocuments: {
    cacCertificate: document,
    scumlCertificate: document,
    proofOfAddress: document,
    regulatoryLicense: document,
    utilityBill: document,
  },
  participants: [participant()],
  ...over,
})

describe("compliance progress", () => {
  it("reports an empty application as not started rather than guessing a value", () => {
    const progress = complianceProgress(emptyComplianceApplication(), settlement({ bankName: "", accountNumber: "", accountName: "", accountHolder: "" }))
    expect(progress.overall).toBe(0)
    expect(progress.canSubmit).toBe(false)
    expect(progress.blockers.length).toBeGreaterThan(0)
  })

  it("reaches 100% and becomes submittable when everything required is present", () => {
    const progress = complianceProgress(application(), settlement())
    expect(progress.overall).toBe(100)
    expect(progress.canSubmit).toBe(true)
    expect(progress.blockers).toEqual([])
  })

  it("only asks for the business type name when the type is Other", () => {
    const named = complianceProgress(application({ business: business({ businessType: "Other", businessTypeName: "" }) }), settlement())
    expect(named.canSubmit).toBe(false)
    expect(named.blockers).toContain("Business type name")

    const other = complianceProgress(
      application({ business: business({ businessType: "Other", businessTypeName: "Farming cooperative" }) }),
      settlement(),
    )
    expect(other.canSubmit).toBe(true)
  })

  it("counts only required business documents", () => {
    const remaining = { ...application().businessDocuments }
    delete remaining.utilityBill
    const progress = complianceProgress(application({ businessDocuments: remaining }), settlement())
    const documents = progress.sections.find((section) => section.id === "documents")
    expect(documents?.done).toBe(4)
    expect(documents?.total).toBe(5)
    expect(progress.canSubmit).toBe(false)
    expect(progress.blockers).toContain("Utility bill")
  })

  it("requires at least one participant", () => {
    const progress = complianceProgress(application({ participants: [] }), settlement())
    const section = progress.sections.find((entry) => entry.id === "participants")
    expect(section?.complete).toBe(false)
    expect(section?.done).toBe(0)
    expect(progress.blockers.join(" ")).toMatch(/at least one director or signatory/i)
  })

  it("requires a signatory even when every participant is complete", () => {
    const progress = complianceProgress(application({ participants: [participant(["Director"])] }), settlement())
    expect(progress.canSubmit).toBe(false)
    expect(progress.blockers).toContain("Tag at least one participant as a signatory")
  })

  it("treats one person holding both roles as a single record", () => {
    const both = participant(["Director", "Signatory"])
    const progress = complianceProgress(application({ participants: [both] }), settlement())
    const section = progress.sections.find((entry) => entry.id === "participants")
    expect(application({ participants: [both] }).participants).toHaveLength(1)
    expect(section?.done).toBe(1)
    expect(section?.total).toBe(1)
    expect(progress.canSubmit).toBe(true)
  })

  it("names the participant and what they still owe", () => {
    const incomplete: Participant = { ...participant(), personal: { ...participant().personal, bvn: "" } }
    const progress = complianceProgress(application({ participants: [incomplete] }), settlement())
    expect(progress.blockers.join(" ")).toMatch(/Ada Okoye: BVN/)
  })

  it("rejects a settlement account number that is not ten digits", () => {
    const progress = complianceProgress(application(), settlement({ accountNumber: "12345" }))
    const section = progress.sections.find((entry) => entry.id === "settlement")
    expect(section?.complete).toBe(false)
    expect(progress.canSubmit).toBe(false)
  })

  it("reports an unanswered reviewer request as outstanding", () => {
    const withRequest = application({
      additional: {
        requests: [{ id: "r1", item: "Board resolution", requestedAt: "2025-02-01T00:00:00.000Z" }],
        extraDocuments: [],
      },
    })
    const progress = complianceProgress(withRequest, settlement())
    expect(progress.canSubmit).toBe(false)
    expect(progress.blockers).toContain("Board resolution")
  })

  it("clears a reviewer request once a response is attached", () => {
    const answered = application({
      additional: {
        requests: [
          {
            id: "r1",
            item: "Board resolution",
            requestedAt: "2025-02-01T00:00:00.000Z",
            resolvedAt: "2025-02-02T00:00:00.000Z",
            response: document,
          },
        ],
        extraDocuments: [],
      },
    })
    expect(complianceProgress(answered, settlement()).canSubmit).toBe(true)
  })
})

describe("participant completeness", () => {
  it("accepts a participant with the required details and documents", () => {
    expect(participantMissing(participant())).toEqual([])
    expect(participantComplete(participant())).toBe(true)
  })

  it("asks for a role when none is tagged", () => {
    expect(participantMissing(participant([]))).toContain("Role (director, signatory or both)")
  })

  it("asks for the required identity documents", () => {
    const missing = participantMissing({ ...participant(), documents: { passport: document } })
    expect(missing).toEqual(["ID card (front)", "ID card (back)"])
  })
})
