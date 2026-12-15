import { useCallback, useEffect, useState } from "react"
import { endpoints } from "@/services/api/endpoints"
import { apiClient } from "@/services/api/client"
import { parseRecipientFile } from "./parse-recipients"
import { useAuthorization } from "@/features/administrators/hooks/useAuthorization"

type Row = { id: string; rowNumber: number; recipientName?: string | null; phone: string; network?: string | null; dataBundle?: string | null; status: string; error?: string | null; productId?: string | null; amount?: string | number | null; reference?: string | null }
type Batch = { id: string; name: string; reference: string; status: string; totalAmount: string | number; recipientCount: number; rows: Row[] }
type BatchSummary = Omit<Batch, "rows">
type Plan = { productId: string; dataBundle: string; amount: string; validity: string }
type BatchStats = { batchCount: number; totalRecipients: number; deliveredRecipients: number; inProgressRecipients: number; attentionRecipients: number; deliveredAmount: number }
type PreviewRow = { name?: string; phone: string }
type CheckedPreviewRow = PreviewRow & { rowNumber: number; normalizedPhone: string; likelyNetwork: string | null; error: string | null }
const money = (value: string | number) => `₦${Number(value).toLocaleString("en-NG")}`
const savedPlanProductId = (batch: Batch | null, network: string) => batch?.rows.find((row) => row.status === "VALID" && row.network === network)?.productId ?? ""
const validTwoFactorCode = (value: string) => /^(?:\d{6}|\d{6}-[a-f0-9]{8})$/i.test(value)

function normalizePreviewPhone(value: string): string {
  const phone = value.trim().replace(/[\s()-]/g, "")
  if (/^\d{10}$/.test(phone)) return `0${phone}`
  if (/^234\d{10}$/.test(phone)) return `+${phone}`
  return phone
}

function estimateNetwork(phone: string): string | null {
  const digits = phone.replace(/\D/g, "")
  const national = digits.startsWith("234") && digits.length === 13
    ? digits.slice(3)
    : digits.startsWith("0") && digits.length === 11
      ? digits.slice(1)
      : digits
  const prefix = national.startsWith("0") ? national.slice(1) : national
  const prefixes: Array<[string, string[]]> = [
    ["MTN", ["7025", "7026", "703", "706", "707", "803", "806", "810", "813", "814", "816", "903", "906", "910", "913", "916"]],
    ["Airtel", ["701", "708", "802", "808", "812", "901", "902", "904", "907", "911", "912"]],
    ["Glo", ["705", "805", "807", "811", "815", "905", "915"]],
    ["9mobile", ["809", "817", "818", "908", "909"]],
  ]
  return prefixes.find(([, values]) => values.some((value) => prefix.startsWith(value)))?.[0] ?? null
}

function checkPreviewRows(rows: PreviewRow[]): CheckedPreviewRow[] {
  const seen = new Set<string>()
  return rows.map((row, index) => {
    const normalizedPhone = normalizePreviewPhone(row.phone)
    let error: string | null = null
    if (!normalizedPhone) error = "Phone number is required"
    else if (!/^\+?\d{10,15}$/.test(normalizedPhone)) error = "Enter a valid phone number"
    else if (seen.has(normalizedPhone)) error = "Duplicate phone number"
    else seen.add(normalizedPhone)
    return { ...row, rowNumber: index + 1, normalizedPhone, likelyNetwork: estimateNetwork(normalizedPhone), error }
  })
}

