# Onboarding, demo mode and the wallet

Code: `src/features/onboarding/`. State: **per community** — `onboardingCompleted`, `corporateDetails`, `corporateAccountStatus`, `complianceApplication`, `organization` and the branding live in that community's slice in `WorkspaceProvider`; only `admin` (the person) is global. The workspace payload persists to `localStorage` under `finsquare-workspace`, with `finsquare-theme` beside it. See `communities.md`.

## Flow (`components/OnboardingFlow.tsx`)
This flow **is** the sign up. `app.tsx` renders the login gate first, and the login page's *Create an account* switch starts onboarding here; onboarding offers the link back to the login page. Finishing it also signs the new administrator in (`onboarding/completed` sets the session), so setup and registration are one action. See `authentication.md`.

Rendered by `app.tsx` instead of the shell while the active community's `onboardingCompleted` is false. A centered, single-column layout — brand header, horizontal numbered stepper and a progress bar — deliberately **not** the app sidebar, so it reads as a first-run experience rather than another workspace page. Below 860px the stepper collapses to a "Step X of 4 · <name>" line. Per-step validation lives in `domain/validation.ts` (zod; `validate()` returns field errors):

1. **Create account** — opens with a welcome hero, then name, work email, phone, password (≥ 8 chars; password is not stored in the mock).
2. **Set up organization** — name, type (Cooperative, Association, Union, MFI, Staff association, Farmers' group, Other), optional logo (≤ 512 KB), primary color (`AccentPicker`, presets + wheel + hex), optional secondary color, live brand preview. Branding applies to the real app immediately.
3. **Organization details** — required: registered name, email, phone, country, state, city, address. Optional (marked): registration number, website, year established, member count, area of operation, description.
4. **Finish** — summary and **Complete setup**.

## There is no corporate-account step
Onboarding used to collect a bank account, an authorized representative and four verification documents. It no longer does, for two reasons:

- **The wallet exists from sign-up.** A new community is usable immediately on its own wallet — see `wallet.md`. Collecting settlement details was never what created it.
- **The corporate account is the outcome of compliance.** It is applied for in Settings → **Compliance**, which collects far more than onboarding ever did and needs documents an administrator rarely has to hand while creating an account. See `compliance.md`.

The finish screen therefore says the wallet is ready and that compliance is what opens the corporate account; the environment banner in the workspace brings the administrator back to it.

## Demo mode
`environmentFor(corporateAccountStatus)` (`app/providers/workspace-store.ts`) derives the environment **from the active community**: Not connected → `demo`, Under review → `pending_review`, Connected → `live`. In demo, `moneyMovementMode` is `simulated`, so no real money moves. The `EnvironmentBanner` (top of the main area, not dismissible) explains what is possible and links to **Compliance** via **Open compliance**.

A community you create starts **Not connected**, so it is not live until its compliance application is verified. That is a product state, not an error: it is the same banner every other not-yet-live community shows.

## Starting another community
Starting a second community is **not** this flow. Onboarding runs once per community and collects the administrator account as well; a new community reuses the signed-in administrator and asks only for the community's own details. It lives in the switcher (`/communities/new`) — see `communities.md`.

## Returning to the corporate setup
- From the banner, or
- Settings → **Compliance** tab (view `compliance`), implemented by `ComplianceWizard`.

Nothing in the frontend can mark a community **Connected**: submitting a compliance application moves it to Under review, and only the backend may verify it. See `compliance.md`.

## Testing the flow again
Organization details → *Restart onboarding* (admin with `settings.manage`), or clear the `finsquare-*` localStorage keys.

## Production notes
Account creation, password handling, document upload and verification must be implemented by the backend (`corporate-account` and compliance repositories already have API implementations). Never trust the client-side environment value.
