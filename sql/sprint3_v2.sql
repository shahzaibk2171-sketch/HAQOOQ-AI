-- Sprint 3 (V2): Multi-Tenant Chamber Isolation & Team Task Queue

alter table if exists public.haqooq_cases
  add column if not exists chamber_id text;

create index if not exists idx_haqooq_cases_chamber_consented
  on public.haqooq_cases (chamber_id, consent_given, updated_at desc);

alter table if exists public.haqooq_advocates
  add column if not exists chamber_id text;

alter table if exists public.haqooq_billing_ledger
  add column if not exists chamber_id text;

create index if not exists idx_haqooq_billing_ledger_chamber
  on public.haqooq_billing_ledger (chamber_id, updated_at desc);

alter table if exists public.haqooq_billing_entries
  add column if not exists chamber_id text;

create index if not exists idx_haqooq_billing_entries_chamber
  on public.haqooq_billing_entries (chamber_id, created_at desc);

create table if not exists public.haqooq_chamber_tasks (
  task_id text primary key,
  chamber_id text not null,
  case_id text references public.haqooq_cases(case_id) on delete set null,
  title text not null,
  category text not null,
  assignee_role text not null,
  assignee_email text,
  due_date date,
  status text not null check (status in ('todo', 'in_progress', 'done')),
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  payload jsonb not null
);

create index if not exists idx_haqooq_chamber_tasks_tenant
  on public.haqooq_chamber_tasks (chamber_id, status, due_date);

create index if not exists idx_haqooq_chamber_tasks_case
  on public.haqooq_chamber_tasks (chamber_id, case_id);