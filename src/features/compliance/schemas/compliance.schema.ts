import { z } from "zod"

const phone = z
  .string()
  .trim()
  .regex(/^\+?\d{10,15}$/, "Enter a valid phone number")
const email = z.string().trim().email("Enter a valid email address")
const required = (label: string) => z.string().trim().min(2, `${label} is required`)
const optionalText = z.string().trim()
const digits = (length: number, label: string) =>
  z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{${length}}$`), `${label} must be ${length} digits`)
const isoDate = (label: string) =>
  z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, `Enter a valid ${label.toLowerCase()}`)
    .refine((value) => !Number.isNaN(Date.parse(value)), `Enter a valid ${label.toLowerCase()}`)
const optionalIsoDate = (label: string) =>
  z
    .string()
    .trim()
    .refine(
      (value) => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))),
      `Enter a valid ${label.toLowerCase()}`,
    )
const website = z
  .string()
  .trim()
  .refine((value) => !value || /^(https?:\/\/)?[\w-]+(\.[\w-]+)+\S*$/.test(value), "Enter a valid website")

export const businessInfoSchema = z
  .object({
    businessName: required("Business name"),
    businessType: z.string().trim().min(1, "Choose a business type"),
    businessTypeName: optionalText,
    registrationNumber: required("Registration number"),
    taxId: optionalText,
    address: required("Address"),
    postalAddress: optionalText,
    phone,
    email,
    commencementDate: optionalIsoDate("commencement date"),
    dateIncorporated: optionalIsoDate("incorporation date"),
    natureOfBusiness: required("Nature of business"),
    industrialSector: optionalText,
    website,
    channelType: z.string().trim().min(1, "Choose a channel type"),
    contactFirstName: required("Contact first name"),
    contactLastName: required("Contact last name"),
  })
  // Only a business type of "Other" has to be named; every other choice says what it is.
  .refine((value) => value.businessType !== "Other" || value.businessTypeName.trim().length >= 2, {
    message: "Name the business type",
    path: ["businessTypeName"],
  })

export const participantPersonalSchema = z.object({
  firstName: required("First name"),
  lastName: required("Last name"),
  otherNames: optionalText,
  email,
  phone,
  dateOfBirth: isoDate("date of birth").refine(
    (value) => Date.parse(value) <= Date.now(),
    "Date of birth cannot be in the future",
  ),
  gender: z.string().trim().min(1, "Choose a gender"),
  bvn: digits(11, "BVN"),
  nin: digits(11, "NIN"),
  address: required("Address"),
  city: required("City"),
  nationality: required("Nationality"),
  placeOfBirth: optionalText,
  nextOfKin: required("Next of kin"),
  nextOfKinPhone: phone,
  pep: z.boolean(),
  customerType: z.string().trim().min(1, "Choose a customer type"),
})

export const settlementAccountSchema = z.object({
  bankName: required("Bank"),
  accountNumber: digits(10, "Account number"),
  accountName: required("Account name"),
  accountHolder: required("Account holder"),
})

export { validate, type FieldErrors } from "@/lib/validation/zod"
