# Compliance

Code: `src/features/compliance/`. Entry point: Settings → **Compliance** (view `compliance`, path `/compliance`). `/corporate-account` remains a working alias of the same page, because links, the environment banner and older bookmarks pointed there.

Compliance is the **only** route to a corporate account. A community has a working wallet from sign-up; a corporate account — and with it live money movement — is opened when a compliance application is verified. The two used to be separate Settings tabs (*Corporate account* and *Compliance*); they are now one flow, because they were always two halves of the same question.

## What the wizard collects

| Step | Contents |
| --- | --- |
| Business information | Business name, business type (and the type name when "Other"), registration number, tax ID, address, postal address, phone, email, commencement date, date incorporated, nature of business, industrial sector, website, channel type, contact first name, contact last name |
| Business documents | CAC certificate, SCUML certificate, proof of address, regulatory licence, utility bill — **all required** |
| Participants | Any number of directors and signatories, each with personal details and documents |
| Settlement account | Bank, 10-digit account number, account name, account holder |
| Review and submit | Every value entered, with a jump back to each section |

### Participants
A participant is **one person** with one or more roles: *Director*, *Signatory*, or both. The roles are toggles, never two records for the same human. Adding is role-first — *Add director*, *Add signatory*, *Add director & signatory* — and at least one participant must be tagged **Signatory** before the application can be submitted.

Per participant the wizard collects first, last and other names, email, phone, date of birth, gender, BVN, NIN, address, city, nationality, place of birth, next of kin and next-of-kin phone, PEP (yes/no) and customer type. **Required documents are passport, ID card front and ID card back**; signature, utility bill and proof of address are optional.

## Progress is derived, never invented
`domain/progress.ts` computes everything the progress card shows from the application and the settlement account:

- each section's `done` / `total` and the names of what is missing;
- the overall percentage (completed required items ÷ required items);
- `canSubmit` — every section complete;
- `blockers` — the flattened list the submit failure message quotes.

The old page hardcoded `40 + approved * 12`; there is no seeded or estimated number anywhere now. The section totals also refuse to read as complete when they are empty: a community with no participants shows `0/1`, not `0/0`.

## Submitting
- *Save draft* and moving between steps persist the application (workspace store + repository).
- *Submit for review* runs the zod schemas first (formats), then completeness, jumps to the first section that is not ready and names the reason.
- On success the application becomes `submitted` with `submittedAt`, and `corporateAccountStatus` moves to **Under review**, which flips `environmentFor()` to `pending_review`.
- **There is no way to become Connected from the frontend.** The former *Approve account* button is gone: verification is the backend's decision. Once the backend reports **Connected** the wizard renders as a read-only summary.

## Additional information
`additional.requests` models what a reviewer asks for after submission — each item has a note and an optional response upload; attaching the response stamps `resolvedAt` and clears it from the blockers. `additional.extraDocuments` is the administrator's own optional attachments. Reviewer requests have no backend endpoint yet, so nothing produces them for real users today; the panel only appears when there are requests.

## Persistence and the backend boundary
`services/compliance.repository.ts` defines `getApplication` / `saveApplication`; `services/compliance.service.ts` selects the implementation using `VITE_ENABLE_MOCKS`. The API implementation calls `GET`/`PATCH /compliance/application`, which the MFI backend does not serve yet — a failed load or save is swallowed and the locally persisted draft stands, exactly like every other repository in the app. Uploads go through the signed Cloudinary flow (`hooks/useCloudinaryUpload`).

The workspace store remains the source of truth for rendering, so the wizard never blocks on the network.

## Rules worth keeping
- One application per community; it is replaced whole on save, never merged field by field.
- Required/optional rules live in `constants/compliance-options.ts` (documents) and `schemas/compliance.schema.ts` (fields), not in components.
- `Business type name` is required only when the business type is **Other**.
- Do not add a second approval control, and do not derive "verified" from anything but `corporateAccountStatus`.
