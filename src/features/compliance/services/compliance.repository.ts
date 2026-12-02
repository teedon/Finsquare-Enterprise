import type { ComplianceApplication } from "../types/compliance-application.types"

/**
 * The compliance application behind the wizard. One application per community, replaced as a whole
 * on save so a half-written step can never be committed on its own.
 */
export interface ComplianceRepository {
  /** `null` when the community has never saved one, which is the empty state the wizard starts from. */
  getApplication(organizationId: string): Promise<ComplianceApplication | null>
  saveApplication(organizationId: string, application: ComplianceApplication): Promise<void>
}
