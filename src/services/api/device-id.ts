const DEVICE_ID_STORAGE_KEY = "fs_enterprise_device_id"
const DEVICE_ID_PATTERN = /^[A-Za-z0-9._:-]{8,200}$/

let cachedDeviceId: string | null = null

function randomDeviceSuffix(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

/** Stable browser identifier sent as `X-Device-Id` to bind session tokens. */
export function getOrCreateDeviceId(): string | null {
  if (typeof window === "undefined") return null
  if (cachedDeviceId) return cachedDeviceId
  const stored = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY)
  if (stored && DEVICE_ID_PATTERN.test(stored)) {
    cachedDeviceId = stored
    return stored
  }
  const created = `ent-${randomDeviceSuffix()}`
  window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created)
  cachedDeviceId = created
  return created
}
