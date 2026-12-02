import { Badge, Button } from "@/components/ui"
import { Check } from "@/icons"
import { BUSINESS_DOCUMENTS, PARTICIPANT_DOCUMENTS } from "../../constants/compliance-options"
import { participantName } from "../../domain/progress"
import type { ComplianceProgress } from "../../domain/progress"
import type {
  BusinessInfo,
  ComplianceApplication,
  SettlementAccount,
} from "../../types/compliance-application.types"

interface Props {
  application: ComplianceApplication
  settlement: SettlementAccount
  progress: ComplianceProgress
  onEdit: (sectionId: ComplianceProgress["sections"][number]["id"]) => void
}

const BUSINESS_ROWS: { key: keyof BusinessInfo; label: string }[] = [
  { key: "businessName", label: "Business name" },
  { key: "businessType", label: "Business type" },
  { key: "businessTypeName", label: "Business type name" },
  { key: "registrationNumber", label: "Registration number" },
  { key: "taxId", label: "Tax ID" },
  { key: "address", label: "Address" },
  { key: "postalAddress", label: "Postal address" },
  { key: "phone", label: "Phone" },
  { key: "email", label: "Email" },
  { key: "commencementDate", label: "Commencement date" },
  { key: "dateIncorporated", label: "Date incorporated" },
  { key: "natureOfBusiness", label: "Nature of business" },
  { key: "industrialSector", label: "Industrial sector" },
  { key: "website", label: "Website" },
  { key: "channelType", label: "Channel type" },
  { key: "contactFirstName", label: "Contact first name" },
  { key: "contactLastName", label: "Contact last name" },
]

const value = (input: string) => (input.trim() ? input : "—")

/** Section 5: everything that was entered, in one place, with a jump back to any section. */
export default function ReviewStep({ application, settlement, progress, onEdit }: Props) {
  const section = (id: string) => progress.sections.find((entry) => entry.id === id)

  return (
    <div className="compliance-step">
      <h3>Review and submit</h3>
      <p className="compliance-step-note">
        Check everything below. You can still change any section, and you can keep updating while the review is in
        progress.
      </p>

      {!progress.canSubmit && (
        <div className="compliance-blockers">
          <b>Before you can submit</b>
          <ul>
            {progress.blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        </div>
      )}

      <section className="compliance-review">
        <header>
          <div>
            <b>Business information</b>
            <small>{section("business")?.done} of {section("business")?.total} required fields</small>
          </div>
          <Button variant="secondary" onClick={() => onEdit("business")}>Edit</Button>
        </header>
        <dl>
          {BUSINESS_ROWS.filter((row) => row.key !== "businessTypeName" || application.business.businessType === "Other").map(
            (row) => (
              <div key={row.key}>
                <dt>{row.label}</dt>
                <dd>{value(application.business[row.key])}</dd>
              </div>
            ),
          )}
        </dl>
      </section>

      <section className="compliance-review">
        <header>
          <div>
            <b>Business documents</b>
            <small>
              {section("documents")?.done} of {section("documents")?.total} uploaded
            </small>
          </div>
          <Button variant="secondary" onClick={() => onEdit("documents")}>Edit</Button>
        </header>
        <ul className="compliance-review-docs">
          {BUSINESS_DOCUMENTS.map((document) => {
            const uploaded = application.businessDocuments[document.key]
            return (
              <li key={document.key}>
                {uploaded ? <Check size={14} /> : <span className="compliance-review-dot" />}
                <span>{document.label}</span>
                <small>{uploaded ? uploaded.fileName : document.required ? "Missing" : "Not provided"}</small>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="compliance-review">
        <header>
          <div>
            <b>Participants</b>
            <small>
              {section("participants")?.done} of {section("participants")?.total} complete
            </small>
          </div>
          <Button variant="secondary" onClick={() => onEdit("participants")}>Edit</Button>
        </header>
        {application.participants.length === 0 ? (
          <p className="compliance-review-empty">No participants added yet.</p>
        ) : (
          <ul className="compliance-review-participants">
            {application.participants.map((participant) => {
              const missingDocs = PARTICIPANT_DOCUMENTS.filter(
                (document) => document.required && !participant.documents[document.key],
              )
              return (
                <li key={participant.id}>
                  <div>
                    <b>{participantName(participant)}</b>
                    <span className="compliance-participant-roles">
                      {participant.roles.map((role) => (
                        <Badge key={role} tone="blue">{role}</Badge>
                      ))}
                    </span>
                  </div>
                  <small>
                    {missingDocs.length === 0
                      ? "Documents complete"
                      : `Missing: ${missingDocs.map((document) => document.label).join(", ")}`}
                  </small>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="compliance-review">
        <header>
          <div>
            <b>Settlement account</b>
            <small>
              {section("settlement")?.done} of {section("settlement")?.total} required fields
            </small>
          </div>
          <Button variant="secondary" onClick={() => onEdit("settlement")}>Edit</Button>
        </header>
        <dl>
          <div>
            <dt>Bank</dt>
            <dd>{value(settlement.bankName)}</dd>
          </div>
          <div>
            <dt>Account number</dt>
            <dd>{value(settlement.accountNumber)}</dd>
          </div>
          <div>
            <dt>Account name</dt>
            <dd>{value(settlement.accountName)}</dd>
          </div>
          <div>
            <dt>Account holder</dt>
            <dd>{value(settlement.accountHolder)}</dd>
          </div>
        </dl>
      </section>
    </div>
  )
}
