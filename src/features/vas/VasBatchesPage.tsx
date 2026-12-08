import { useCallback, useEffect, useState } from "react"
import { endpoints } from "@/services/api/endpoints"
import { apiClient } from "@/services/api/client"
import { parseRecipientFile } from "./parse-recipients"
import { useAuthorization } from "@/features/administrators/hooks/useAuthorization"

type Row = { id: string; rowNumber: number; recipientName?: string | null; phone: string; network?: string | null; status: string; error?: string | null; productId?: string | null; amount?: string | number | null; reference?: string | null }
type Batch = { id: string; name: string; reference: string; status: string; totalAmount: string | number; recipientCount: number; rows: Row[] }
type BatchSummary = Omit<Batch, "rows">
type Plan = { productId: string; dataBundle: string; amount: string; validity: string }
type BatchStats = { batchCount: number; totalRecipients: number; deliveredRecipients: number; inProgressRecipients: number; attentionRecipients: number; deliveredAmount: number }
const money = (value: string | number) => `₦${Number(value).toLocaleString("en-NG")}`

export default function VasBatchesPage() {
  const { can } = useAuthorization()
  const [batches, setBatches] = useState<BatchSummary[]>([])
  const [stats, setStats] = useState<BatchStats | null>(null)
  const [active, setActive] = useState<Batch | null>(null)
  const [plans, setPlans] = useState<Record<string, Plan[]>>({})
  const [selected, setSelected] = useState<Record<string, Plan>>({})
  const [name, setName] = useState("")
  const [pin, setPin] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")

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
      const batch = await apiClient.post<Batch>(endpoints.vasBatches.list, { name: name || file.name.replace(/\.(csv|xlsx)$/i, ""), rows: recipients })
      setName(""); await refresh(batch.id); await loadStats(); setMessage(`Imported ${recipients.length} recipients`)
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to import this file") }
    finally { setBusy(false) }
  }

  async function validate() {
    if (!active) return
    setBusy(true); setError("")
    try { const batch = await apiClient.post<Batch>(endpoints.vasBatches.validate(active.id)); setActive(batch); await loadStats(); setMessage(batch.status === "READY" ? "All recipient numbers are valid" : "Review and fix invalid rows, then validate again"); if (batch.status === "READY") await loadPlans(batch.id) }
    catch (e) { setError(e instanceof Error ? e.message : "Validation failed") }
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
      const selections = Object.entries(selected).map(([network, plan]) => ({ network, productId: plan.productId, amount: Number(plan.amount) }))
      const batch = await apiClient.post<Batch>(endpoints.vasBatches.plans(active.id), { selections }); setActive(batch); setMessage("Data plans saved")
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save plan selection") }
    finally { setBusy(false) }
  }

  async function approve() {
    if (!active) return
    setBusy(true); setError("")
    try { const batch = await apiClient.post<Batch>(endpoints.vasBatches.approve(active.id), { pin }); setPin(""); setActive(batch); await refresh(batch.id); await loadStats(); setMessage("Batch approved and queued for disbursement") }
    catch (e) { setError(e instanceof Error ? e.message : "Approval failed") }
    finally { setBusy(false) }
  }

  function exportBatch(batch: Batch) {
    const cells = [["Row", "Recipient", "Phone", "Network", "Product", "Amount", "Status", "Reference", "Result"]]
    for (const row of batch.rows) cells.push([String(row.rowNumber), row.recipientName ?? "", row.phone, row.network ?? "", row.productId ?? "", row.amount == null ? "" : String(row.amount), row.status, row.reference ?? "", row.error ?? ""])
    const csv = cells.map((row) => row.map((value) => `"${value.replace(/"/g, '""')}"`).join(",")).join("\r\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const link = document.createElement("a")
    link.href = url; link.download = `${batch.reference}-delivery-report.csv`; link.click(); URL.revokeObjectURL(url)
  }

  async function updateRecipient(row: Row, field: "recipientName" | "phone", value: string) {
    if (!active) return
    const rows = active.rows.map((item) => ({ id: item.id, name: item.id === row.id && field === "recipientName" ? value : item.recipientName ?? undefined, phone: item.id === row.id && field === "phone" ? value : item.phone }))
    setActive({ ...active, rows: active.rows.map((item) => item.id === row.id ? { ...item, [field]: value, status: "INVALID", network: null, error: null } : item), status: "DRAFT" })
    try { const result = await apiClient.patch<Batch>(`${endpoints.vasBatches.batch(active.id)}/recipients`, { rows }); setActive(result) }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to update recipient") }
  }

  const networks = [...new Set(active?.rows.map((r) => r.network).filter((v): v is string => Boolean(v)) ?? [])]

  return <main className="mx-auto max-w-7xl space-y-6 p-6">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-sm font-medium text-blue-700">VAS disbursement</p><h1 className="mt-1 text-2xl font-semibold text-slate-950">Bulk data</h1><p className="mt-2 text-sm text-slate-600">Upload recipient numbers, choose a data bundle for each network, then approve with the community wallet PIN.</p></div>
      {can("vas.create") && <label className={`inline-flex cursor-pointer items-center rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white ${busy ? "opacity-50" : ""}`}>{busy ? "Working…" : "Upload CSV or XLSX"}<input className="sr-only" type="file" accept=".csv,.xlsx" disabled={busy} onChange={(e) => { void importFile(e.target.files?.[0]); e.currentTarget.value = "" }} /></label>}</header>
    {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}{message && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Bulk data analytics">
      {[
        { label: "Recipients", value: stats?.totalRecipients.toLocaleString() ?? "—", note: `${stats?.batchCount.toLocaleString() ?? "—"} batches total`, accent: "text-slate-950" },
        { label: "Delivered", value: stats?.deliveredRecipients.toLocaleString() ?? "—", note: "Successful data purchases", accent: "text-emerald-700" },
        { label: "In progress", value: stats?.inProgressRecipients.toLocaleString() ?? "—", note: `${stats?.attentionRecipients.toLocaleString() ?? "—"} need attention`, accent: "text-blue-700" },
        { label: "Amount delivered", value: stats ? money(stats.deliveredAmount) : "—", note: "Confirmed successful purchases", accent: "text-slate-950" },
      ].map((card) => <article key={card.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-medium text-slate-500">{card.label}</p><p className={`mt-2 text-xl font-semibold tracking-tight ${card.accent}`}>{card.value}</p><p className="mt-1 text-[11px] text-slate-500">{card.note}</p></article>)}
    </section>
    {!active ? <section className="rounded-xl border border-slate-200 bg-white p-5"><div className="mb-4 flex items-center justify-between"><h2 className="font-semibold text-slate-900">Recent batches</h2><span className="text-xs text-slate-500">CSV and XLSX, up to 5,000 rows</span></div><div className="divide-y divide-slate-100">{batches.length ? batches.map((batch) => <button key={batch.id} onClick={() => { setError(""); void refresh(batch.id).then((full) => { if (full?.status === "READY" && full.rows.some((r) => r.status === "VALID") && can("vas.create")) void loadPlans(batch.id) }).catch((e: Error) => setError(e.message)) }} className="flex w-full flex-wrap items-center justify-between gap-3 py-4 text-left hover:bg-slate-50"><span><span className="block font-medium text-slate-900">{batch.name}</span><span className="text-xs text-slate-500">{batch.reference} · {batch.recipientCount} recipients</span></span><span className="flex items-center gap-4 text-sm"><span className="text-slate-600">{money(batch.totalAmount)}</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium">{batch.status}</span></span></button>) : <p className="py-10 text-center text-sm text-slate-500">No disbursement batches yet. Upload a recipient CSV or XLSX to begin.</p>}</div></section> : <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><button className="text-sm font-medium text-blue-700" onClick={() => { setActive(null); setError(""); setMessage("") }}>← All batches</button><h2 className="mt-2 text-xl font-semibold">{active.name}</h2><p className="text-xs text-slate-500">{active.reference} · {active.status}</p></div><div className="flex items-center gap-4"><div className="text-right"><p className="text-xs text-slate-500">Estimated total · {active.recipientCount} recipients</p><p className="text-xl font-semibold">{money(active.totalAmount)}</p></div>{can("vas.export") && <button onClick={() => exportBatch(active)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">Export report</button>}</div></div>
      <div className="max-h-[440px] overflow-auto rounded-lg border border-slate-200"><table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Row</th><th className="p-3">Recipient</th><th className="p-3">Phone</th><th className="p-3">Network</th><th className="p-3">Status</th></tr></thead><tbody className="divide-y divide-slate-100">{active.rows.map((row) => <tr key={row.id}><td className="p-3 text-slate-500">{row.rowNumber}</td><td className="p-2"><input className="w-40 rounded border border-slate-200 px-2 py-1" disabled={!["DRAFT", "READY"].includes(active.status)} value={row.recipientName ?? ""} placeholder="Name (optional)" onBlur={(e) => { if (e.target.value !== (row.recipientName ?? "")) void updateRecipient(row, "recipientName", e.target.value) }} /></td><td className="p-2"><input className="w-36 rounded border border-slate-200 px-2 py-1" disabled={!["DRAFT", "READY"].includes(active.status)} value={row.phone} onChange={(e) => setActive({ ...active, rows: active.rows.map((r) => r.id === row.id ? { ...r, phone: e.target.value } : r) })} onBlur={(e) => { if (e.target.value !== row.phone) void updateRecipient(row, "phone", e.target.value) }} /></td><td className="p-3">{row.network ?? "—"}</td><td className="p-3"><span className={row.status === "SUCCESS" ? "text-emerald-700" : row.status === "INVALID" || row.status === "FAILED" ? "text-red-700" : "text-slate-700"}>{row.error ?? row.status}</span></td></tr>)}</tbody></table></div>
      {active.status === "DRAFT" && can("vas.create") && <button disabled={busy} onClick={() => void validate()} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Validate all rows</button>}
      {active.status === "READY" && can("vas.create") && <div className="space-y-4 rounded-lg bg-slate-50 p-4"><div><h3 className="font-semibold">Select a data bundle</h3><p className="text-sm text-slate-600">Choose one bundle for each detected network. Estimated cost uses the provider plan prices.</p></div>{networks.map((network) => <label key={network} className="grid gap-2 text-sm font-medium sm:grid-cols-[120px_1fr]"><span className="self-center">{network}</span><select className="rounded-lg border border-slate-300 bg-white p-2.5" value={selected[network]?.productId ?? active.rows.find((r) => r.network === network)?.productId ?? ""} onChange={(e) => setSelected({ ...selected, [network]: plans[network]?.find((p) => p.productId === e.target.value)! })}><option value="">Select a plan</option>{(plans[network] ?? []).map((plan) => <option key={plan.productId} value={plan.productId}>{plan.dataBundle} · {money(plan.amount)} · {plan.validity}</option>)}</select></label>)}<button disabled={busy || Object.keys(selected).length !== networks.length} onClick={() => void choosePlans()} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save plan selection</button></div>}
      {active.status === "READY" && active.rows.every((r) => Boolean(r.productId)) && can("vas.approve") && <div className="flex flex-wrap items-end gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4"><label className="grid gap-1 text-sm font-medium">Community wallet PIN<input type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2" /></label><button disabled={busy || !pin} onClick={() => void approve()} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve and disburse · {money(active.totalAmount)}</button><p className="w-full text-xs text-slate-600">Approval debits spendable Operations and Dues funds. Escrow and other reserved funds are excluded.</p></div>}
      {active.status === "VALIDATING" && <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">Checking phone numbers and detecting their mobile networks. This batch refreshes automatically.</p>}
      {active.status === "PROCESSING" && <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">Disbursement is in progress. This batch refreshes automatically; failed purchases are returned to the community wallet.</p>}
    </section>}
  </main>
}
