-- Permit admin-defined market names (for example, a special lottery market).
alter table public.demo_draws
  drop constraint if exists demo_draws_market_check;

alter table public.demo_draws
  add constraint demo_draws_market_check
  check (
    market = btrim(market)
    and char_length(market) between 2 and 60
  );

alter table public.demo_bets
  drop constraint if exists demo_bets_market_check;

alter table public.demo_bets
  add constraint demo_bets_market_check
  check (
    market = btrim(market)
    and char_length(market) between 2 and 60
  );

