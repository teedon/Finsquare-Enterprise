import { useState } from "react"
import { startAuthentication } from "@simplewebauthn/browser"
import { useWorkspace } from "@/app/providers/WorkspaceProvider"
import {
  getDeviceVerificationErrorMessage,
  getUserErrorMessage,
} from "@/lib/errors/get-user-message"
import { authService } from "../services/auth.service"
import type {
  DeviceVerificationChallenge,
  EmailOtpChallenge,
  LoginOutcome,
  SignInCredentials,
  SignUpInput,
} from "../types"

/** Sign in and out of the workspace. The session lives in `WorkspaceProvider`, so it is not persisted. */
export function useAuth() {
  const { state, dispatch } = useWorkspace()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [changingPassword, setChangingPassword] = useState(false)
  const [changePasswordError, setChangePasswordError] = useState("")

  const signIn = async (credentials: SignInCredentials): Promise<LoginOutcome> => {
    setPending(true)
    setError("")
    try {
      const outcome = await authService.signIn(credentials)
      if (outcome.status === "needs-selection") {
        return { needsSelection: true, communities: outcome.communities }
      }
      if (outcome.status === "needs-device-verification") {
        return { needsSelection: false, deviceVerification: outcome.challenge }
      }
      if (outcome.status === "needs-email-otp") {
        return { needsSelection: false, emailOtp: outcome.challenge }
      }
      dispatch({ type: "auth/signed-in", value: outcome.result.session })
      if (outcome.result.memberships.length) {
        dispatch({ type: "communities/synced", value: outcome.result.memberships })
      }
      return { needsSelection: false }
    } catch (cause) {
      setError(getUserErrorMessage(cause))
      return { needsSelection: false }
    } finally {
      setPending(false)
    }
  }

  /** Completes the password step with an assertion from a registered, device-bound passkey. */
  const verifyDevice = async (
    challenge: DeviceVerificationChallenge,
  ): Promise<boolean> => {
    setPending(true)
    setError("")
    try {
      const assertion = await startAuthentication({ optionsJSON: challenge.options })
      const result = await authService.completeDeviceLogin(challenge, assertion)
      dispatch({ type: "auth/signed-in", value: result.session })
      if (result.memberships.length) {
        dispatch({ type: "communities/synced", value: result.memberships })
      }
      return true
    } catch (cause) {
      setError(getDeviceVerificationErrorMessage(cause))
      return false
    } finally {
      setPending(false)
    }
  }

  /** Completes the second factor with the six-digit code emailed to the staff member. */
  const verifyEmailOtp = async (
    challenge: EmailOtpChallenge,
    code: string,
  ): Promise<boolean> => {
    setPending(true)
    setError("")
    try {
      const result = await authService.verifyLoginEmailOtp(challenge, code)
      dispatch({ type: "auth/signed-in", value: result.session })
      if (result.memberships.length) {
        dispatch({ type: "communities/synced", value: result.memberships })
      }
      return true
    } catch (cause) {
      setError(getUserErrorMessage(cause))
      return false
    } finally {
      setPending(false)
    }
  }

  const resendEmailOtp = async (
    challengeId: string,
  ): Promise<EmailOtpChallenge | null> => {
    setPending(true)
    setError("")
    try {
      return await authService.resendLoginEmailOtp(challengeId)
    } catch (cause) {
      setError(getUserErrorMessage(cause))
      return null
    } finally {
      setPending(false)
    }
  }

  const clearError = () => setError("")

  /** Self-service registration: creates the workspace and signs the new owner in. */
  const signUp = async (input: SignUpInput): Promise<boolean> => {
    setPending(true)
    setError("")
    try {
      const outcome = await authService.signUp(input)
      if (outcome.status !== "signed-in") return false
      dispatch({ type: "auth/signed-in", value: outcome.result.session })
      if (outcome.result.memberships.length) {
        dispatch({ type: "communities/synced", value: outcome.result.memberships })
      }
      return true
    } catch (cause) {
      setError(getUserErrorMessage(cause))
      return false
    } finally {
      setPending(false)
    }
  }

  const changePassword = async (currentPassword: string, newPassword: string): Promise<boolean> => {
    setChangingPassword(true)
    setChangePasswordError("")
    try {
      await authService.changePassword(currentPassword, newPassword)
      if (state.session) {
        dispatch({ type: "auth/signed-in", value: { ...state.session, mustChangePassword: false } })
      }
      return true
    } catch (cause) {
      setChangePasswordError(getUserErrorMessage(cause))
      return false
    } finally {
      setChangingPassword(false)
    }
  }

  const signOut = async () => {
    await authService.signOut()
    dispatch({ type: "auth/signed-out" })
  }

  return {
    signIn,
    verifyDevice,
    verifyEmailOtp,
    resendEmailOtp,
    clearError,
    signUp,
    signOut,
    changePassword,
    pending,
    error,
    changingPassword,
    changePasswordError,
  }
}
