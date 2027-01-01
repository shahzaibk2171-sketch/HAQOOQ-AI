-- Sprint 2 (V2) SupabasePostgresAdapter Tables: Chamber Billing, Retainers & Ledger
-- Assumes public.haqooq_cases(case_id) already exists.

create table if not exists public.haqooq_billing_ledger (
  case_id text primary key references public.haqooq_cases(case_id) on delete cascade,
  total_agreed_fee_pkr numeric(14,2) not null default 0 check (total_agreed_fee_pkr >= 0),
  total_paid_pkr numeric(14,2) not null default 0 check (total_paid_pkr >= 0),
  total_expenses_pkr numeric(14,2) not null default 0 check (total_expenses_pkr >= 0),
  balance_due_pkr numeric(14,2) not null default 0 check (balance_due_pkr >= 0),
  currency text not null default 'PKR',
  updated_by text,
  updated_at timestamptz not null default now(),
  payload jsonb not null
);

create table if not exists public.haqooq_billing_entries (
  entry_id text primary key,
  case_id text not null references public.haqooq_cases(case_id) on delete cascade,
  entry_type text not null check (entry_type in ('installment', 'expense')),
  amount_pkr numeric(14,2) not null check (amount_pkr > 0),
  entry_date date not null,
  due_date date,
  method text,
  receipt_ref text,
  category text,
  description text,
  status text not null check (status in ('paid', 'pending', 'void', 'recorded')),
  created_by text not null,
  created_role text not null,
  voided_by text,
  voided_at timestamptz,
  void_reason text,
  created_at timestamptz not null default now(),
  payload jsonb not null
);

create index if not exists idx_haqooq_billing_entries_case
  on public.haqooq_billing_entries (case_id, created_at desc);

create index if not exists idx_haqooq_billing_entries_status_due
  on public.haqooq_billing_entries (status, due_date);