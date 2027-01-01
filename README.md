# HAQOOQ-AI — Two-Surface Pakistani Legal Rights & Chamber OS

Production implementation sharing one canonical Case schema (`caseId`, `jurisdiction`, `practiceArea`, `consentToken`, `auditLog`) across:
1. **Citizen Surface (`/`)** — Single-column intake, acute emergency safety banner, actionable checklist, A4 PDF/print legal draft with verification disclaimer, Google Maps authority deep link, OpenStreetMap locator, and jurisdiction/practice-area/availability-matched Advocates with explicit anti-solicitation disclosure and opt-in consent control.
2. **Advocate Chamber OS (`/chamber`)** — RBAC-protected B2B workspace displaying strictly `consentGiven === true` cases, timestamped consent audit logs, Hearing Radar with order history, AI candidate-section manual verification with mandatory lawyer override, and Chamber Advocate availability management.

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `GEMINI_API_KEY` | Yes (or `GROQ_API_KEY`) | Google Gemini API key (`gemini-3.8-flash` -> `gemini-3.6-flash` -> `gemini-3.5-flash-lite`) |
| `GROQ_API_KEY` | Recommended | Backup Groq API key (`qwen/qwen3.8-27b`) |
| `CHAMBER_ACCESS_KEY` | Yes (for `/chamber` login) | Shared chamber access key (or configure `CHAMBER_USERS_JSON`) |
| `CHAMBER_USERS_JSON` | Optional | JSON array of `{ id, email, name, role, barLicenseNo, passwordHash }` (`pbkdf2_sha256$salt$hash`) |
| `CHAMBER_SESSION_SECRET` | Yes in production | 32+ char secret for HMAC-SHA256 `HttpOnly` chamber session cookies |
| `STORAGE_DRIVER` | Optional (`file` or `supabase`) | Defaults to `supabase` if `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are set, else persistent file store |
| `SUPABASE_URL` | Optional | Supabase project URL for Postgres persistence |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional | Supabase service role key (server-side only; never exposed to browser) |
| `CASE_STORE_PATH` | Optional | Custom path for file storage adapter (defaults to `./data/cases.json` locally or `/tmp/haqooqai-cases.json` on Vercel) |
| `ADVOCATES_STORE_PATH` | Optional | Custom path for advocates store |
| `RATE_LIMIT_MAX` | Optional (default `30`) | Requests allowed per window |
| `RATE_LIMIT_WINDOW_MS` | Optional (default `60000`) | Rate-limit window in milliseconds |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Optional | Distributed rate-limit store for serverless |
| `PORT` | Optional (default `3000`) | Local HTTP server port |

## Optional Postgres / Supabase Schema (`haqooq_cases` & `haqooq_advocates`)

```sql
create table if not exists public.haqooq_cases (
  case_id text primary key,
  consent_given boolean not null default false,
  consent_token text,
  jurisdiction_province text,
  jurisdiction_district text,
  practice_area text not null,
  hearing_status text not null default 'pending_intake',
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_haqooq_cases_consented
  on public.haqooq_cases (consent_given, updated_at desc);

create table if not exists public.haqooq_advocates (
  id text primary key,
  available boolean not null default true,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);