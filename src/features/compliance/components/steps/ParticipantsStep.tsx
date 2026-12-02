import { useState } from "react"
import { Badge, Button } from "@/components/ui"
import { Check, Plus, X } from "@/icons"
import { participantMissing, participantName } from "../../domain/progress"
import {
  createParticipant,
  type Participant,
  type ParticipantRole,
} from "../../types/compliance-application.types"
import ParticipantEditor from "../ParticipantEditor"

interface Props {
  participants: Participant[]
  onChange: (participants: Participant[]) => void
}

/**
 * Section 3: directors and signatories. Adding is role-first — director, signatory or both — and the
 * editor writes through on every change so the progress card is never out of date.
 */
export default function ParticipantsStep({ participants, onChange }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null)

  const add = (roles: ParticipantRole[]) => {
    const participant = createParticipant(roles)
    onChange([...participants, participant])
    setEditingId(participant.id)
  }

  const update = (next: Participant) => {
    onChange(participants.map((participant) => (participant.id === next.id ? next : participant)))
  }

  const remove = (id: string) => {
    onChange(participants.filter((participant) => participant.id !== id))
    if (editingId === id) setEditingId(null)
  }

  const editing = participants.find((participant) => participant.id === editingId) ?? null

  if (editing) {
    return (
      <div className="compliance-step">
        <div className="compliance-step-head">
          <h3>{participantName(editing)}</h3>
          <Button variant="secondary" onClick={() => setEditingId(null)}>
            Back to participants
          </Button>
        </div>
        <ParticipantEditor participant={editing} onChange={update} onDone={() => setEditingId(null)} />
      </div>
    )
  }

  const missingSignatory = participants.length > 0 && !participants.some((p) => p.roles.includes("Signatory"))

  return (
    <div className="compliance-step">
      <h3>Directors and signatories</h3>
      <p className="compliance-step-note">
        Add every director and every signatory. One person who is both is added once and tagged twice, and at least
        one signatory is required before you can submit.
      </p>

      <div className="compliance-add-participant">
        <Button variant="secondary" icon={Plus} onClick={() => add(["Director"])}>
          Add director
        </Button>
        <Button variant="secondary" icon={Plus} onClick={() => add(["Signatory"])}>
          Add signatory
        </Button>
        <Button variant="secondary" icon={Plus} onClick={() => add(["Director", "Signatory"])}>
          Add director &amp; signatory
        </Button>
      </div>

      {participants.length === 0 ? (
        <div className="tab-empty">
          <b>No participants yet</b>
          <span>A community needs at least one signatory before its compliance form can be submitted.</span>
        </div>
      ) : (
        <ul className="compliance-participants">
          {participants.map((participant) => {
            const missing = participantMissing(participant)
            const complete = missing.length === 0
            return (
              <li key={participant.id} className={`compliance-participant ${complete ? "complete" : ""}`}>
                <span className="compliance-participant-status">{complete ? <Check size={15} /> : null}</span>
                <div className="compliance-participant-main">
                  <b>{participantName(participant)}</b>
                  <span className="compliance-participant-roles">
                    {participant.roles.length ? (
                      participant.roles.map((role) => <Badge key={role} tone="blue">{role}</Badge>)
                    ) : (
                      <Badge tone="red">No role</Badge>
                    )}
                  </span>
                  <small>{complete ? "Complete" : `${missing.length} item${missing.length === 1 ? "" : "s"} outstanding`}</small>
                </div>
                <div className="compliance-participant-actions">
                  <Button variant="secondary" onClick={() => setEditingId(participant.id)}>
                    {complete ? "View" : "Continue"}
                  </Button>
                  <Button variant="ghost" icon={X} onClick={() => remove(participant.id)}>
                    Remove
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {missingSignatory && (
        <p className="compliance-warning">
          No participant is tagged as a signatory yet. At least one signatory is required to submit.
        </p>
      )}
    </div>
  )
}
