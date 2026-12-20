# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A standalone React + Vite + TypeScript + Tailwind panel used by a Hermeskopio
admin to review accumulated reports on a business and block/unblock it. It
authenticates against the **same Supabase project** as the main Hermeskopio
Flutter app — an admin is just a normal account (`personas` row / Supabase
Auth) that additionally has a row in the `admins` table.

This directory is nested inside the main app's repo (`hermeskopio_claude/`)
purely so the panel's code is co-located with the schema it depends on, but
it is **its own independent git repository** and is listed in the parent
repo's `.gitignore` — it is never committed there. Always run git commands
from inside `.panel_admon/`, not the parent repo.

Two remotes point at two independent GitHub repos/Supabase projects/GitHub
Pages sites — `origin` (`panel-admon-hermeskopio-staging`, the source of
truth for all development) and `prod` (`panel-admon-hermeskopio-prod`,
promoted to via `git push prod main` once a change is verified on
staging — no separate commit history, same code). See the README's
"Ambientes: staging vs. prod" for the full picture.

## Commands

```bash
npm install
cp .env.example .env.local        # fill in VITE_SUPABASE_ANON_KEY

npm run dev                       # dev server with hot reload
npm run build                     # tsc -b (typecheck) + production build to dist/
npm run preview                   # serve the built dist/ locally

npm test                          # vitest run — full suite, once
npm run test:watch                # vitest — watch mode
npx vitest run src/routes/__tests__/BusinessDetailPage.test.tsx   # single file
```

`.env.local` is gitignored. `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` are
read via `import.meta.env` in `src/supabaseClient.ts`, which throws
immediately at import time if either is missing — nothing in the app can
render without them. `VITE_SUPABASE_ANON_KEY` is the only secret that ends
up in the built bundle; it's public by design (protected server-side by
RLS). The Resend API key for the notification email lives only in the main
repo's `supabase/functions/send-bloqueo-email/` Edge Function environment —
never in this project.

Deployment is automatic: `.github/workflows/deploy.yml` builds and publishes
to GitHub Pages on every push to `main`, injecting the two `VITE_SUPABASE_*`
vars from repository secrets and `VITE_BASE_PATH` from a repository
variable. `vite.config.ts`'s `base` reads `process.env.VITE_BASE_PATH`
(falling back to the staging path) rather than a hardcoded string — it
must exactly match the GitHub repo name being deployed to or the assets
404, and since the same commit is pushed to both the staging and prod
repos verbatim (see "Ambientes" above), the repo-specific value has to
come from each repo's own Actions variable, not from a committed file.

## Architecture

### Routing and auth gate (`src/App.tsx`, `src/routes/AdminGuard.tsx`)

`App.tsx` uses `HashRouter`, not `BrowserRouter` — GitHub Pages is a static
file server with no rewrites, and only one real file (`index.html`) exists
at the site root, so under `BrowserRouter` a hard reload on *any* non-root
path (`/login`, `/reportes`, `/negocio/:id`, ...) 404s before React ever
loads. `HashRouter` keeps the route after a `#` (e.g.
`.../#/reportes/negocios`), which browsers never send to the server, so a
reload always requests the same always-present `index.html` regardless of
which route is active. The tradeoff is purely cosmetic (a visible `#` in
the URL) — there is no `public/404.html` fallback script anywhere in this
repo; `HashRouter` was chosen specifically to avoid needing one.

