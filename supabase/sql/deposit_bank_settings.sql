create table if not exists public.deposit_bank_settings (
  id smallint primary key default 1 check (id = 1),
  bank_name text not null default '' check (char_length(bank_name) <= 80),
  account_name text not null default '' check (char_length(account_name) <= 120),
  account_number text not null default '' check (account_number = '' or account_number ~ '^[0-9]{6,34}$'),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

alter table public.deposit_bank_settings enable row level security;
revoke all on public.deposit_bank_settings from public, anon, authenticated;
grant select on public.deposit_bank_settings to authenticated;

drop policy if exists "members_read_enabled_deposit_bank" on public.deposit_bank_settings;
create policy "members_read_enabled_deposit_bank"
on public.deposit_bank_settings for select to authenticated
using (enabled and bank_name <> '' and account_name <> '' and account_number <> '');

insert into public.deposit_bank_settings(id)
values (1)
on conflict (id) do nothing;

