import { useRef, useState } from "react"
import { Badge, Button } from "@/components/ui"
import { Check, FileText } from "@/icons"
import { useCloudinaryUpload } from "@/hooks/useCloudinaryUpload"
import type { DocumentRef } from "../types/compliance-application.types"

interface Props {
  label: string
  hint?: string
  required?: boolean
  value?: DocumentRef
  disabled?: boolean
  folder?: string
  onChange: (value: DocumentRef | undefined) => void
}

/**
 * One document slot: upload, replace, view or remove. The upload goes through the signed Cloudinary
 * flow, and a failed or cancelled upload leaves the slot exactly as it was.
 */
export default function DocumentSlot({ label, hint, required, value, disabled, folder, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const { upload, uploading } = useCloudinaryUpload({ folder: folder ?? "finsquare/enterprise/compliance" })
  const [error, setError] = useState("")

  const pick = async (file: File | undefined) => {
    if (!file) return
    setError("")
    const outcome = await upload(file)
    if (!outcome.ok) {
      setError(outcome.message)
      return
    }
    onChange({ url: outcome.secureUrl, fileName: file.name, uploadedAt: new Date().toISOString() })
  }

  return (
    <div className={`compliance-doc ${value ? "done" : ""}`}>
      <span className="compliance-doc-icon">{value ? <Check size={14} /> : <FileText size={14} />}</span>
      <span className="compliance-doc-name">
        <b>
          {label}
          {required ? <em aria-hidden="true"> *</em> : null}
        </b>
        <small>{value ? value.fileName : (hint ?? "No file uploaded")}</small>
      </span>
      {uploading ? (
        <Badge tone="amber">Uploading…</Badge>
      ) : value ? (
        <Badge tone="green">Uploaded</Badge>
      ) : (
        <Badge tone={required ? "amber" : "neutral"}>{required ? "Required" : "Optional"}</Badge>
      )}
      <span className="compliance-doc-actions">
        {value && (
          <Button variant="ghost" onClick={() => window.open(value.url, "_blank", "noopener,noreferrer")}>
            View
          </Button>
        )}
        <Button variant="secondary" onClick={() => input.current?.click()} disabled={disabled || uploading}>
          {value ? "Replace" : "Upload"}
        </Button>
        {value && (
          <Button variant="ghost" onClick={() => onChange(undefined)} disabled={disabled || uploading}>
            Remove
          </Button>
        )}
      </span>
      <input
        ref={input}
        type="file"
        hidden
        accept=".pdf,.png,.jpg,.jpeg"
        disabled={disabled || uploading}
        onChange={(event) => {
          const file = event.target.files?.[0]
          // Reset first so picking the same file again still fires a change.
          event.target.value = ""
          void pick(file)
        }}
      />
      {error && <small className="field-error">{error}</small>}
    </div>
  )
}
