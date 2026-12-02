import { useState } from "react"
import { Field, SelectField } from "@/components/ui"
import { calculateLoan } from "../domain/calculations"
import { ActionModal, PagedTable, money, type LoanCtx } from "./LoanUi"
import type { DisbursementMethod, LoanApplication } from "../types/loan.types"

export function DisbursementModal({ apps, ctx, onClose, onDone }: { apps: LoanApplication[]; ctx: LoanCtx; onClose: () => void; onDone?: (loanIds: string[]) => void }) {
  // The product decides where its money may go, so the modal only offers destinations valid for
  // every selected application.
  const destinations = apps.map((a) => ctx.data.products.find((p) => p.id === a.productId)?.disbursementDestination)
  const walletOnly = destinations.length > 0 && destinations.every((d) => d === "Member Wallet")
  const bankOnly = destinations.length > 0 && destinations.every((d) => d === "External Account")
  const options: DisbursementMethod[] = walletOnly ? ["Wallet credit"] : bankOnly ? ["Bank transfer"] : ["Bank transfer", "Wallet credit"]
  const [method, setMethod] = useState<DisbursementMethod>(options[0])
  const [pin, setPin] = useState("")
  const rows = apps.map((a) => {
    const s = calculateLoan({ ...a.terms, amount: a.approvedAmount ?? a.terms.amount })
    return { a, s, dest: method === "Wallet credit" ? "Customer internal wallet" : "Verified bank account" }
  })
  const net = rows.reduce((t, r) => t + r.s.netDisbursed, 0)
  const approved = apps.every((a) => ["Approved", "Offer Accepted"].includes(a.status))
  return (
    <ActionModal wide title={apps.length > 1 ? `Bulk disbursement (${apps.length} loans)` : "Disburse loan"} onClose={onClose} submitLabel={`Disburse ${money(net)}`}
      disabled={!approved || !/^\d{4}$/.test(pin)}
      onSubmit={async () => {
        const loans = await ctx.service.disburse(apps.map((a) => a.id), method, pin)
        ctx.notify(`${loans.length} loan(s) disbursed — repayment schedules are now active`)
        onDone?.(loans.map((l) => l.id))
      }}>
      <div className="form-grid" style={{ marginBottom: 14 }}>
        <SelectField label="Disbursement destination" value={method} options={options} onChange={(value) => setMethod(value as DisbursementMethod)} />
        <Field label="Transaction PIN" type="password" value={pin} placeholder="4-digit transaction PIN" onChange={setPin} />
      </div>
      <div className="table-panel">
        <PagedTable rows={rows} rowKey={(r) => r.a.id} pageSize={6}
          columns={[
            { id: "b", header: "Borrower", render: (r) => <b>{r.a.applicant.name}</b> },
            { id: "m", header: "Approved", render: (r) => money(r.s.principal) },
            { id: "f", header: "Fees", render: (r) => money(r.s.fees) },
            { id: "d", header: "Deductions", render: (r) => money(r.s.deduction) },
            { id: "n", header: "Net amount", render: (r) => <b>{money(r.s.netDisbursed)}</b> },
            { id: "t", header: "Destination", render: (r) => r.dest },
          ]} />
      </div>
      <div style={{ marginTop: 12, color: "var(--muted)", fontSize: 12 }}>
        {method === "Wallet credit"
          ? "The customer wallet and virtual account will be created if needed before the loan is credited."
          : "The customer wallet and virtual account will still be created if needed; loan proceeds go to the verified bank account."} The backend checks your PIN, loan status and required approvals before disbursing.
      </div>
    </ActionModal>
  )
}
