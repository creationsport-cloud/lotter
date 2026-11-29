-- Keep historical bets and winnings intact while removing a draw from all
-- active/admin listings.
alter table public.demo_draws
  add column if not exists deleted_at timestamptz;

create index if not exists demo_draws_active_sort_idx
  on public.demo_draws (status, draw_date desc)
  where deleted_at is null;

