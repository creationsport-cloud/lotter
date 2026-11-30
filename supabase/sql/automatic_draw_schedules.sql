alter table public.demo_draws
  add column if not exists opens_at timestamptz,
  add column if not exists is_automatic boolean not null default false;

create table if not exists public.demo_draw_schedules (
  market text primary key,
  weekdays smallint[] not null default '{}',
  month_days smallint[] not null default '{}',
  close_time time not null,
  open_before_minutes integer not null check (open_before_minutes between 1 and 43200),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  check (cardinality(weekdays) > 0 or cardinality(month_days) > 0)
);
alter table public.demo_draw_schedules enable row level security;
revoke all on public.demo_draw_schedules from public, anon, authenticated;
drop policy if exists "schedule_admin_read" on public.demo_draw_schedules;
create policy "schedule_admin_read" on public.demo_draw_schedules
for select to authenticated
using (coalesce(auth.jwt()->'app_metadata'->>'role','') = 'admin');
grant select on public.demo_draw_schedules to authenticated;

insert into public.demo_draw_schedules(market,weekdays,month_days,close_time,open_before_minutes)
values
  ('หวยไทย','{}','{1,16}','15:30',21600),
  ('หวยลาว','{1,2,3,4,5}','{}','20:00',1200),
  ('หวยฮานอยปกติ','{1,2,3,4,5,6,7}','{}','18:00',1440),
  ('หวยมาเล','{3,6,7}','{}','18:00',1440),
  ('หวยลาวสตาร์','{1,2,3,4,5,6,7}','{}','15:40',1440)
on conflict (market) do nothing;

create unique index if not exists demo_draws_automatic_market_date_key
  on public.demo_draws(market,draw_date) where is_automatic;

create or replace function public.sync_automatic_draws()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  schedule_row record;
  candidate date;
  close_at timestamptz;
  open_at timestamptz;
  created_count integer := 0;
  buddhist_year integer;
begin
  update public.demo_draws d
  set status = 'closed'
  where d.status = 'open'
    and d.closes_at is not null
    and d.closes_at <= now()
    and exists (
      select 1 from public.demo_draw_schedules s
      where s.enabled and s.market = d.market
    );

  for schedule_row in
    select * from public.demo_draw_schedules where enabled
  loop
    for candidate in
      select day::date
      from generate_series(
        (now() at time zone 'Asia/Bangkok')::date,
        (now() at time zone 'Asia/Bangkok')::date + 45,
        interval '1 day'
      ) day
    loop
      if not (
        (cardinality(schedule_row.weekdays) > 0 and extract(isodow from candidate)::smallint = any(schedule_row.weekdays))
        or
        (cardinality(schedule_row.month_days) > 0 and extract(day from candidate)::smallint = any(schedule_row.month_days))
      ) then
        continue;
      end if;

      close_at := (candidate + schedule_row.close_time) at time zone 'Asia/Bangkok';
      open_at := close_at - make_interval(mins => schedule_row.open_before_minutes);

      if now() < open_at or now() >= close_at then
        continue;
      end if;
      if exists (
        select 1 from public.demo_draws d
        where d.market = schedule_row.market and d.draw_date = candidate
          and (d.is_automatic or d.status in ('open','closed'))
      ) then
        continue;
      end if;

      buddhist_year := extract(year from candidate)::integer + 543;
      insert into public.demo_draws(
        market,draw_name,draw_date,opens_at,closes_at,status,is_automatic
      ) values (
        schedule_row.market,
        'งวดวันที่ ' || to_char(candidate,'DD/MM/') || buddhist_year,
        candidate,open_at,close_at,'open',true
      )
      on conflict (market,draw_date) where is_automatic do nothing;

      if found then created_count := created_count + 1; end if;
    end loop;
  end loop;
  return created_count;
end;
$$;
revoke all on function public.sync_automatic_draws() from public, anon, authenticated;
grant execute on function public.sync_automatic_draws() to service_role;

