import { useMemo, useState } from "react"
import { Badge, Button, SectionHeader } from "@/components/ui"
import { ArrowLeft, ArrowRight, Check } from "@/icons"
import { useWorkspace } from "@/app/providers/WorkspaceProvider"
import { useAuthorization } from "@/features/administrators/hooks/useAuthorization"
import { useCorporateAccount } from "@/features/corporate-account/hooks/useCorporateAccount"
import { AccessDeniedState } from "@/components/feedback/AsyncState"
import { useComplianceApplication } from "../hooks/useComplianceApplication"
import { complianceProgress, type ComplianceSectionId } from "../domain/progress"
import {
  businessInfoSchema,
  participantPersonalSchema,
  settlementAccountSchema,
  validate,
  type FieldErrors,
} from "../schemas/compliance.schema"
import { settlementFrom, withSettlement, type SettlementAccount } from "../types/compliance-application.types"
import BusinessInfoStep from "./steps/BusinessInfoStep"
import BusinessDocumentsStep from "./steps/BusinessDocumentsStep"
import ParticipantsStep from "./steps/ParticipantsStep"
import SettlementStep from "./steps/SettlementStep"
import ReviewStep from "./steps/ReviewStep"
import AdditionalInfoPanel from "./AdditionalInfoPanel"
import type { CSSProperties } from "react"

const STEPS: { label: string; section?: ComplianceSectionId }[] = [
  { label: "Business information", section: "business" },
  { label: "Business documents", section: "documents" },
  { label: "Participants", section: "participants" },
  { label: "Settlement account", section: "settlement" },
  { label: "Review and submit" },
]

const SECTION_STEP: Record<ComplianceSectionId, number> = {
  business: 0,
  documents: 1,
  participants: 2,
  settlement: 3,
  additional: 4,
}

/**
 * The single place an administrator applies for a corporate account. It replaces both the old
 * compliance checklist and the corporate-account form: business information, business documents,
 * participants (directors and signatories) and the settlement account, with a progress card that
 * is computed from what has actually been entered.
 */