export default function VasBatchesPage() {
  const { can } = useAuthorization()
  const [batches, setBatches] = useState<BatchSummary[]>([])
  const [previewRows, setPreviewRows] = useState<PreviewRow[] | null>(null)
  const [previewFileName, setPreviewFileName] = useState("")
  const [stats, setStats] = useState<BatchStats | null>(null)
  const [active, setActive] = useState<Batch | null>(null)
  const [plans, setPlans] = useState<Record<string, Plan[]>>({})
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [pin, setPin] = useState("")
  const [twoFactorCode, setTwoFactorCode] = useState("")
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<{ id: string; batchId: string; purpose: "VAS_BULK_APPROVE" | "VAS_BULK_RETRY"; destination: string | null; method: "EMAIL" | "AUTHENTICATOR" } | null>(null)
  const [busy, setBusy] = useState(false)
  const [refreshingStatusRowId, setRefreshingStatusRowId] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const checkedPreview = previewRows ? checkPreviewRows(previewRows) : []
  const invalidPreviewCount = checkedPreview.filter((row) => row.error).length
  const duplicatePreviewCount = checkedPreview.filter((row) => row.error === "Duplicate phone number").length

  function removeDuplicatePreviewRows() {
    if (!previewRows) return
    const seen = new Set<string>()
    const uniqueRows = previewRows.filter((row) => {
      const normalizedPhone = normalizePreviewPhone(row.phone)
      if (!normalizedPhone || !/^\+?\d{10,15}$/.test(normalizedPhone)) return true
      if (seen.has(normalizedPhone)) return false
      seen.add(normalizedPhone)
      return true
    })
    setPreviewRows(uniqueRows)
    setMessage(`Removed ${previewRows.length - uniqueRows.length} duplicate ${previewRows.length - uniqueRows.length === 1 ? "number" : "numbers"}`)
  }

  function removePreviewRow(index: number) {
    setPreviewRows((current) => current?.filter((_, rowIndex) => rowIndex !== index) ?? null)
  }

  const refresh = useCallback(async (id?: string): Promise<Batch | undefined> => {
    const data = await apiClient.get<BatchSummary[]>(endpoints.vasBatches.list)
    setBatches(data)
    if (id) {
      const batch = await apiClient.get<Batch>(endpoints.vasBatches.batch(id))
      setActive(batch)
      return batch
    } else if (active) {
      const batch = await apiClient.get<Batch>(endpoints.vasBatches.batch(active.id))
      setActive(batch)
      return batch
    }
    return undefined
  }, [active])

  async function loadStats() {
    const result = await apiClient.get<BatchStats>(endpoints.vasBatches.stats)
    setStats(result)
  }

  useEffect(() => {
    void Promise.all([refresh(), loadStats()]).catch((e: Error) => setError(e.message))
  }, []) // initial load
  useEffect(() => {
    if (!active || !["PROCESSING", "VALIDATING"].includes(active.status)) return
    const timer = window.setInterval(() => {
      void refresh(active.id).then((batch) => {
        if (batch?.status === "READY" && active.status === "VALIDATING") void loadPlans(batch.id)
        if (batch && active.status === "PROCESSING" && batch.status !== "PROCESSING") void loadStats()
        if (batch && active.status === "VALIDATING" && batch.status !== "VALIDATING") void loadStats()
      }).catch(() => undefined)
    }, 4000)
    return () => window.clearInterval(timer)
  }, [active?.id, active?.status, refresh])

  async function importFile(file?: File) {
    if (!file) return
    setBusy(true); setError(""); setMessage("")
    try {
      const recipients = await parseRecipientFile(file)
      if (recipients.length > 5000) throw new Error("A batch can contain up to 5,000 recipients")
      setPreviewFileName(file.name)
      setPreviewRows(recipients)
      setMessage("Review the recipient rows and fix any highlighted issues before saving the batch")
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to import this file") }
    finally { setBusy(false) }
  }

  async function savePreview() {
    if (!previewRows || invalidPreviewCount > 0) return
    setBusy(true); setError(""); setMessage("")
    try {
      const rows = checkedPreview.map((row) => ({ name: row.name?.trim() || undefined, phone: row.normalizedPhone }))
      const batch = await apiClient.post<Batch>(endpoints.vasBatches.list, { name: previewFileName.replace(/\.(csv|xlsx)$/i, ""), rows })
      setPreviewRows(null); setPreviewFileName(""); await refresh(batch.id); await loadStats(); setMessage(`Saved ${rows.length} recipients to the batch`)
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save the batch") }
    finally { setBusy(false) }
  }

  async function validate() {
    if (!active) return
    setBusy(true); setError("")
    try {
      const result = await apiClient.post<Batch | Pick<Batch, "id" | "status" | "recipientCount">>(endpoints.vasBatches.validate(active.id))
      const completedBatch = result.status !== "VALIDATING" && "rows" in result ? result : null
      setActive((current) => completedBatch ?? (current ? {
        ...current,
        status: result.status,
        rows: result.status === "VALIDATING" ? (current.rows ?? []).map((row) =>
          row.status === "VALID" || row.status === "VALIDATING" || row.error?.startsWith("Network lookup failed")
            ? { ...row, status: "VALIDATING", error: null, network: null }
            : row,
        ) : current.rows,
      } : null))
      await loadStats()
      const resultRows = completedBatch?.rows ?? active.rows
      const validatedRecipientCount = resultRows.filter((row) => row.status === "VALID").length
      const skippedRecipientCount = resultRows.length - validatedRecipientCount
      setMessage(result.status === "READY"
        ? skippedRecipientCount === 0
          ? "All recipient numbers are valid"
          : `${validatedRecipientCount} of ${resultRows.length} recipients are valid. The remaining ${skippedRecipientCount} will be excluded from disbursement.`
        : result.status === "VALIDATING"
          ? "Network checks queued. Results will appear as they finish."
          : "More than 95% of recipients must validate before plan selection. Review the invalid rows and try again.")
      if (result.status === "READY") await loadPlans(result.id)
    }
    catch (e) { setError(e instanceof Error ? e.message : "Validation failed") }
    finally { setBusy(false) }
  }

  async function retryInvalidRow(rowId: string) {
    if (!active) return
    const rowNumber = active.rows.find((row) => row.id === rowId)?.rowNumber
    setBusy(true); setError(""); setMessage("")
    try {
      const batch = await apiClient.post<Batch>(endpoints.vasBatches.retryRowValidation(active.id, rowId))
      setActive(batch)
      await loadStats()
      setMessage(`Retrying network check for row ${rowNumber ?? ""}.`)
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to retry this row") }
    finally { setBusy(false) }
  }

  async function loadPlans(id: string) {
    try { const result = await apiClient.get<Record<string, Plan[]>>(endpoints.vasBatches.plans(id)); setPlans(result); setSelected({}) }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to load data plans") }
  }

  async function choosePlans() {
    if (!active) return
    setBusy(true); setError("")
    try {
      const batchNetworks = [...new Set(active.rows.filter((row) => row.status === "VALID").map((row) => row.network).filter((value): value is string => Boolean(value)))]
      const selections = batchNetworks.flatMap((network) => {
        const productId = network in selected ? selected[network] : savedPlanProductId(active, network)
        const plan = plans[network]?.find((item) => item.productId === productId)
        return plan ? [{ network, productId: plan.productId, amount: Number(plan.amount) }] : []
      })
      if (selections.length !== batchNetworks.length) { setError("Choose a data plan for each network"); return }
      const batch = await apiClient.post<Batch>(endpoints.vasBatches.plans(active.id), { selections }); setActive(batch); setSelected({}); setMessage("Data plans saved")
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save plan selection") }
    finally { setBusy(false) }
  }

  async function requestTwoFactorCode(purpose: "VAS_BULK_APPROVE" | "VAS_BULK_RETRY") {
    if (!active || !pin) return
    setBusy(true); setError(""); setMessage("")
    try {
      const result = await apiClient.post<{ challengeId: string; destination: string | null; method?: "EMAIL" | "AUTHENTICATOR" }>(endpoints.mfiSecurity.requestTwoFactorCode, {
        pin,
        purpose,
        resourceRef: active.id,
      }, { timeoutMs: 35_000 })
      const method = result.method ?? "EMAIL"
      setTwoFactorChallenge({ id: result.challengeId, batchId: active.id, purpose, destination: result.destination, method })
      setTwoFactorCode("")
      setMessage(method === "AUTHENTICATOR" ? "Open your authenticator app and enter the current code." : `Verification code sent to ${result.destination}. It expires in 5 minutes.`)
    } catch (e) { setError(e instanceof Error ? e.message : "Could not send the verification code") }
    finally { setBusy(false) }
  }

  async function approve() {
    if (!active) return
    if (twoFactorChallenge?.batchId !== active.id || twoFactorChallenge.purpose !== "VAS_BULK_APPROVE") {
      await requestTwoFactorCode("VAS_BULK_APPROVE")
      return
    }
    if (!validTwoFactorCode(twoFactorCode)) { setError("Enter the six-digit code or a saved recovery code"); return }
    setBusy(true); setError("")
    try { const batch = await apiClient.post<Batch>(endpoints.vasBatches.approve(active.id), { pin, challengeId: twoFactorChallenge.id, twoFactorCode }); setPin(""); setTwoFactorCode(""); setTwoFactorChallenge(null); setActive(batch); await refresh(batch.id); await loadStats(); setMessage("Batch approved and queued for disbursement") }
    catch (e) { setTwoFactorChallenge(null); setTwoFactorCode(""); setError(e instanceof Error ? e.message : "Approval failed") }
    finally { setBusy(false) }
  }

  async function retryFailedPurchases() {
    if (!active || !pin) return
    if (twoFactorChallenge?.batchId !== active.id || twoFactorChallenge.purpose !== "VAS_BULK_RETRY") {
      await requestTwoFactorCode("VAS_BULK_RETRY")
      return
    }
    if (!validTwoFactorCode(twoFactorCode)) { setError("Enter the six-digit code or a saved recovery code"); return }
    setBusy(true); setError("")
    try {
      const batch = await apiClient.post<Batch>(endpoints.vasBatches.retryFailed(active.id), { pin, challengeId: twoFactorChallenge.id, twoFactorCode })
      setPin(""); setTwoFactorCode(""); setTwoFactorChallenge(null); setActive(batch); await refresh(batch.id); await loadStats()
      setMessage("Failed purchases were re-queued for disbursement")
    } catch (e) { setTwoFactorChallenge(null); setTwoFactorCode(""); setError(e instanceof Error ? e.message : "Unable to retry failed purchases") }
    finally { setBusy(false) }
  }

  async function refreshUnfinishedRows() {
    if (!active) return
    const pendingCount = active.rows.filter((row) => row.status === "PENDING").length
    const processingCount = active.rows.filter((row) => row.status === "PROCESSING").length
    setBusy(true); setError(""); setMessage("")
    try {
      const batch = await apiClient.post<Batch>(endpoints.vasBatches.refreshUnfinished(active.id))
      setActive(batch); await refresh(batch.id)
      setMessage(`Requeued ${pendingCount} pending purchases and requested status checks for ${processingCount} processing purchases`)
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to refresh unfinished rows") }
    finally { setBusy(false) }
  }

  async function refreshRowStatus(row: Row) {
    if (!active) return
    setRefreshingStatusRowId(row.id); setError(""); setMessage("")
    try {
      const batch = await apiClient.post<Batch>(endpoints.vasBatches.refreshRowStatus(active.id, row.id))
      setActive(batch); await refresh(batch.id)
      setMessage(`Requested a provider status check for row ${row.rowNumber}; the purchase will not be resubmitted`)
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to check provider status") }
    finally { setRefreshingStatusRowId(null) }
  }

  function exportBatch(batch: Batch) {
    const cells = [["Row", "Recipient", "Phone", "Network", "Bundle", "Product", "Amount", "Status", "Reference", "Result"]]
    for (const row of batch.rows) cells.push([String(row.rowNumber), row.recipientName ?? "", row.phone, row.network ?? "", row.dataBundle ?? plans[row.network ?? ""]?.find((plan) => plan.productId === row.productId)?.dataBundle ?? "", row.productId ?? "", row.amount == null ? "" : String(row.amount), row.status, row.reference ?? "", row.error ?? ""])
    const csv = cells.map((row) => row.map((value) => `"${value.replace(/"/g, '""')}"`).join(",")).join("\r\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const link = document.createElement("a")
    link.href = url; link.download = `${batch.reference}-delivery-report.csv`; link.click(); URL.revokeObjectURL(url)
  }

  function downloadTemplate() {
    const blob = new Blob(["name,phone\r\n"], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url; link.download = "bulk-data-template.csv"; link.click(); URL.revokeObjectURL(url)
  }

  async function updateRecipient(row: Row, field: "recipientName" | "phone", value: string) {
    if (!active) return
    const rows = active.rows.map((item) => ({ id: item.id, name: item.id === row.id && field === "recipientName" ? value : item.recipientName ?? undefined, phone: item.id === row.id && field === "phone" ? value : item.phone }))
    setActive({ ...active, rows: active.rows.map((item) => item.id === row.id ? { ...item, [field]: value, status: "INVALID", network: null, error: null } : item), status: "DRAFT" })
    try { const result = await apiClient.patch<Batch>(`${endpoints.vasBatches.batch(active.id)}/recipients`, { rows }); setActive(result) }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to update recipient") }
  }

  const validRecipients = active?.rows.filter((row) => row.status === "VALID") ?? []
  const networks = [...new Set(validRecipients.map((row) => row.network).filter((v): v is string => Boolean(v)))]
  const selectedPlanId = (network: string) => (network in selected ? selected[network] : savedPlanProductId(active, network))
  const planForNetwork = (network: string) => plans[network]?.find((plan) => plan.productId === selectedPlanId(network))
  const allNetworksChosen = networks.every((network) => Boolean(planForNetwork(network)))
  const hasPlanChanges = networks.some((network) => (planForNetwork(network)?.productId ?? "") !== savedPlanProductId(active, network))
  const retryableRows = active?.rows.filter((row) => {
    const errorMessage = row.error?.trim().toLowerCase()
    const providerReferenceLengthError = Boolean(errorMessage?.includes("transaction reference") && errorMessage.includes("18") && errorMessage.includes("25"))
    const invalidStoredReference = Boolean(row.reference && (row.reference.length < 18 || row.reference.length > 25))
    return row.status === "FAILED" || (row.status === "PROCESSING" && Boolean(errorMessage?.includes("debit account is required") || errorMessage?.includes("invalid account number") || providerReferenceLengthError || invalidStoredReference))
  }) ?? []
  const retryTotal = retryableRows.reduce((sum, row) => sum + Number(row.amount ?? 0), 0)
  const unfinishedRowsCount = active?.rows.filter((row) => row.status === "PENDING" || row.status === "PROCESSING").length ?? 0

  return <main className="mx-auto max-w-7xl space-y-6 p-6">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-sm font-medium text-blue-700">VAS disbursement</p><h1 className="mt-1 text-2xl font-semibold text-slate-950">Bulk data</h1><p className="mt-2 text-sm text-slate-600">Upload recipient numbers, choose a data bundle for each network, then approve with the community wallet PIN.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={downloadTemplate} className="inline-flex items-center rounded-lg border border-blue-300 bg-blue-100 px-4 py-2.5 text-sm font-semibold text-blue-900 hover:bg-blue-200">Download CSV template</button>
        {can("vas.create") && <label className={`inline-flex cursor-pointer items-center rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white ${busy || previewRows ? "opacity-50" : ""}`}>{busy ? "Working…" : "Upload CSV or XLSX"}<input className="sr-only" type="file" accept=".csv,.xlsx" disabled={busy || previewRows !== null} onChange={(e) => { void importFile(e.target.files?.[0]); e.currentTarget.value = "" }} /></label>}
      </div></header>
    {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}{message && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Bulk data analytics">
      {[
        { label: "Recipients", value: stats?.totalRecipients.toLocaleString() ?? "—", note: `${stats?.batchCount.toLocaleString() ?? "—"} batches total`, accent: "text-slate-950" },
        { label: "Delivered", value: stats?.deliveredRecipients.toLocaleString() ?? "—", note: "Successful data purchases", accent: "text-emerald-700" },
        { label: "In progress", value: stats?.inProgressRecipients.toLocaleString() ?? "—", note: `${stats?.attentionRecipients.toLocaleString() ?? "—"} need attention`, accent: "text-blue-700" },
        { label: "Amount delivered", value: stats ? money(stats.deliveredAmount) : "—", note: "Confirmed successful purchases", accent: "text-slate-950" },
      ].map((card) => <article key={card.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-medium text-slate-500">{card.label}</p><p className={`mt-2 text-xl font-semibold tracking-tight ${card.accent}`}>{card.value}</p><p className="mt-1 text-[11px] text-slate-500">{card.note}</p></article>)}
    </section>
    {previewRows ? <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-lg font-semibold text-slate-950">Review upload before saving</h2><p className="mt-1 text-sm text-slate-500">{previewFileName} · {checkedPreview.length.toLocaleString()} recipients</p></div><div className="flex gap-3 text-sm"><span className="text-emerald-700">{(checkedPreview.length - invalidPreviewCount).toLocaleString()} valid</span><span className={invalidPreviewCount ? "font-medium text-red-700" : "text-slate-500"}>{invalidPreviewCount.toLocaleString()} issues</span></div></div>
      <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">Check the phone number format and duplicates. Every row must pass these checks before it is sent. Network labels are estimated from number prefixes; the provider check after saving determines the actual network.</p>
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">{duplicatePreviewCount ? `${duplicatePreviewCount} duplicate ${duplicatePreviewCount === 1 ? "number" : "numbers"} found` : "No duplicate numbers found"}</p><button type="button" disabled={busy || duplicatePreviewCount === 0} onClick={removeDuplicatePreviewRows} className="rounded-lg border border-amber-300 px-3 py-2 text-sm font-medium text-amber-800 disabled:cursor-not-allowed disabled:opacity-50">Remove duplicates</button></div>
      <div className="max-h-[520px] overflow-auto rounded-lg border border-slate-200"><table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Row</th><th className="p-3">Recipient name <span className="font-normal normal-case">(optional)</span></th><th className="p-3">Phone number</th><th className="p-3">Likely network</th><th className="p-3">Validation</th><th className="p-3">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{checkedPreview.map((row, index) => <tr key={index} className={row.error ? "bg-red-50/60" : ""}><td className="p-3 text-slate-500">{row.rowNumber}</td><td className="p-2"><input className="w-full min-w-36 rounded border border-slate-200 bg-white px-2 py-1.5" value={row.name ?? ""} placeholder="Name (optional)" onChange={(e) => setPreviewRows((current) => current?.map((item, i) => i === index ? { ...item, name: e.target.value } : item) ?? null)} /></td><td className="p-2"><input className={`w-full min-w-36 rounded border bg-white px-2 py-1.5 ${row.error ? "border-red-300" : "border-slate-200"}`} value={row.phone} onChange={(e) => setPreviewRows((current) => current?.map((item, i) => i === index ? { ...item, phone: e.target.value } : item) ?? null)} /></td><td className="p-3 text-xs text-slate-600">{row.likelyNetwork ?? "Couldn’t estimate"}</td><td className={`p-3 text-xs ${row.error ? "font-medium text-red-700" : "text-emerald-700"}`}>{row.error ?? "Valid"}</td><td className="p-2"><button type="button" onClick={() => removePreviewRow(index)} className="rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50">Remove</button></td></tr>)}</tbody></table></div>
      <div className="flex flex-wrap items-center justify-between gap-3"><button disabled={busy} onClick={() => { setPreviewRows(null); setPreviewFileName(""); setMessage(""); setError("") }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">Cancel upload</button><button disabled={busy || invalidPreviewCount > 0} onClick={() => void savePreview()} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Saving…" : `Save ${checkedPreview.length.toLocaleString()} recipients`}</button></div>
    </section> : !active ? <section className="rounded-xl border border-slate-200 bg-white p-5"><div className="mb-4 flex items-center justify-between"><h2 className="font-semibold text-slate-900">Recent batches</h2><span className="text-xs text-slate-500">CSV and XLSX, up to 5,000 rows</span></div><div className="divide-y divide-slate-100">{batches.length ? batches.map((batch) => <button key={batch.id} onClick={() => { setError(""); void refresh(batch.id).then((full) => { if (!full) return; const readyForPlans = full.status === "READY" && full.rows.some((r) => r.status === "VALID") && can("vas.create"); const needsBundleNames = full.rows.some((row) => row.productId && row.network && !row.dataBundle); if (readyForPlans || needsBundleNames) void loadPlans(batch.id) }).catch((e: Error) => setError(e.message)) }} className="flex w-full flex-wrap items-center justify-between gap-3 py-4 text-left hover:bg-slate-50"><span><span className="block font-medium text-slate-900">{batch.name}</span><span className="text-xs text-slate-500">{batch.reference} · {batch.recipientCount} recipients</span></span><span className="flex items-center gap-4 text-sm"><span className="text-slate-600">{money(batch.totalAmount)}</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium">{batch.status}</span></span></button>) : <p className="py-10 text-center text-sm text-slate-500">No disbursement batches yet. Upload a recipient CSV or XLSX to begin.</p>}</div></section> : <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><button className="text-sm font-medium text-blue-700" onClick={() => { setActive(null); setError(""); setMessage("") }}>← All batches</button><h2 className="mt-2 text-xl font-semibold">{active.name}</h2><p className="text-xs text-slate-500">{active.reference} · {active.status}</p></div><div className="flex items-center gap-4"><div className="text-right"><p className="text-xs text-slate-500">Estimated total · {validRecipients.length} eligible recipients</p><p className="text-xl font-semibold">{money(active.totalAmount)}</p></div>{can("vas.export") && <button onClick={() => exportBatch(active)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">Export report</button>}</div></div>
      <div className="max-h-[440px] overflow-auto rounded-lg border border-slate-200"><table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Row</th><th className="p-3">Recipient</th><th className="p-3">Phone</th><th className="p-3">Network</th><th className="p-3">Data bundle</th><th className="p-3">Status</th></tr></thead><tbody className="divide-y divide-slate-100">{active.rows.map((row) => <tr key={row.id}><td className="p-3 text-slate-500">{row.rowNumber}</td><td className="p-2"><input className="w-40 rounded border border-slate-200 px-2 py-1" disabled={!["DRAFT", "READY"].includes(active.status)} value={row.recipientName ?? ""} placeholder="Name (optional)" onBlur={(e) => { if (e.target.value !== (row.recipientName ?? "")) void updateRecipient(row, "recipientName", e.target.value) }} /></td><td className="p-2"><input className="w-36 rounded border border-slate-200 px-2 py-1" disabled={!["DRAFT", "READY"].includes(active.status)} value={row.phone} onChange={(e) => setActive({ ...active, rows: active.rows.map((r) => r.id === row.id ? { ...r, phone: e.target.value } : r) })} onBlur={(e) => { if (e.target.value !== row.phone) void updateRecipient(row, "phone", e.target.value) }} /></td><td className="p-3">{row.network ?? "—"}</td><td className="p-3 text-sm">{row.dataBundle ?? plans[row.network ?? ""]?.find((plan) => plan.productId === row.productId)?.dataBundle ?? row.productId ?? "—"}</td><td className="p-3"><div className="space-y-1"><span className={row.status === "SUCCESS" ? "font-medium text-emerald-700" : row.status === "INVALID" || row.status === "FAILED" ? "font-medium text-red-700" : row.status === "PENDING" || row.status === "PROCESSING" || row.status === "VALIDATING" ? "font-medium text-blue-700" : "font-medium text-slate-700"}>{row.status}</span>{row.error && <p className="max-w-64 text-xs text-slate-500">{row.error}</p>}{row.status === "PROCESSING" && row.reference && can("vas.approve") && <button disabled={busy || refreshingStatusRowId === row.id} onClick={() => void refreshRowStatus(row)} className="text-xs font-semibold text-blue-700 hover:text-blue-900 disabled:opacity-50">{refreshingStatusRowId === row.id ? "Checking…" : "Check provider status"}</button>}</div></td></tr>)}</tbody></table></div>
      {active.rows.some((row) => row.status === "INVALID") && can("vas.create") && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-3"><span className="mr-2 text-sm font-medium text-red-800">Retry an individual invalid row:</span>{active.rows.filter((row) => row.status === "INVALID").map((row) => { const retryable = /^\+?\d{10,15}$/.test(row.phone) && !active.rows.some((other) => other.id !== row.id && other.phone === row.phone); return <button key={row.id} type="button" disabled={busy || active.status === "PROCESSING" || !retryable} title={!retryable ? "Fix the phone format or remove the duplicate first." : `Retry row ${row.rowNumber}`} onClick={() => void retryInvalidRow(row.id)} className="rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 disabled:cursor-not-allowed disabled:opacity-50">Retry row {row.rowNumber}</button>})}</div>}
      {active.status === "DRAFT" && can("vas.create") && <button disabled={busy} onClick={() => void validate()} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Validate all rows</button>}
      {active.status === "READY" && can("vas.create") && <div className="space-y-4 rounded-lg bg-slate-50 p-4"><div><h3 className="font-semibold">Select a data bundle</h3><p className="text-sm text-slate-600">Choose one bundle for each network. Only validated recipients are included in the estimated cost and disbursement.</p><p className="mt-1 text-xs text-slate-500">{validRecipients.length} of {active.rows.length} recipients are eligible{validRecipients.length < active.rows.length ? `; ${active.rows.length - validRecipients.length} invalid ${active.rows.length - validRecipients.length === 1 ? "row is" : "rows are"} excluded.` : "."}</p></div>{networks.map((network) => <label key={network} className="grid gap-2 text-sm font-medium sm:grid-cols-[120px_1fr]"><span className="self-center">{network}</span><select className="rounded-lg border border-slate-300 bg-white p-2.5" value={planForNetwork(network)?.productId ?? ""} onChange={(e) => setSelected((current) => ({ ...current, [network]: e.target.value }))}><option value="">Select a plan</option>{(plans[network] ?? []).map((plan) => <option key={plan.productId} value={plan.productId}>{plan.dataBundle} · {money(plan.amount)} · {plan.validity}</option>)}</select></label>)}<button disabled={busy || !allNetworksChosen || !hasPlanChanges} onClick={() => void choosePlans()} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save plan selection</button></div>}
      {active.status === "READY" && validRecipients.length > 0 && validRecipients.every((r) => Boolean(r.productId && r.amount)) && can("vas.approve") && <div className="flex flex-wrap items-end gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4"><label className="grid gap-1 text-sm font-medium">Community wallet PIN<input type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2" /></label><button disabled={busy || !pin} onClick={() => void approve()} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve and disburse · {money(active.totalAmount)}</button><p className="w-full text-xs text-slate-600">Only validated recipients will be disbursed. Approval debits spendable Operations and Dues funds; escrow and other reserved funds are excluded.</p></div>}
      {["PARTIAL", "FAILED", "PROCESSING"].includes(active.status) && retryableRows.length > 0 && can("vas.approve") && <div className="flex flex-wrap items-end gap-3 rounded-lg border border-red-200 bg-red-50 p-4"><div className="mr-auto"><h3 className="font-semibold text-red-900">Retry rejected purchases</h3><p className="mt-1 text-sm text-red-800">{retryableRows.length} failed {retryableRows.length === 1 ? "recipient" : "recipients"} · {money(retryTotal)}. Any prior unrefunded rejection will be reversed before retrying. Check the provider error details before retrying.</p></div><label className="grid gap-1 text-sm font-medium">Community wallet PIN<input type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2" /></label><button disabled={busy || !pin} onClick={() => void retryFailedPurchases()} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Queuing…" : `Retry ${retryableRows.length} rejected`}</button></div>}
      {active.status === "VALIDATING" && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-blue-50 p-3"><p className="text-sm text-blue-800">Checking phone numbers and detecting their mobile networks. You can retry rows that remain stuck or had a network lookup failure.</p>{can("vas.create") && <button disabled={busy} onClick={() => void validate()} className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm font-semibold text-blue-800 disabled:opacity-50">{busy ? "Retrying…" : "Retry network checks"}</button>}</div>}
      {active.status === "PROCESSING" && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-blue-50 p-3"><p className="text-sm text-blue-800">Disbursement is in progress. Pending purchases can be resumed; processing purchases are checked with the provider without resubmitting them.</p>{unfinishedRowsCount > 0 && can("vas.approve") && <button disabled={busy} onClick={() => void refreshUnfinishedRows()} className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm font-semibold text-blue-800 disabled:opacity-50">{busy ? "Refreshing…" : `Refresh ${unfinishedRowsCount} unfinished`}</button>}</div>}
    </section>}
    {active && twoFactorChallenge?.batchId === active.id && <section className="mx-auto mt-4 flex max-w-3xl flex-wrap items-end gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4">
      <label className="grid gap-1 text-sm font-medium">{twoFactorChallenge.method === "AUTHENTICATOR" ? "Authenticator code" : "Email verification code"}<span className="text-xs font-normal text-slate-600">{twoFactorChallenge.method === "AUTHENTICATOR" ? "Open your authenticator app · code changes every 30 seconds. A saved recovery code also works." : `Sent to ${twoFactorChallenge.destination} · expires in 5 minutes`}</span><input inputMode={twoFactorChallenge.method === "AUTHENTICATOR" ? "text" : "numeric"} autoComplete="one-time-code" autoCapitalize="none" maxLength={twoFactorChallenge.method === "AUTHENTICATOR" ? 15 : 6} value={twoFactorCode} onChange={(event) => setTwoFactorCode(event.target.value.replace(twoFactorChallenge.method === "AUTHENTICATOR" ? /[^0-9a-f-]/gi : /\D/g, "").slice(0, twoFactorChallenge.method === "AUTHENTICATOR" ? 15 : 6))} className="rounded-lg border border-slate-300 bg-white px-3 py-2" /></label>
      {twoFactorChallenge.method === "EMAIL" && <button type="button" disabled={busy} onClick={() => void requestTwoFactorCode(twoFactorChallenge.purpose)} className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm font-semibold text-blue-800">Resend code</button>}
    </section>}
  </main>
}
