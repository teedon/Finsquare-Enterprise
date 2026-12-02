import { useCallback, useEffect } from "react"
import { useWorkspace } from "@/app/providers/WorkspaceProvider"
import { emptyComplianceApplication } from "../types/compliance-application.types"
import type { ComplianceApplication } from "../types/compliance-application.types"
import { complianceService } from "../services/compliance.service"

/**
 * The compliance application for the active community. The workspace store is the source of truth
 * for rendering, so `update` is instant and local; `persist` hands the same draft to the repository
 * at the moments that matter (leaving a step, saving a draft, submitting) instead of on every
 * keystroke. A backend that has no endpoint yet simply fails quietly and the local draft stands.
 */
export function useComplianceApplication(organizationId: string) {
  const { state, dispatch } = useWorkspace()
  const application = state.complianceApplication ?? emptyComplianceApplication()

  useEffect(() => {
    let active = true
    complianceService
      .getApplication(organizationId)
      .then((loaded) => {
        // No backend copy yet (or none reachable) — keep the local draft untouched.
        if (active && loaded) dispatch({ type: "compliance/application-synced", value: loaded })
      })
      .catch(() => {
        // Keep the store's current application on a failed load.
      })
    return () => {
      active = false
    }
  }, [organizationId, dispatch])

  const update = useCallback(
    (next: ComplianceApplication) => {
      dispatch({ type: "compliance/application-saved", value: next })
    },
    [dispatch],
  )

  const persist = useCallback(
    (next: ComplianceApplication) => {
      void complianceService.saveApplication(organizationId, next).catch(() => {
        // The local draft stands; there is nothing useful to tell the administrator mid-edit.
      })
    },
    [organizationId],
  )

  const save = useCallback(
    (next: ComplianceApplication) => {
      update(next)
      persist(next)
    },
    [update, persist],
  )

  return { application, update, persist, save }
}