export default function ComplianceWizard({ notify }: { notify: (text: string) => void }) {
  const { state } = useWorkspace()
  const { can } = useAuthorization()
  const { application, update, save, persist } = useComplianceApplication(state.activeCommunityId)
  const { saveDetails, setStatus } = useCorporateAccount(state.activeCommunityId)

  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState<FieldErrors>({})
  // `null` until the administrator touches the settlement step, so a value still loading from the
  // backend is adopted without an effect writing state on every store change.
  const [settlementDraft, setSettlementDraft] = useState<SettlementAccount | null>(null)
  const settlement = settlementDraft ?? settlementFrom(state.corporateDetails)

  const progress = useMemo(() => complianceProgress(application, settlement), [application, settlement])
  const verified = state.corporateAccountStatus === "Connected"
  const submitted = !verified && (application.status === "submitted" || state.corporateAccountStatus === "Under review")

  if (!can("compliance.manage")) {
    return (
      <div className="page">
        <SectionHeader eyebrow="COMPLIANCE" title="Compliance" />
        <AccessDeniedState
          title="Compliance is managed by an administrator"
          description="Ask an organization administrator with compliance access to submit or update these details."
        />
      </div>
    )
  }

  /** Persist the draft and the settlement account together, so neither is left half-saved. */
  const commit = () => {
    save(application)
    saveDetails(withSettlement(state.corporateDetails, settlement))
  }

  const go = (next: number) => {
    commit()
    setErrors({})
    setStep(next)
    window.scrollTo({ top: 0 })
  }

  const submit = () => {
    // Formats first: completeness says *that* something is missing, these say what is wrong with it.
    const businessErrors = validate(businessInfoSchema, application.business)
    if (Object.keys(businessErrors).length) {
      setErrors(businessErrors)
      setStep(0)
      notify("Check the highlighted business details")
      return
    }
    if (!progress.sections.find((section) => section.id === "documents")?.complete) {
      setStep(1)
      notify("Upload the remaining business documents")
      return
    }
    const invalidParticipant = application.participants.findIndex(
      (participant) => Object.keys(validate(participantPersonalSchema, participant.personal)).length > 0,
    )
    if (invalidParticipant >= 0 || !progress.sections.find((section) => section.id === "participants")?.complete) {
      setStep(2)
      notify("Finish the participant details before submitting")
      return
    }
    const settlementErrors = validate(settlementAccountSchema, settlement)
    if (Object.keys(settlementErrors).length) {
      setErrors(settlementErrors)
      setStep(3)
      notify("Check the highlighted settlement details")
      return
    }
    if (!progress.canSubmit) {
      notify(progress.blockers[0] ?? "Complete the outstanding items")
      return
    }
    save({ ...application, status: "submitted", submittedAt: new Date().toISOString() })
    saveDetails(withSettlement(state.corporateDetails, settlement))
    setStatus("Under review")
    notify("Compliance submitted for review")
    setStep(4)
  }

  const statusBadge = verified ? (
    <Badge tone="green">Verified</Badge>
  ) : submitted ? (
    <Badge tone="amber">Under review</Badge>
  ) : progress.overall > 0 ? (
    <Badge tone="blue">In progress</Badge>
  ) : (
    <Badge>Not started</Badge>
  )

  return (
    <div className="page compliance-wizard">
      <SectionHeader
        eyebrow="COMPLIANCE"
        title="Compliance"
        description="A corporate account and its wallet are opened once this application is verified. Everything stays available while you fill it in."
        actions={statusBadge}
      />

      <div className="compliance-progress-card">
        <div
          className="progress-ring compliance-ring"
          style={{ "--progress": `${progress.overall * 3.6}deg` } as CSSProperties}
        >
          <span>{progress.overall}%</span>
        </div>
        <div className="compliance-progress-copy">
          <b>
            {verified
              ? "Verification complete"
              : submitted
                ? "Under review"
                : progress.canSubmit
                  ? "Ready to submit"
                  : "Application in progress"}
          </b>
          <span>
            {verified
              ? "Your corporate account is open. Live money movement is enabled."
              : submitted
                ? "You can keep editing while the review is in progress."
                : progress.canSubmit
                  ? "Every required item is in place. Review it, then submit."
                  : `${progress.blockers.length} item${progress.blockers.length === 1 ? "" : "s"} still outstanding across the sections below.`}
          </span>
        </div>
        <div className="compliance-chips">
          {progress.sections.map((section) => (
            <button
              key={section.id}
              type="button"
              className={`compliance-chip ${section.complete ? "complete" : ""}`}
              onClick={() => setStep(SECTION_STEP[section.id])}
            >
              <span className="compliance-chip-mark">{section.complete ? <Check size={12} /> : null}</span>
              <b>{section.label}</b>
              <small>
                {section.done}/{section.total}
              </small>
            </button>
          ))}
        </div>
      </div>

      {submitted && (
        <div className="compliance-notice" role="status">
          Submitted {application.submittedAt ? new Date(application.submittedAt).toLocaleDateString() : ""}. Live money
          movement unlocks when verification completes.
        </div>
      )}

      {verified ? (
        <ReviewStep application={application} settlement={settlement} progress={progress} onEdit={() => undefined} />
      ) : (
        <>
          <ol className="onb-steps compliance-steps" aria-label="Compliance progress">
            {STEPS.map((entry, index) => {
              // A tick means the section is actually complete, not merely visited.
              const complete = entry.section
                ? Boolean(progress.sections.find((section) => section.id === entry.section)?.complete)
                : false
              return (
                <li
                  key={entry.label}
                  className={index === step ? "current" : complete ? "done" : ""}
                  aria-current={index === step ? "step" : undefined}
                >
                  <button type="button" onClick={() => go(index)} title={entry.label}>
                    <span>{complete ? <Check size={13} /> : index + 1}</span>
                    <b>{entry.label}</b>
                  </button>
                </li>
              )
            })}
          </ol>

          <div className="panel compliance-card">
            {step === 0 && (
              <BusinessInfoStep
                value={application.business}
                errors={errors}
                onChange={(business) => update({ ...application, business })}
              />
            )}
            {step === 1 && (
              <BusinessDocumentsStep
                documents={application.businessDocuments}
                onChange={(businessDocuments) => update({ ...application, businessDocuments })}
              />
            )}
            {step === 2 && (
              <ParticipantsStep
                participants={application.participants}
                onChange={(participants) => update({ ...application, participants })}
              />
            )}
            {step === 3 && <SettlementStep value={settlement} errors={errors} onChange={setSettlementDraft} />}
            {step === 4 && (
              <ReviewStep
                application={application}
                settlement={settlement}
                progress={progress}
                onEdit={(sectionId) => setStep(SECTION_STEP[sectionId])}
              />
            )}

            <div className="compliance-footer">
              <div>
                {step > 0 && (
                  <Button variant="ghost" icon={ArrowLeft} onClick={() => go(step - 1)}>
                    Back
                  </Button>
                )}
              </div>
              <div className="compliance-footer-actions">
                <Button
                  variant="secondary"
                  onClick={() => {
                    commit()
                    persist(application)
                    notify("Draft saved")
                  }}
                >
                  Save draft
                </Button>
                {step < STEPS.length - 1 ? (
                  <Button onClick={() => go(step + 1)}>
                    Continue <ArrowRight size={14} />
                  </Button>
                ) : (
                  <Button onClick={submit} disabled={!progress.canSubmit}>
                    {submitted ? "Update submission" : "Submit for review"}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {application.additional.requests.length > 0 && (
        <AdditionalInfoPanel
          additional={application.additional}
          onChange={(additional) => update({ ...application, additional })}
        />
      )}
    </div>
  )
}
