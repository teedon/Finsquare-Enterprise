import { Field, SelectField } from "@/components/ui"
import { BANKS } from "@/features/wallet/constants/banks"
import type { FieldErrors } from "../../schemas/compliance.schema"
import type { SettlementAccount } from "../../types/compliance-application.types"

interface Props {
  value: SettlementAccount
  onChange: (value: SettlementAccount) => void
  errors: FieldErrors
}

/** Section 4: where the corporate wallet settles. */
export default function SettlementStep({ value, onChange, errors }: Props) {
  const set = (key: keyof SettlementAccount) => (next: string) => onChange({ ...value, [key]: next })
  return (
    <div className="compliance-step">
      <h3>Settlement account</h3>
      <p className="compliance-step-note">
        The business bank account that receives payouts once your corporate account is verified. It must be in the
        business name.
      </p>
      <div className="form-grid">
        <div>
          <SelectField
            label="Bank"
            value={value.bankName}
            options={BANKS}
            placeholder="Choose a bank"
            onChange={set("bankName")}
          />
          {errors.bankName && <small className="field-error">{errors.bankName}</small>}
        </div>
        <div>
          <Field label="Account number" value={value.accountNumber} placeholder="10 digits" onChange={set("accountNumber")} />
          {errors.accountNumber && <small className="field-error">{errors.accountNumber}</small>}
        </div>
        <div>
          <Field label="Account name" value={value.accountName} onChange={set("accountName")} />
          {errors.accountName && <small className="field-error">{errors.accountName}</small>}
        </div>
        <div>
          <Field label="Account holder" value={value.accountHolder} onChange={set("accountHolder")} />
          {errors.accountHolder && <small className="field-error">{errors.accountHolder}</small>}
        </div>
      </div>
    </div>
  )
}
