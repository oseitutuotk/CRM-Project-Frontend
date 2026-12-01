# MicroPhoenix CRM frontend

React 19, Vite, Tailwind 4 and plain JavaScript. The backend is in `../CRM-Project`; its `Endpoints/*.cs` files define the API.

## Commands
- `npm run dev` (port 3000), `npm run lint` (oxlint), `npm run build`. There is no test runner.
- Lint has existing warnings (mostly unused imports). Don't add new ones.

## Conventions
- There is no router: `App.jsx` switches screens with `activeTab`, and holds the shared lists (`fetchData` refreshes them) and toasts (`showToast`).
- `CustomerDetailPage` has `key={selectedCustomerId}`, so it remounts for each customer and never shows another customer's data.
- All API calls go through `request()` in `src/api.js`, which returns `{ ok, status, data, error }` and doesn't throw on HTTP or network errors. Failures also have `message` (the backend's own text, or null). When `status` is 0, `reason` says why. `error` can contain a raw response body, so show `message` if the response might come from a proxy.
- For `FormData`, don't set `Content-Type`: the browser adds the boundary. Only calls that pass `timeoutMs` have a timeout.
- Admin check: `currentUser.role === 1 || currentUser.role === 'Admin'`. Scheme tiers are numbers: 0 = Tier 2, 1 = Tier 3.
- Get a customer's enrollments from `customersApi.getEnrollments`. `GET /api/enrollments` has no customer ID.
- `EnrollmentsTab.jsx` and `UsersTab.jsx` aren't used.
- `.env` is tracked by git and `VITE_*` values can reach the browser, so never put secrets in it.

## Dev proxy
Vite proxies `/api` to `VITE_BACKEND_URL`, or to a hard-coded dev tunnel if that isn't set. The proxy has no timeout, but a tunnel may have its own. `microphoenix_api_url` in localStorage bypasses the proxy.

## Redemptions
`components/RedemptionModal.jsx` is the only redemption form in use. **New Redemption** (Customers screen) and **Redeem** (customer page) both open it. Its rules and state are in `src/redemptionForm.js`, as plain functions and a reducer.

- **Reading:** `redemptionsApi.extract` calls `POST /api/redemptions/extract`, which saves nothing. The timeout is 150 s. Never call the OCR service directly.
- **Saving:** only the enrollment ID and amount are saved. Everything else from the form is read-only and labelled "not saved".
- **Privacy:** forms contain personal data. Keep the file and results in component state only, and never log, toast or store them. This includes `parseError` and JSON parse errors, which can quote the form.
- **Sources:** each value is marked `admin` or `form`. A new file clears only untouched `form` values. Choosing an enrollment also marks its customer as `admin`.
- **Customer mismatch:** if a customer was already selected, a form that matches someone else (`conflict`) or no one (`unlinked`) applies nothing and blocks saving until the admin decides.
- **Match warnings** describe the customer the backend matched. Once a different customer is selected, show them separately.
- **Field names:** map the backend's snake_case keys explicitly in `FIELDS` (`customer_petra_id` → `customerPetraID`). Any key may be missing, and unknown keys are shown read-only.
- **Never retry a save automatically:** saving isn't idempotent. If the result is unclear (no response, 408, 499, 5xx, or a 200 without an `id`), the admin must check the redemption history before saving again.
- **Testing:** use dummy data and a mock backend. Saving a redemption on a real or shared backend changes balances.
