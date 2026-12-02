import { describe, expect, it } from "vitest"
import {
  businessInfoSchema,
  participantPersonalSchema,
  settlementAccountSchema,
  validate,
} from "./compliance.schema"

const business = {
  businessName: "Lagos Farmers Ltd",
  businessType: "Limited liability company",
  businessTypeName: "",
  registrationNumber: "RC-1048223",
  taxId: "",
  address: "12 Agric Road, Ikeja",
  postalAddress: "",
  phone: "+2348012345678",
  email: "info@lagosfarmers.ng",
  commencementDate: "2014-04-01",
  dateIncorporated: "2014-03-11",
  natureOfBusiness: "Agricultural produce trading",
  industrialSector: "Agriculture",
  website: "https://lagosfarmers.ng",
  channelType: "Physical branch",
  contactFirstName: "Ada",
  contactLastName: "Okoye",
}

const participant = {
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
}

describe("business information schema", () => {
  it("accepts a complete business", () => {
    expect(validate(businessInfoSchema, business)).toEqual({})
  })

  it("requires the identifying fields", () => {
    const errors = validate(businessInfoSchema, { ...business, businessName: "", registrationNumber: "" })
    expect(errors.businessName).toBeTruthy()
    expect(errors.registrationNumber).toBeTruthy()
  })

  it("requires a business type", () => {
    expect(validate(businessInfoSchema, { ...business, businessType: "" }).businessType).toBeTruthy()
  })

  it("only demands a type name when the type is Other", () => {
    expect(validate(businessInfoSchema, { ...business, businessType: "Other", businessTypeName: "" }).businessTypeName).toBeTruthy()
    expect(validate(businessInfoSchema, { ...business, businessType: "Other", businessTypeName: "Cooperative" }).businessTypeName).toBeUndefined()
    expect(validate(businessInfoSchema, { ...business, businessTypeName: "" }).businessTypeName).toBeUndefined()
  })

  it("rejects a malformed email, phone and website", () => {
    const errors = validate(businessInfoSchema, { ...business, email: "ada", phone: "123", website: "not a url" })
    expect(errors.email).toBeTruthy()
    expect(errors.phone).toBeTruthy()
    expect(errors.website).toBeTruthy()
  })

  it("rejects a malformed date but accepts an empty optional one", () => {
    expect(validate(businessInfoSchema, { ...business, dateIncorporated: "11/03/2014" }).dateIncorporated).toBeTruthy()
    expect(validate(businessInfoSchema, { ...business, dateIncorporated: "" }).dateIncorporated).toBeUndefined()
  })
})

describe("participant schema", () => {
  it("accepts a complete participant", () => {
    expect(validate(participantPersonalSchema, participant)).toEqual({})
  })

  it("rejects a BVN or NIN that is not eleven digits", () => {
    const errors = validate(participantPersonalSchema, { ...participant, bvn: "1234", nin: "abcdefghijk" })
    expect(errors.bvn).toBeTruthy()
    expect(errors.nin).toBeTruthy()
  })

  it("rejects a date of birth in the future", () => {
    const future = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
    expect(validate(participantPersonalSchema, { ...participant, dateOfBirth: future }).dateOfBirth).toBeTruthy()
  })

  it("requires a gender and a customer type", () => {
    const errors = validate(participantPersonalSchema, { ...participant, gender: "", customerType: "" })
    expect(errors.gender).toBeTruthy()
    expect(errors.customerType).toBeTruthy()
  })
})

describe("settlement account schema", () => {
  const settlement = { bankName: "9PSB", accountNumber: "0123456789", accountName: "Lagos Farmers Ltd", accountHolder: "Lagos Farmers Ltd" }

  it("accepts a ten digit account", () => {
    expect(validate(settlementAccountSchema, settlement)).toEqual({})
  })

  it("rejects an account number that is not ten digits", () => {
    expect(validate(settlementAccountSchema, { ...settlement, accountNumber: "12345" }).accountNumber).toBeTruthy()
    expect(validate(settlementAccountSchema, { ...settlement, accountNumber: "0123456789a" }).accountNumber).toBeTruthy()
  })

  it("requires the bank and account name", () => {
    const errors = validate(settlementAccountSchema, { ...settlement, bankName: "", accountName: "" })
    expect(errors.bankName).toBeTruthy()
    expect(errors.accountName).toBeTruthy()
  })
})
