import { beforeEach, describe, expect, it, vi } from "vitest"

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}))

vi.mock("@/services/api", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, apiClient: api }
})

const { ApiAuthRepository } = await import("./api-auth.repository")

describe("ApiAuthRepository device verification", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("returns the server device challenge when login requires device verification", async () => {
    api.post.mockResolvedValueOnce({
      requiresDeviceVerification: true,
      challengeId: "challenge-12345678901234567890",
      options: {
        challenge: "server-challenge",
        rpId: "finsquare.app",
        timeout: 60000,
        allowCredentials: [],
        userVerification: "required",
      },
    })

    const outcome = await new ApiAuthRepository().signIn({
      email: "owner@example.com",
      password: "secret123",
    })

    expect(outcome.status).toBe("needs-device-verification")
    if (outcome.status !== "needs-device-verification") return
    expect(outcome.challenge.challengeId).toBe("challenge-12345678901234567890")
    expect(outcome.challenge.options.challenge).toBe("server-challenge")
  })

  it("rejects a malformed device challenge from the server", async () => {
    api.post.mockResolvedValueOnce({
      requiresDeviceVerification: true,
      challengeId: "",
      options: null,
    })

    await expect(
      new ApiAuthRepository().signIn({ email: "owner@example.com", password: "secret123" }),
    ).rejects.toThrow(/invalid device verification/i)
  })

  it("submits the WebAuthn assertion to the device login verification endpoint", async () => {
    const assertion = {
      id: "credential-id",
      rawId: "credential-id",
      type: "public-key",
      clientExtensionResults: {},
      response: {
        clientDataJSON: "client-data",
        authenticatorData: "auth-data",
        signature: "signature",
        userHandle: "",
      },
    }
    api.post.mockResolvedValueOnce({
      token: "staff-token",
      mustChangePassword: false,
      user: {
        email: "owner@example.com",
        fullName: "Owner",
        mfiRole: "OWNER",
      },
      community: { id: "community-1", name: "Cooperative", enabledFeatures: ["LOAN"] },
    })

    const result = await new ApiAuthRepository().completeDeviceLogin("challenge-12345678901234567890", assertion as never)

    expect(api.post).toHaveBeenCalledWith("/auth/device/verify", {
      challengeId: "challenge-12345678901234567890",
      response: assertion,
    })
    expect(result.accessToken).toBe("staff-token")
    expect(result.session.email).toBe("owner@example.com")
  })

  it("returns an email OTP challenge when login requires the second factor", async () => {
    api.post.mockResolvedValueOnce({
      requiresEmailOtp: true,
      challengeId: "otp-challenge-12345678901234567890",
      destination: "o***@example.com",
      expiresInSeconds: 300,
    })

    const outcome = await new ApiAuthRepository().signIn({
      email: "owner@example.com",
      password: "secret123",
    })

    expect(outcome.status).toBe("needs-email-otp")
    if (outcome.status !== "needs-email-otp") return
    expect(outcome.challenge).toEqual({
      challengeId: "otp-challenge-12345678901234567890",
      destination: "o***@example.com",
      expiresInSeconds: 300,
    })
  })

  it("rejects an email OTP challenge without a challenge id", async () => {
    api.post.mockResolvedValueOnce({
      requiresEmailOtp: true,
      challengeId: "",
    })

    await expect(
      new ApiAuthRepository().signIn({ email: "owner@example.com", password: "secret123" }),
    ).rejects.toThrow(/invalid email verification/i)
  })

  it("submits the emailed code and resends through the login OTP endpoints", async () => {
    api.post.mockResolvedValueOnce({
      token: "staff-token",
      mustChangePassword: false,
      user: {
        email: "owner@example.com",
        fullName: "Owner",
        mfiRole: "OWNER",
      },
      community: { id: "community-1", name: "Cooperative", enabledFeatures: ["LOAN"] },
    })

    const result = await new ApiAuthRepository().verifyLoginEmailOtp(
      "otp-challenge-12345678901234567890",
      "123456",
    )

    expect(api.post).toHaveBeenCalledWith("/auth/email-otp/verify", {
      challengeId: "otp-challenge-12345678901234567890",
      code: "123456",
    })
    expect(result.accessToken).toBe("staff-token")

    api.post.mockResolvedValueOnce({
      requiresEmailOtp: true,
      challengeId: "otp-challenge-12345678901234567890",
      destination: "o***@example.com",
      expiresInSeconds: 300,
    })
    const resent = await new ApiAuthRepository().resendLoginEmailOtp(
      "otp-challenge-12345678901234567890",
    )
    expect(api.post).toHaveBeenCalledWith("/auth/email-otp/resend", {
      challengeId: "otp-challenge-12345678901234567890",
    })
    expect(resent.destination).toBe("o***@example.com")
  })
})
