import { useCallback, useEffect, useState } from "react"
import { browserSupportsWebAuthn } from "@simplewebauthn/browser"
import { Badge, Button } from "@/components/ui"
import { ConfirmDialog } from "@/components/feedback/ConfirmDialog"
import { getDeviceVerificationErrorMessage, getUserErrorMessage } from "@/lib/errors/get-user-message"
import {
  approveStaffDevice,
  listStaffDevices,
  registerStaffDevice,
  revokeStaffDevice,
  type StaffDevice,
} from "../services/device-security.service"

function formatDeviceDate(value?: string | null): string {
  if (!value) return "Not used yet"
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString()
}

export default function DeviceSecurityPanel({ notify }: { notify: (text: string) => void }) {
  const [devices, setDevices] = useState<StaffDevice[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [deviceName, setDeviceName] = useState("")
  const [password, setPassword] = useState("")
  const [revokeTarget, setRevokeTarget] = useState<StaffDevice | null>(null)
  const [supported] = useState(() => typeof window !== "undefined" && browserSupportsWebAuthn())

  const activeCount = devices.filter((device) => device.status === "ACTIVE").length
  const active = activeCount > 0

  const refresh = useCallback(async () => {
    const next = await listStaffDevices()
    setDevices(next)
    setError("")
  }, [])

  useEffect(() => {
    let active = true
    void listStaffDevices()
      .then((next) => {
        if (!active) return
        setDevices(next)
        setError("")
      })
      .catch((cause: unknown) => {
        if (active) setError(getDeviceVerificationErrorMessage(cause))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleRegister = async (event: React.FormEvent) => {
    event.preventDefault()
    setError("")
    setNotice("")
    setBusy(true)
    try {
      const result = await registerStaffDevice(deviceName, password, () => setPassword(""))
      setDeviceName("")
      setPassword("")
      const message =
        result.message ??
        (result.approvalRequired
          ? "Device registered. Approve it from an existing active device before signing in with it."
          : "Device registered and active. Future sign-ins will require this device.")
      setNotice(message)
      notify(message)
      await refresh()
    } catch (cause) {
      setError(getDeviceVerificationErrorMessage(cause))
    } finally {
      setPassword("")
      setBusy(false)
    }
  }

  const handleApprove = async (device: StaffDevice) => {
    setError("")
    setNotice("")
    setBusy(true)
    try {
      await approveStaffDevice(device.id)
      const message = `${device.deviceName} is now active for sign-in verification.`
      setNotice(message)
      notify(message)
      await refresh()
    } catch (cause) {
      setError(getDeviceVerificationErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  const handleRevoke = async (device: StaffDevice) => {
    setError("")
    setNotice("")
    setBusy(true)
    try {
      await revokeStaffDevice(device.id)
      const message = `${device.deviceName} removed.`
      setNotice(message)
      notify(message)
      await refresh()
    } catch (cause) {
      setError(getUserErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel appearance-panel">
      <div className="panel-head">
        <div>
          <b>Device 2FA</b>
          <span>
            Register a device-bound passkey. Once active, signing in to this MFI account requires your password and one of your active devices.
          </span>
        </div>
        <Badge tone={active ? "green" : "amber"}>{active ? "ACTIVE" : "SETUP REQUIRED"}</Badge>
      </div>

      {!supported && (
        <p className="form-error" role="alert">
          This browser does not support WebAuthn device verification. Use a supported browser over HTTPS to register a device.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="form-success" role="status">
          {notice}
        </p>
      )}

      <p className="text-sm" style={{ color: "var(--muted)" }}>
        {active
          ? `Device verification is active with ${activeCount} active ${activeCount === 1 ? "device" : "devices"}. Additional devices require approval from an existing active device.`
          : "Device verification is not active yet. Register your first device; it becomes active immediately and will be required for future sign-ins."}
      </p>

      {loading ? (
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          Loading registered devices…
        </p>
      ) : devices.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          No devices are registered for this account.
        </p>
      ) : (
        <div className="onb-community-list">
          {devices.map((device) => {
            const isActive = device.status === "ACTIVE"
            const isPending = device.status === "PENDING"
            const revokeDisabled = busy || (isActive && activeCount <= 1)
            return (
              <div key={device.id} className="onb-community-row" style={{ cursor: "default" }}>
                <span className="onb-community-name">
                  <b>{device.deviceName}</b>
                  <small>
                    {device.deviceType ?? "Device-bound passkey"} · {isActive ? `Last used ${formatDeviceDate(device.lastUsedAt)}` : `Registered ${formatDeviceDate(device.createdAt)}`}
                  </small>
                </span>
                <Badge tone={isActive ? "green" : isPending ? "amber" : "neutral"}>
                  {device.status}
                </Badge>
                {isPending && (
                  <Button
                    variant="secondary"
                    onClick={() => void handleApprove(device)}
                    disabled={busy || activeCount === 0}
                    title={activeCount === 0 ? "An active device is required to approve a pending device" : "Approve using an existing active device"}
                  >
                    Approve
                  </Button>
                )}
                <Button
                  variant="danger"
                  onClick={() => setRevokeTarget(device)}
                  disabled={revokeDisabled}
                  title={isActive && activeCount <= 1 ? "At least one active device must remain" : "Remove device"}
                >
                  Remove
                </Button>
              </div>
            )
          })}
        </div>
      )}

      <form onSubmit={handleRegister} noValidate style={{ marginTop: 16 }}>
        <div className="form-grid">
          <label className="field">
            <span>Device name</span>
            <input
              type="text"
              value={deviceName}
              maxLength={80}
              placeholder="Work laptop or security key"
              autoComplete="off"
              onChange={(event) => setDeviceName(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Current password</span>
            <input
              type="password"
              value={password}
              placeholder="Re-enter your password to register a device"
              autoComplete="current-password"
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
        </div>
        <div className="onb-actions">
          <span className="onb-top-note" />
          <Button type="submit" disabled={busy || !supported || deviceName.trim().length < 2 || !password}>
            {busy ? "Waiting for device…" : "Register this device"}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Remove device"
        description={
          revokeTarget
            ? `Remove "${revokeTarget.deviceName}" from your MFI account? You will no longer be able to use it for sign-in verification.`
            : ""
        }
        confirmLabel="Remove device"
        destructive
        onConfirm={() => {
          const target = revokeTarget
          setRevokeTarget(null)
          if (target) void handleRevoke(target)
        }}
        onClose={() => setRevokeTarget(null)}
      />
    </section>
  )
}
