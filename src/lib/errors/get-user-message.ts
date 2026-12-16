import { ApiError } from "@/services/api"

export function getUserErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error && error.message) return error.message
  return "Something went wrong. Please try again."
}

/**
 * Browser WebAuthn calls fail with a generic DOMException when the user cancels,
 * the prompt times out, or the device cannot produce a passkey. Give the user
 * an actionable message without exposing challenge details.
 */
export function getDeviceVerificationErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  const name = error instanceof Error ? error.name : ""
  const message = error instanceof Error ? error.message : ""
  if (
    name === "NotAllowedError" ||
    /timed? out|not allowed|cancel|abort|privacy/i.test(message)
  ) {
    return "Device verification was cancelled or timed out. Please try again."
  }
  if (/not support|secure context|webauthn|passkey/i.test(message)) {
    return "This browser or device cannot complete passkey verification. Use a supported browser over HTTPS."
  }
  return getUserErrorMessage(error)
}
