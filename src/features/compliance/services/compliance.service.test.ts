import { describe, expect, it } from "vitest"
import { MockComplianceRepository } from "./compliance.service"
import { emptyComplianceApplication } from "../types/compliance-application.types"

const application = () => ({
  ...emptyComplianceApplication(),
  business: { ...emptyComplianceApplication().business, businessName: "Lagos Farmers Ltd" },
})

describe("mock compliance repository", () => {
  it("has nothing stored until something is saved", async () => {
    await expect(new MockComplianceRepository().getApplication("org-1")).resolves.toBeNull()
  })

  it("returns the application it saved", async () => {
    const repository = new MockComplianceRepository()
    await repository.saveApplication("org-1", application())
    const loaded = await repository.getApplication("org-1")
    expect(loaded?.business.businessName).toBe("Lagos Farmers Ltd")
    expect(loaded?.status).toBe("draft")
  })

  it("replaces the whole application rather than merging a half-written step", async () => {
    const repository = new MockComplianceRepository()
    await repository.saveApplication("org-1", application())
    await repository.saveApplication("org-1", {
      ...emptyComplianceApplication(),
      status: "submitted",
      submittedAt: "2025-02-01T00:00:00.000Z",
    })
    const loaded = await repository.getApplication("org-1")
    expect(loaded?.status).toBe("submitted")
    expect(loaded?.business.businessName).toBe("")
  })

  it("keeps one application per community", async () => {
    const repository = new MockComplianceRepository()
    await repository.saveApplication("org-1", application())
    await expect(repository.getApplication("org-2")).resolves.toBeNull()
  })
})
