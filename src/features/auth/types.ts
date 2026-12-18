import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser"
import type { CommunityMembership } from "@/features/communities/types"

export interface SignInCredentials {
  email: string
  password: string
  /** Required when the staff member belongs to more than one institution. */
  communityId?: string
}

export interface DeviceVerificationChallenge {
  challengeId: string
  options: PublicKeyCredentialRequestOptionsJSON
}

export interface EmailOtpChallenge {
  challengeId: string
  destination?: string | null
  expiresInSeconds?: number
}

/** The signed-in identity shown in the shell. Not persisted — the session ends on reload. */
export interface Session {
  email: string
  name: string
  signedInAt: string
  /** When set, the staff member must pick a new password before entering the shell. */
  mustChangePassword?: boolean
}

/** Domain result of a sign-in: the session plus the access token the API client sends. */
export interface AuthResult {
  session: Session
  accessToken: string
  /** The institutions the backend linked to this account, used to seed the workspace switcher. */
  memberships: CommunityMembership[]
}

/** The repository-level result: either a completed sign-in or the institutions to choose between. */
export type AuthOutcome =
  | { status: "signed-in"; result: AuthResult }
  | { status: "needs-selection"; communities: CommunityMembership[] }
  | { status: "needs-device-verification"; challenge: DeviceVerificationChallenge }
  | { status: "needs-email-otp"; challenge: EmailOtpChallenge }

/** What `useAuth().signIn` reports to the login screen. */
export type LoginOutcome =
  | {
      needsSelection: false
      deviceVerification?: DeviceVerificationChallenge
      emailOtp?: EmailOtpChallenge
    }
  | { needsSelection: true; communities: CommunityMembership[] }

/** What onboarding collects to create a new workspace (self-service registration). */
export interface SignUpInput {
  name: string
  description?: string
  logo?: string
  color?: string
  ownerName: string
  ownerEmail: string
  ownerPhone: string
  ownerPassword: string
  profile?: Record<string, unknown>
  corporate?: Record<string, unknown>
}

