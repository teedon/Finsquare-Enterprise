import { Badge, Button } from "@/components/ui"
import { Clock3, FileText, X } from "@/icons"
import DocumentSlot from "./DocumentSlot"
import type { AdditionalInformation, DocumentRef } from "../types/compliance-application.types"

interface Props {
  additional: AdditionalInformation
  onChange: (additional: AdditionalInformation) => void
}

/**
 * What a reviewer asked for after submission, plus anywhere the administrator attached something
 * voluntarily. Requests come from the review side; the frontend only records the response.
 */
export default function AdditionalInfoPanel({ additional, onChange }: Props) {
  const respond = (id: string, response: DocumentRef | undefined) => {
    onChange({
      ...additional,
      requests: additional.requests.map((request) =>
        request.id === id
          ? { ...request, response, resolvedAt: response ? new Date().toISOString() : undefined }
          : request,
      ),
    })
  }

  return (
    <section className="panel compliance-requests">
      <div className="panel-head">
        <div>
          <b>Additional information requested</b>
          <span>The review team asked for the items below. Upload each one, then it is checked again.</span>
        </div>
      </div>

      {additional.requests.length === 0 ? (
        <p className="compliance-review-empty">Nothing has been requested.</p>
      ) : (
        <ul className="compliance-request-list">
          {additional.requests.map((request) => {
            const resolved = Boolean(request.resolvedAt || request.response)
            return (
              <li key={request.id}>
                <span className="compliance-request-icon">
                  {resolved ? <FileText size={15} /> : <Clock3 size={15} />}
                </span>
                <div className="compliance-request-main">
                  <b>{request.item}</b>
                  {request.note && <small>{request.note}</small>}
                  <small>Requested {new Date(request.requestedAt).toLocaleDateString()}</small>
                </div>
                <Badge tone={resolved ? "green" : "amber"}>{resolved ? "Provided" : "Awaiting"}</Badge>
                <div className="compliance-request-upload">
                  <DocumentSlot
                    label={resolved ? "Response" : "Upload response"}
                    required
                    value={request.response}
                    folder="finsquare/enterprise/compliance-requests"
                    onChange={(value) => respond(request.id, value)}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div className="compliance-extra">
        <b>Anything else you want to add</b>
        <span>Optional. Use this for documents the review team has not asked for.</span>
        {additional.extraDocuments.length > 0 && (
          <ul>
            {additional.extraDocuments.map((document) => (
              <li key={`${document.url}-${document.fileName}`}>
                <FileText size={14} />
                <span>{document.fileName}</span>
                <Button
                  variant="ghost"
                  icon={X}
                  onClick={() =>
                    onChange({
                      ...additional,
                      extraDocuments: additional.extraDocuments.filter((entry) => entry !== document),
                    })
                  }
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        <DocumentSlot
          label="Attach a document"
          folder="finsquare/enterprise/compliance-extras"
          onChange={(value) =>
            value && onChange({ ...additional, extraDocuments: [...additional.extraDocuments, value] })
          }
        />
      </div>
    </section>
  )
}
