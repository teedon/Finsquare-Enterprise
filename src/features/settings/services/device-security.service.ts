import {
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser"
import { apiClient, endpoints } from "@/services/api"

export type StaffDeviceStatus = "ACTIVE" | "PENDING" | "REVOKED"

export interface StaffDevice {
  id: string
  deviceName: string
  deviceType?: string | null
  backedUp?: boolean
  status: StaffDeviceStatus
  createdAt: string
  approvedAt?: string | null
  lastUsedAt?: string | null
  approvedById?: string | null
}

interface RegistrationOptionsResponse {
  options: PublicKeyCredentialCreationOptionsJSON
  approvalRequired?: boolean
}

interface DeviceRegistrationResponse {
  device: StaffDevice
  message?: string
}

interface DeviceApprovalResponse {
  approved: boolean
  deviceId: string
}

function assertServerOptions<T>(options: T | null | undefined, message: string): T {
  if (!options || typeof options !== "object") throw new Error(message)
  return options
}

export async function listStaffDevices(): Promise<StaffDevice[]> {
  const devices = await apiClient.get<StaffDevice[]>(endpoints.mfiSecurity.devices)
  return Array.isArray(devices) ? devices : []
}

export async function registerStaffDevice(
  deviceName: string,
  password: string,
  onChallengeReceived?: () => void,
): Promise<DeviceRegistrationResponse & { approvalRequired: boolean }> {
  const name = deviceName.trim()
  if (name.length < 2 || name.length > 80) {
    throw new Error("Device name must be between 2 and 80 characters.")
  }
  if (!password) {
    throw new Error("Enter your account password to register a device.")
  }

  // The server creates the WebAuthn challenge; the browser only signs it with
  // a device-bound credential. Never accept credential options from the client.
  const begin = await apiClient.post<RegistrationOptionsResponse>(
    endpoints.mfiSecurity.deviceRegistrationOptions,
    { deviceName: name, password },
  )
  const options = assertServerOptions(
    begin?.options,
    "Device registration could not be started. Try again.",
  )
  onChallengeReceived?.()
  const response = await startRegistration({ optionsJSON: options })
  const result = await apiClient.post<DeviceRegistrationResponse>(
    endpoints.mfiSecurity.deviceRegistrationVerify,
    { response },
  )
  return { ...result, approvalRequired: Boolean(begin.approvalRequired) }
}

export async function approveStaffDevice(
  deviceId: string,
): Promise<DeviceApprovalResponse> {
  if (!deviceId) throw new Error("Choose a pending device to approve.")
  const options = await apiClient.post<PublicKeyCredentialRequestOptionsJSON>(
    endpoints.mfiSecurity.deviceApprovalOptions(deviceId),
    undefined,
  )
  const assertionOptions = assertServerOptions(
    options,
    "Device approval could not be started. Try again.",
  )
  const response = await startAuthentication({ optionsJSON: assertionOptions })
  return apiClient.post<DeviceApprovalResponse>(
    endpoints.mfiSecurity.deviceApprovalVerify(deviceId),
    { response },
  )
}

export async function revokeStaffDevice(deviceId: string): Promise<void> {
  if (!deviceId) throw new Error("Choose a device to remove.")
  await apiClient.delete(endpoints.mfiSecurity.deviceRevoke(deviceId))
}
