import { useState } from "react"
import { Field, SelectField } from "@/components/ui"
import { CUSTOMER_TYPES, GENDERS, NATIONALITIES, PARTICIPANT_DOCUMENTS } from "../constants/compliance-options"
import { participantPersonalSchema, validate, type FieldErrors } from "../schemas/compliance.schema"
import {
  PARTICIPANT_ROLES,
  type Participant,
  type ParticipantDocumentKey,
  type ParticipantPersonalInfo,
  type ParticipantRole,
} from "../types/compliance-application.types"
import DocumentSlot from "./DocumentSlot"

interface Props {
  participant: Participant
  onChange: (participant: Participant) => void
  onDone: () => void
}

/**
 * One participant's personal details and documents. The role is a pair of toggles rather than a
 * choice, because a director can also be a signatory and is still one record.
 */
export default function ParticipantEditor({ participant, onChange, onDone }: Props) {
  const [errors, setErrors] = useState<FieldErrors>({})
  const personal = participant.personal

  const setPersonal = (key: keyof ParticipantPersonalInfo) => (value: string | boolean) =>
    onChange({ ...participant, personal: { ...personal, [key]: value } })

  const toggleRole = (role: ParticipantRole) => {
    const has = participant.roles.includes(role)
    const roles = has ? participant.roles.filter((current) => current !== role) : [...participant.roles, role]
    onChange({ ...participant, roles })
  }

  const text = (key: keyof ParticipantPersonalInfo, label: string, options: { type?: string; placeholder?: string } = {}) => (
    <div>
      <Field
        label={label}
        value={String(personal[key] ?? "")}
        type={options.type}
        placeholder={options.placeholder}
        onChange={setPersonal(key)}
      />
      {errors[key] && <small className="field-error">{errors[key]}</small>}
    </div>
  )

  const setDocument = (key: ParticipantDocumentKey, value: Participant["documents"][ParticipantDocumentKey]) => {
    const documents = { ...participant.documents }
    if (value) documents[key] = value
    else delete documents[key]
    onChange({ ...participant, documents })
  }

  const save = () => {
    const found = validate(participantPersonalSchema, personal)
    if (!participant.roles.length) found.roles = "Tag this participant as a director, a signatory, or both"
    setErrors(found)
    if (!Object.keys(found).length) onDone()
  }

  return (
    <div className="compliance-participant-editor">
      <div className="compliance-role-picker">
        <span>Role</span>
        <div>
          {PARTICIPANT_ROLES.map((role) => {
            const on = participant.roles.includes(role)
            return (
              <button
                key={role}
                type="button"
                aria-pressed={on}
                className={`compliance-role ${on ? "on" : ""}`}
                onClick={() => toggleRole(role)}
              >
                {role}
              </button>
            )
          })}
        </div>
        {errors.roles && <small className="field-error">{errors.roles}</small>}
      </div>

      <h4 className="compliance-group-title">Personal information</h4>
      <div className="form-grid">
        {text("firstName", "First name")}
        {text("lastName", "Last name")}
        {text("otherNames", "Other names")}
        {text("dateOfBirth", "Date of birth", { type: "date" })}
        <div>
          <SelectField
            label="Gender"
            value={personal.gender}
            options={GENDERS}
            placeholder="Choose a gender"
            onChange={setPersonal("gender")}
          />
          {errors.gender && <small className="field-error">{errors.gender}</small>}
        </div>
        {text("email", "Email")}
        {text("phone", "Phone", { placeholder: "+234" })}
        {text("bvn", "BVN", { placeholder: "11 digits" })}
        {text("nin", "NIN", { placeholder: "11 digits" })}
        {text("address", "Address")}
        {text("city", "City")}
        <div>
          <SelectField
            label="Nationality"
            value={personal.nationality}
            options={NATIONALITIES}
            placeholder="Choose a nationality"
            onChange={setPersonal("nationality")}
          />
          {errors.nationality && <small className="field-error">{errors.nationality}</small>}
        </div>
        {text("placeOfBirth", "Place of birth")}
        {text("nextOfKin", "Next of kin")}
        {text("nextOfKinPhone", "Next of kin phone", { placeholder: "+234" })}
        <div>
          <SelectField
            label="Customer type"
            value={personal.customerType}
            options={CUSTOMER_TYPES}
            placeholder="Choose a customer type"
            onChange={setPersonal("customerType")}
          />
          {errors.customerType && <small className="field-error">{errors.customerType}</small>}
        </div>
        <div>
          <SelectField
            label="Politically exposed person"
            value={personal.pep ? "Yes" : "No"}
            options={["No", "Yes"]}
            onChange={(next) => setPersonal("pep")(next === "Yes")}
          />
        </div>
      </div>

      <h4 className="compliance-group-title">Documents</h4>
      <div className="compliance-docs">
        {PARTICIPANT_DOCUMENTS.map((document) => (
          <DocumentSlot
            key={document.key}
            label={document.label}
            required={document.required}
            folder="finsquare/enterprise/compliance-participants"
            value={participant.documents[document.key]}
            onChange={(value) => setDocument(document.key, value)}
          />
        ))}
      </div>

      <div className="compliance-step-actions">
        <button type="button" className="btn btn-primary" onClick={save}>
          Done
        </button>
      </div>
    </div>
  )
}
