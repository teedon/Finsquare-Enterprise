import { BUSINESS_DOCUMENTS } from "../../constants/compliance-options"
import DocumentSlot from "../DocumentSlot"
import type { BusinessDocumentKey, DocumentRef } from "../../types/compliance-application.types"

interface Props {
  documents: Partial<Record<BusinessDocumentKey, DocumentRef>>
  onChange: (documents: Partial<Record<BusinessDocumentKey, DocumentRef>>) => void
}

/** Section 2: the registration, address and licence evidence for the business. */
export default function BusinessDocumentsStep({ documents, onChange }: Props) {
  const missing = BUSINESS_DOCUMENTS.filter((document) => document.required && !documents[document.key]).length
  return (
    <div className="compliance-step">
      <h3>Business documents</h3>
      <p className="compliance-step-note">
        All five documents are required before you can submit. PDF, PNG or JPG.
        {missing > 0 ? ` ${missing} still outstanding.` : " Everything is uploaded."}
      </p>
      <div className="compliance-docs">
        {BUSINESS_DOCUMENTS.map((document) => (
          <DocumentSlot
            key={document.key}
            label={document.label}
            hint={document.hint}
            required={document.required}
            value={documents[document.key]}
            onChange={(value) => {
              const next = { ...documents }
              if (value) next[document.key] = value
              else delete next[document.key]
              onChange(next)
            }}
          />
        ))}
      </div>
    </div>
  )
}