Routes: `/login` (public); `/reportes` (wrapped by `AdminGuard`, then by
`ReportsLayout` as a nested layout route) with 6 child routes —
`/reportes/negocios`, `/reportes/necesidades`, `/reportes/problemas`,
`/reportes/contenido`, `/reportes/avisos`, `/reportes/cuentas` — plus
an index redirect from bare `/reportes` to `/reportes/negocios`;
`/negocio/:id` (wrapped by `AdminGuard` only, not `ReportsLayout` — it's a
drill-down detail view, not one of the tabs); and a catch-all that
redirects to `/reportes`. `AdminGuard` is the single authorization
chokepoint — it checks for a Supabase session, then calls the `is_admin()`
RPC (the exact same predicate the database's RLS policies evaluate), and
redirects to `/login` if either check fails. There is no client-side admin
allowlist or role field anywhere in this codebase; `is_admin()` is the only
source of truth, and it's re-checked on every guarded navigation, not
cached.

`LoginPage` only offers "Entrar con Google" (`signInWithOAuth`, PKCE flow
set in `supabaseClient.ts` because HashRouter owns the URL hash; Google
returns to the panel root with `?code=`). Password sign-in was removed: the
Supabase projects require a Turnstile token for it (N12) and the panel never
sent one. On mount it checks for a session and does its own redundant
`is_admin()` check (to show an inline "not authorized" message and sign back
out instead of bouncing through `/login` a second time) — this is intentionally duplicated
logic, not a shared hook, since the two components need different failure
UX (inline error vs. silent redirect). On success it navigates straight to
`/reportes/negocios`, not bare `/reportes`.

### Tabs (`src/routes/ReportsLayout.tsx`)

`ReportsLayout` is the layout route for the 3 top-level tabs — real routes
(not in-memory tab state), so each is refreshable/deep-linkable like every
other screen in this panel. It owns the tab nav (`NavLink`, active-state
styling) and the "Cerrar sesión" button (moved here from the old
`ReportsListPage` since it now applies to all 3 tabs, not just one), and
renders the active child via `<Outlet />`. After `signOut()` it navigates to
`/login` with the router (`useNavigate`), never `window.location`: the panel
lives under `/panel-admon-hermeskopio-{staging,prod}/` and uses `HashRouter`,
so a plain `"/login"` went to the root of GitHub Pages and showed a 404.

### Report moderation flow (`src/routes/NegociosReportadosPage.tsx`, `src/routes/BusinessDetailPage.tsx`)

`NegociosReportadosPage` (the `/reportes/negocios` tab) renders two
independent listings **side by side** (`grid md:grid-cols-2`, stacking to a
single column below the `md` breakpoint) rather than one below the other —
with a business count in the thousands, stacking them would force scrolling
past the entire first list before ever seeing "Bloqueados". Each has its
own debounced (300 ms, `src/lib/useDebouncedValue.ts`) search-by-owner-email
input and paginates independently at `PAGE_SIZE = 10`
(`src/components/PaginationControls.tsx`, shared across every paginated
list in the panel, not just these two — takes `pageSize` as a prop since
Negocios/Necesidades/Problemas each paginate at a different size — "←
Anterior" / "Página X de Y" / "Siguiente →", `Anterior` disabled on page 1,
`Siguiente` disabled on the last page, both hidden entirely when the list
is empty): "Con reportes pendientes" (businesses with at least one
`pendiente` report) and "Bloqueados" (`businesses.bloqueado = true`,
regardless of whether they ever had a report — an admin can block from
`BusinessDetailPage` with just a motivo, no report required). Both come
from `security definer` RPCs —
`admin_list_negocios_reportados_pendientes(p_email_search, p_limit,
p_offset)` and `admin_list_negocios_bloqueados(p_email_search, p_limit,
p_offset)` (`supabase/migrations/20260817221541_...`, pagination added in
`20260817223310_admin_list_negocios_pagination.sql`) — rather than a
client-side embedded select like the old single-list version used. Reason:
searching by the owner's email requires reading `personas.email` joined
through `persona_negocio` (`rol = 'owner'` specifically, never a delegate),
and neither table has an admin-read RLS policy — only `businesses` and
`reports` do (`20260813044922`, `20260813044929`). Rather than opening
broad RLS read access to those two tables, the join and the `is_admin()`
check both happen server-side inside the RPCs, so the client only ever
receives the handful of columns the UI needs. Each RPC computes
`total_count` via `count(*) over()` on a CTE — evaluated before
`limit`/`offset` apply, so it reflects the full matched set, not the
current page — and the client reads `total_count` off `data[0]` (absent
entirely when the page is empty, handled as `0`) to compute total pages.
Typing in a search box resets that section's page to 1 **synchronously in
the `onChange` handler**, not in an effect keyed off the debounced value —
doing it there would leave a one-render window where the old page number
and the new debounced search value coexist, firing an extra fetch for a
stale offset against the new filter. The two lists are structurally
disjoint in practice: `block_negocio` auto-transitions a business's
`pendiente` reports to `accionado`, so a newly-blocked business drops out
of the first list as it enters the second.

`BusinessDetailPage` is where blocking actually happens, via two
`security definer` RPCs owned by the main repo's migrations:
`block_negocio(p_negocio_id, p_motivo)` and `unblock_negocio(p_negocio_id)`.
Both use custom Postgres error codes matched by `error.code` (not message
text) — `BL001` (already blocked) and `BL002` (already unblocked) get their
own friendly inline messages; any other error falls back to
`error.message`. Note the asymmetry: `handleBlock` returns early without
reloading on a non-`BL001` error, but `handleUnblock` always reloads
regardless of error outcome — this is deliberate, not a bug, since a block
attempt that truly failed shouldn't touch state, while an unblock is safe
to re-sync either way.

Blocking a business also writes a row to `bloqueo_historial` and returns its
id; the page uses that id to immediately call the `send-bloqueo-email` Edge
Function (defined in the main repo, not here) to notify the business owner.
Email delivery state (`idle`/`sending`/`sent`/`failed`) is derived, not
stored — `load()` re-derives it from whether the most recent `accion:
'bloqueo'` row in `bloqueo_historial` has `email_enviado = true`, so a
failed send surfaces a "Reintentar" button on next load, not just
immediately after the block action.

Dismissing a report (`handleDismissReport`) is the *only* other way a
report's `status` changes short of `block_negocio` auto-transitioning
`pendiente` reports on that business to `accionado` — there is no bulk
dismiss and no way to change status back.

### Necesidades/Problemas Reportados tabs (`src/routes/NecesidadesReportadasPage.tsx`, `src/routes/ProblemasReportadosPage.tsx`)

Both read straight off `necesidades_reportadas`/`problemas_reportados` via
plain PostgREST selects (`supabase.from(...).select("*", { count: "exact"
}).order("fecha_creacion", { ascending: false }).range(...)`) rather than
an RPC — unlike the negocios reportados/bloqueados listings, there's no
cross-table join needed here, so a single admin-read RLS policy per table
(`necesidades_reportadas_select_admin` /
`problemas_reportados_select_admin`,
`supabase/migrations/20260818030004_...`) was enough; both tables were
insert-only before this. Every list on both pages paginates at
`PAGE_SIZE = 20` (vs. 10 for the negocios lists) via the same shared
`PaginationControls`, always ordered most-recent-first.
`NecesidadesReportadasPage` additionally filters its single list by a
`fecha_creacion` date range via the shared `DateRangeFilter`
(`src/components/DateRangeFilter.tsx` — two `<input type="date">`, "Desde"
implicitly labels the first, "Hasta" the second) — `src/lib/dateRange.ts`'s
`dateRangeToIso()` converts the plain `"yyyy-mm-dd"` input values to the ISO
bounds used in `.gte()`/`.lte()`, interpreting the picked day as UTC (a
deliberate simplification — the panel doesn't handle timezones anywhere
else either) and treating "Hasta" as inclusive of the whole day
(`T23:59:59.999Z`). Changing either date resets the page to 1 in the same
`onChange` handler that updates the filter state, same reasoning as the
search-box page-reset in `NegociosReportadosPage`.
`ProblemasReportadosPage` (see below) deliberately has **no** date filter
on either of its two lists — sort-only, by request.

`NecesidadesReportadasPage` additionally has a "Descargar CSV" button that
opens a small modal with its own `DateRangeFilter` — **prefilled from the
list's currently-active date filter** when opened (not always blank), and
"Descargar" stays disabled until **both** "Desde" and "Hasta" are chosen
(no unbounded "export everything" export). On click it re-queries
`necesidades_reportadas` selecting only `descripcion_necesidad` (no
pagination — every matching row), builds the CSV via `src/lib/csv.ts`'s
`toCsv("Descripcion", rows)` (RFC 4180 escaping: quotes a field containing
a comma/quote/newline, doubling embedded quotes), and triggers a browser
download via `downloadCsv()` (`Blob` + a UTF-8 BOM prefix so Excel doesn't
mangle accents/ñ + a temporary `<a download>` click). A query error surfaces
inline inside the modal instead of closing it. `ProblemasReportadosPage`
deliberately has **no** download button — out of scope per the original
request, unlike Necesidades.

`ProblemasReportadosPage` also moderates: `problemas_reportados` gained
`estado` (`'pendiente' | 'descartado' | 'solucionado'`, default `'pendiente'`)
and `justificacion` columns
(`supabase/migrations/20260818031409_problemas_reportados_estado_justificacion.sql`),
with a `problemas_reportados_estado_justificacion_consistency` `CHECK`
mirroring `businesses_bloqueo_consistency`'s shape: `estado='pendiente'`
always pairs with `justificacion IS NULL`, `'descartado'`/`'solucionado'`
always pair with a non-null one. The page renders two side-by-side,
independently paginated lists (no date filter on either — just
`order("fecha_creacion", { ascending: false })`) — "Pendientes"
(`.eq("estado", "pendiente")`) and "Descartados / Solucionados"
(`.in("estado", ["descartado", "solucionado"])`), the latter tagged with a
color badge per row (`ESTADO_BADGE_CLASS` — grey for descartado, green for
solucionado) and showing the stored `justificacion` text. State changes are
a direct `UPDATE` under the `problemas_reportados_update_admin` RLS policy
(same admin-only shape as `reports_update_admin`, no RPC — no side effects
like an email or a cross-table transition to justify one) and are fully
**reversible in any direction** (pendiente ↔ descartado ↔ solucionado), a
deliberate choice against keeping any audit trail of who/when changed a
problem's state — only the current `estado`/`justificacion` matter. All 3
transitions share one confirmation modal (`actionTarget` state: `{id,
estado}`): targeting `'pendiente'` shows a plain confirm message and needs
no justificación (and clears it, per the `CHECK` above); targeting
`'descartado'`/`'solucionado'` shows a required `<textarea>` — "Confirmar"
stays disabled until it's non-empty — pre-filled with the row's existing
justificación when switching directly between the two resolved states (a
convenience, not a requirement) but blank when coming from pendiente. On
success the modal closes and **both** lists reload (the acted-on row always
moves from one to the other).

### Moderation of content, warnings and accounts (A.11 — `ContenidoReportadoPage`, `AvisosPage`, `CuentasPage`, `BusinessDetailPage`)

Three more tabs, added with migration `20261208120000_moderacion_y_retiro.sql`
of the main repo (rules R63–R66):

- **Contenido Reportado** (`/reportes/contenido`) — reported vacantes,
  comments and posts, one card per reported thing, from
  `admin_list_contenido_reportado(p_tipo, p_solo_pendientes, p_limit,
  p_offset)` (`security definer`: the admin can't always read the content
  through its table, e.g. a comment of a business with comments off). Filter
  by type and "solo pendientes". Per card: **Ocultar** (required motivo) →
  `ocultar_contenido` → `send-moderacion-email` `{tipo: 'contenido', id:
  <moderacion_historial id>}`; **Restaurar** → `restaurar_contenido`;
  **Descartar reportes** → direct `update` of the pending reports of that
  content; "Ver reportes" lists them. Hiding/restoring updates the card
  locally instead of reloading the list, so the card (and its "Reintentar
  correo") doesn't vanish from the "solo pendientes" filter at once.
- **Avisos** (`/reportes/avisos`) — open warnings before a block, soonest to
  expire first (plain select with `businesses(nombre)` embedded); a vencido
  one is what allows a block without a serious cause. Each links to the
  business.
- **Cuentas** (`/reportes/cuentas`, `?q=` prefills the search — the content
  page links a comment's author there) — `admin_buscar_cuentas(p_texto,
  p_solo_suspendidas, …)` by sign-in email or username; **Suspender**
  (motivo) → `suspender_cuenta` → `send-moderacion-email` `{tipo:
  'suspension'}`; **Levantar suspensión** → `levantar_suspension`.

`BusinessDetailPage` now has an **"Aviso antes del bloqueo"** section
(`avisar_negocio` → `send-moderacion-email` `{tipo: 'aviso'}`, then "Lo
corrigió"/"Descartar aviso" → `cerrar_aviso`), and blocking passes
`p_causal_grave` (a `<select>` labeled "Causal grave"): `block_negocio`
rejects with `BL005` a block with no serious cause unless the business has
an open warning whose term (5 business days) already ran, so the button is
enabled only in those two cases. Its report list shows only `tipo =
'negocio'` reports; content reports live in the new tab. Error codes:
`AV001` (already an open warning), `BL005`, `MO001`/`MO002` (already
hidden / not hidden), `SU002`/`SU003`/`SU005` (already suspended / an admin
/ not suspended) — shown with the server's message except the first two.

### Data shapes (`src/lib/types.ts`)

Every row shape read from Supabase (`Business`, `Report`, `BloqueoHistorialRow`,
`NegocioReportadoPendiente`, `NegocioBloqueado`, `NecesidadReportada`,
`ProblemaReportado`) and the `ReportReason`/`ReportStatus`/`BloqueoAccion`/
`ProblemaEstado` unions are declared once here and imported everywhere —
there is no separate model/DTO layer like the Flutter app's `data/models/`,
since this panel only ever reads rows close to their raw table/RPC-return
shape. `NegocioReportadoPendiente` and `NegocioBloqueado` mirror the two
admin-listing RPCs' `returns table(...)` column-for-column, not any actual
table; `NecesidadReportada`/`ProblemaReportado` do mirror actual tables
1:1, since those are read via plain selects rather than an RPC.
`PROBLEMA_ESTADO_LABELS` follows the same `Record<Enum, string>` display-label
pattern as `REPORT_REASON_LABELS`.

### Tests (`src/**/__tests__/`)

Vitest + Testing Library, jsdom environment (`vitest.config.ts`,
`globals: true` — enabled solely so Testing Library's internal
auto-cleanup, which checks for a global `afterEach`, registers correctly).
Every test file still imports `describe`/`it`/`expect`/`vi` explicitly from
`"vitest"` rather than relying on the globals.

`src/test/chainable.ts` is the shared mock for Supabase's query builder: a
single object that is both chainable (`.select().eq().order().range().gte().lte()...`
all return the same object) and directly awaitable (implements `.then`),
since the real supabase-js builder supports both usages and call sites in
this codebase use either depending on whether `.single()` is needed. Pass it
a plain result, or a function returning one when a test needs to simulate a
row changing between an initial load and a reload (see
`BusinessDetailPage.test.tsx`'s `setupMocks`, which mutates a shared
`state` object from inside RPC mocks to simulate `block_negocio`/
`unblock_negocio` actually changing `businesses.bloqueado` server-side).
`NecesidadesReportadasPage.test.tsx` defines its own local `makeQueryMock`
instead of reusing `chainable`: the page issues two structurally different
queries against the same table (the paginated list select vs. the
unpaginated `descripcion_necesidad`-only download select), so tests
reassign `supabase.from.mockReturnValue(...)` to a fresh builder between the
initial render and the download click rather than trying to make one shared
builder branch on which columns were selected.
`ProblemasReportadosPage.test.tsx` goes further with two purpose-built
factories, since a single render issues *two concurrent* queries against
the same table that must resolve independently (Pendientes vs.
Descartados/Solucionados) plus a third (`update`) triggered later:
`makeStaticFromMock` builds a fresh per-call `select()` builder that infers
which list it's serving from whether `.eq("estado", ...)` or
`.in("estado", ...)` was called on it, letting fixed, pre-canned results be
asserted against independently, while `.update()` resolves from a
separately configurable result; `makeStatefulFromMock` instead drives both
queries off one shared
mutable `items` array that `.update()` actually mutates, for the round-trip
tests verifying a row really moves from one list to the other after a
confirmed action (same "mutate shared state from inside the mock" precedent
as `BusinessDetailPage.test.tsx`'s `setupMocks`).

Shared pieces used by more than one page get their own dedicated test file
instead of relying solely on the page tests that exercise them —
`src/components/__tests__/PaginationControls.test.tsx`,
`src/components/__tests__/DateRangeFilter.test.tsx`, and
`src/lib/__tests__/useDebouncedValue.test.ts`. The last one is the one
worth calling out: it uses `renderHook`/`act` from `@testing-library/react`
with `vi.useFakeTimers()` (not real waits, unlike the ~2s real-timer
debounce assertion still living in `NegociosReportadosPage.test.tsx`) to
cover the debounce edge cases a page-level test can't reasonably reach —
several rapid value changes before the delay elapses collapsing into a
single update with only the *last* value, and `clearTimeout` actually
firing on unmount. `src/lib/__tests__/types.test.ts` applies the same
"every enum member has a non-empty label, no orphan keys" pair of
assertions to `REPORT_REASON_LABELS`, `PROBLEMA_ESTADO_LABELS`,
`CAUSAL_GRAVE_LABELS` and `TIPO_CONTENIDO_LABELS` — add a block here if a
future `Record<Enum, string>` label map joins `types.ts`.

Test files (`*.test.ts(x)`, `__tests__/`, `src/test/`) are excluded from
`tsconfig.json`'s build (`tsc -b` via `npm run build`) so their looser
patterns aren't held to the same `noUnusedLocals`/`noUnusedParameters`
strictness as production code — Vitest itself doesn't typecheck, so this
exclusion has no effect on `npm test`.

## Relationship to the main repo

This panel has no local copy of the database schema — it only ever talks to
the same remote Supabase project the Flutter app uses, via
`@supabase/supabase-js` and the anon key. Schema changes (new tables, RLS
policies, RPCs like `is_admin()`/`block_negocio`/`unblock_negocio`) are
migrations tracked in the main repo's `supabase/migrations/`, not here.
When a change here depends on new server-side behavior, the corresponding
migration lives in `../supabase/migrations/`, and the `send-bloqueo-email`
Edge Function lives in `../supabase/functions/send-bloqueo-email/`.
