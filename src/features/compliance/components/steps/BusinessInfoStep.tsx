import { Field, SelectField } from "@/components/ui"
import { BUSINESS_TYPES, CHANNEL_TYPES, INDUSTRIAL_SECTORS } from "../../constants/compliance-options"
import type { FieldErrors } from "../../schemas/compliance.schema"
import type { BusinessInfo } from "../../types/compliance-application.types"

interface Props {
  value: BusinessInfo
  onChange: (value: BusinessInfo) => void
  errors: FieldErrors
}

/** Section 1: everything the institution needs to identify the business itself. */
export default function BusinessInfoStep({ value, onChange, errors }: Props) {
  const text = (key: keyof BusinessInfo, label: string, options: { type?: string; placeholder?: string; multiline?: boolean } = {}) => (
    <div>
      <Field
        label={label}
        value={value[key] as string}
        type={options.type}
        multiline={options.multiline}
        placeholder={options.placeholder}
        onChange={(next) => onChange({ ...value, [key]: next })}
      />
      {errors[key] && <small className="field-error">{errors[key]}</small>}
    </div>
  )

  return (
    <div className="compliance-step">
      <h3>Business information</h3>
      <p className="compliance-step-note">
        Enter the details exactly as they appear on your registration documents. Everything here is editable until
        you submit.
      </p>

      <div className="form-grid">
        {text("businessName", "Business name")}
        <div>
          <SelectField
            label="Business type"
            value={value.businessType}
            options={BUSINESS_TYPES}
            placeholder="Choose a business type"
            onChange={(next) => onChange({ ...value, businessType: next })}
          />
          {errors.businessType && <small className="field-error">{errors.businessType}</small>}
        </div>
        {value.businessType === "Other" && text("businessTypeName", "Business type name", { placeholder: "Describe the type" })}
        {text("registrationNumber", "Registration number", { placeholder: "e.g. RC-1048223" })}
        {text("taxId", "Tax identification number")}
        {text("dateIncorporated", "Date incorporated", { type: "date" })}
        {text("commencementDate", "Commencement date", { type: "date" })}
      </div>

      <h4 className="compliance-group-title">Contact and location</h4>
      <div className="form-grid">
        {text("phone", "Phone number", { placeholder: "+234" })}
        {text("email", "Email")}
        {text("website", "Website", { placeholder: "https://" })}
        {text("postalAddress", "Postal address")}
        {text("contactFirstName", "Contact first name")}
        {text("contactLastName", "Contact last name")}
        <div className="form-grid-wide">{text("address", "Address", { multiline: true })}</div>
      </div>

      <h4 className="compliance-group-title">Operations</h4>
      <div className="form-grid">
        <div>
          <SelectField
            label="Industrial sector"
            value={value.industrialSector}
            options={INDUSTRIAL_SECTORS}
            placeholder="Choose a sector"
            onChange={(next) => onChange({ ...value, industrialSector: next })}
          />
          {errors.industrialSector && <small className="field-error">{errors.industrialSector}</small>}
        </div>
        <div>
          <SelectField
            label="Channel type"
            value={value.channelType}
            options={CHANNEL_TYPES}
            placeholder="Choose a channel"
            onChange={(next) => onChange({ ...value, channelType: next })}
          />
          {errors.channelType && <small className="field-error">{errors.channelType}</small>}
        </div>
        <div className="form-grid-wide">
          {text("natureOfBusiness", "Nature of business", { multiline: true, placeholder: "What the business does" })}
        </div>
      </div>
    </div>
  )
}
