-- Sprint 1 (V2) SupabasePostgresAdapter Tables: Evidence Vault & Conflict-of-Interest Gate
-- Assumes public.haqooq_cases(case_id) already exists.

create table if not exists public.haqooq_evidence (
  evidence_id text primary key,
  case_id text not null references public.haqooq_cases(case_id) on delete cascade,
  version integer not null check (version > 0),
  file_name text not null,
  mime_type text not null,
  extension text not null,
  size_bytes bigint not null check (size_bytes > 0),
  sha256 text not null,
  uploader_role text not null,
  uploaded_at timestamptz not null default now(),
  payload jsonb not null,
  unique (case_id, version)
);

create index if not exists idx_haqooq_evidence_case_time
  on public.haqooq_evidence (case_id, uploaded_at desc);

create table if not exists public.haqooq_conflicts (
  conflict_id text primary key,
  case_id text not null references public.haqooq_cases(case_id) on delete cascade,
  advocate_id text not null,
  status text not null check (status in ('CLEAR', 'POTENTIAL_CONFLICT', 'OVERRIDE_REQUIRED', 'OVERRIDDEN')),
  party_name_norm text,
  opposing_name_norm text,
  party_cnic_hash text,
  opposing_cnic_hash text,
  matched_case_id text,
  reason text,
  override_justification text,
  checked_at timestamptz not null default now(),
  payload jsonb not null
);

create index if not exists idx_haqooq_conflicts_advocate
  on public.haqooq_conflicts (advocate_id, checked_at desc);

create index if not exists idx_haqooq_conflicts_case_advocate
  on public.haqooq_conflicts (case_id, advocate_id);