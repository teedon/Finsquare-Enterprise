import { apiClient, endpoints } from "@/services/api"
import { env } from "@/app/config/env"
import type { ComplianceApplication } from "../types/compliance-application.types"
import type { ComplianceRepository } from "./compliance.repository"

export class MockComplianceRepository implements ComplianceRepository {
  private applications = new Map<string, ComplianceApplication>()

  async getApplication(organizationId: string): Promise<ComplianceApplication | null> {
    return this.applications.get(organizationId) ?? null
  }

  async saveApplication(organizationId: string, application: ComplianceApplication): Promise<void> {
    this.applications.set(organizationId, application)
  }
}

class ApiComplianceRepository implements ComplianceRepository {
  async getApplication(organizationId: string): Promise<ComplianceApplication | null> {
    // The tenant comes from the session, not the path; the id is accepted so callers stay
    // tenant-agnostic and the mock can keep one application per community.
    void organizationId
    return await apiClient.get<ComplianceApplication | null>(endpoints.compliance.application)
  }

  async saveApplication(_organizationId: string, application: ComplianceApplication): Promise<void> {
    await apiClient.patch(endpoints.compliance.application, application)
  }
}

export const complianceService: ComplianceRepository = env.VITE_ENABLE_MOCKS
  ? new MockComplianceRepository()
  : new ApiComplianceRepository()
