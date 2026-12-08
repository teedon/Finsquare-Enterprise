export interface RecipientInput { name?: string; phone: string }

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = "", quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++ }
    else if (char === '"') quoted = !quoted
    else if (char === "," && !quoted) { row.push(cell.trim()); cell = "" }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i++
      row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = ""
    } else cell += char
  }
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row)
  return rows
}

function colIndex(reference: string): number {
  const letters = reference.match(/^[A-Z]+/i)?.[0]?.toUpperCase() ?? "A"
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
}

async function readXlsx(file: File): Promise<string[][]> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const view = new DataView(bytes.buffer)
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error("This Excel file could not be read")
  const count = view.getUint16(end + 10, true), centralOffset = view.getUint32(end + 16, true)
  const entries = new Map<string, Uint8Array>()
  const decoder = new TextDecoder()
  let cursor = centralOffset
  for (let i = 0; i < count; i++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break
    const method = view.getUint16(cursor + 10, true), compressedSize = view.getUint32(cursor + 20, true)
    const nameLength = view.getUint16(cursor + 28, true), extraLength = view.getUint16(cursor + 30, true), commentLength = view.getUint16(cursor + 32, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLength))
    const localNameLength = view.getUint16(localOffset + 26, true), localExtraLength = view.getUint16(localOffset + 28, true)
    const start = localOffset + 30 + localNameLength + localExtraLength
    const compressed = bytes.slice(start, start + compressedSize)
    if (["xl/sharedStrings.xml", "xl/worksheets/sheet1.xml"].includes(name)) {
      if (method === 0) entries.set(name, compressed)
      else if (method === 8) {
        const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw" as CompressionFormat))
        entries.set(name, new Uint8Array(await new Response(stream).arrayBuffer()))
      }
    }
    cursor += 46 + nameLength + extraLength + commentLength
  }
  const sharedXml = entries.get("xl/sharedStrings.xml")
  const shared = sharedXml ? [...new DOMParser().parseFromString(decoder.decode(sharedXml), "text/xml").querySelectorAll("si")].map((node) => [...node.querySelectorAll("t")].map((t) => t.textContent ?? "").join("")) : []
  const sheet = entries.get("xl/worksheets/sheet1.xml")
  if (!sheet) throw new Error("The workbook has no first worksheet")
  return [...new DOMParser().parseFromString(decoder.decode(sheet), "text/xml").querySelectorAll("sheetData row")].map((r) => {
    const values: string[] = []
    for (const cell of r.querySelectorAll("c")) {
      const index = colIndex(cell.getAttribute("r") ?? "A1"), value = cell.querySelector("v")?.textContent ?? ""
      values[index] = cell.getAttribute("t") === "s" ? (shared[Number(value)] ?? "") : cell.querySelector("is t")?.textContent ?? value
    }
    return values
  }).filter((r) => r.some(Boolean))
}

export async function parseRecipientFile(file: File): Promise<RecipientInput[]> {
  const rows = file.name.toLowerCase().endsWith(".csv") ? parseCsv(await file.text()) : await readXlsx(file)
  if (!rows.length) throw new Error("The file has no recipient rows")
  const headers = rows[0].map((v) => v.toLowerCase().trim())
  const phoneColumn = headers.findIndex((v) => ["phone", "phone number", "mobile", "mobile number", "telephone"].includes(v))
  const nameColumn = headers.findIndex((v) => ["name", "full name", "recipient name", "student name"].includes(v))
  const hasHeader = phoneColumn >= 0
  const phoneIndex = hasHeader ? phoneColumn : 0, nameIndex = hasHeader ? nameColumn : 1
  const recipients = rows.slice(hasHeader ? 1 : 0).filter((row) => row.some(Boolean)).map((row) => ({ name: nameIndex >= 0 ? row[nameIndex]?.trim() : undefined, phone: row[phoneIndex]?.trim() ?? "" }))
  if (!recipients.length) throw new Error("No phone numbers were found. Include a Phone or Phone Number column.")
  return recipients
}
