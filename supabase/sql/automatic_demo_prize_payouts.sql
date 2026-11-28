-- Link each simulated bet to a draw and credit winning demo prizes atomically.
alter table public.demo_bets
  add column if not exists draw_id uuid references public.demo_draws(id) on delete set null;

alter table public.demo_draws
  add column if not exists result_full text
    check (result_full is null or result_full ~ '^[0-9]{6}$');

alter table public.demo_wins drop constraint if exists demo_wins_payout_amount_check;
alter table public.demo_wins add constraint demo_wins_payout_amount_check
  check (payout_amount > 0 and payout_amount <= 5000000);
alter table public.profiles drop constraint if exists profiles_demo_balance_check;
alter table public.profiles add constraint profiles_demo_balance_check
  check (demo_balance >= 0 and demo_balance <= 1000000000000);

create index if not exists demo_bets_draw_pending_idx
  on public.demo_bets(draw_id, created_at) where status = 'pending';

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.sorted_digits(value text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select string_agg(digit, '' order by digit)
  from regexp_split_to_table(value, '') as digits(digit)
$$;
revoke all on function private.sorted_digits(text) from public, anon, authenticated;

create or replace function private.settle_demo_draw()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  bet_row record;
  payout numeric;
  multiplier numeric;
  paid_win_id uuid;
begin
  if tg_op = 'UPDATE' and old.status = 'resulted'
     and (new.result_three is distinct from old.result_three
       or new.result_two is distinct from old.result_two
       or new.result_full is distinct from old.result_full)
     and exists (select 1 from public.demo_bets b where b.draw_id = old.id and b.status = 'settled') then
    raise exception 'งวดนี้ชำระผลให้สมาชิกแล้ว จึงแก้ผลรางวัลไม่ได้';
  end if;
  if new.status <> 'resulted' then
    return new;
  end if;

  for bet_row in
    select b.* from public.demo_bets b
    where b.draw_id = new.id and b.status = 'pending'
      and (case b.bet_type
        when 'สามตัว' then new.result_three is not null
        when 'สองตัว' then new.result_two is not null
        when 'วิ่งบน' then new.result_three is not null
        when 'วิ่งล่าง' then new.result_two is not null
        when 'กลับเลข' then new.result_three is not null or new.result_two is not null
        when 'เลขชุด' then new.result_full is not null
        else false end)
    order by b.created_at, b.id
    for update
  loop
    payout := 0;
    multiplier := 0;
    if bet_row.bet_type = 'สามตัว' and bet_row.number = new.result_three then
      multiplier := 1000;
    elsif bet_row.bet_type = 'สองตัว' and bet_row.number = new.result_two then
      multiplier := 100;
    elsif bet_row.bet_type = 'วิ่งบน' and position(bet_row.number in coalesce(new.result_three, '')) > 0 then
      multiplier := 3.2;
    elsif bet_row.bet_type = 'วิ่งล่าง' and position(bet_row.number in coalesce(new.result_two, '')) > 0 then
      multiplier := 4.2;
    elsif bet_row.bet_type = 'กลับเลข'
      and ((new.result_three is not null and length(bet_row.number) = 3
            and private.sorted_digits(bet_row.number) = private.sorted_digits(new.result_three))
        or (new.result_two is not null and length(bet_row.number) = 2
            and private.sorted_digits(bet_row.number) = private.sorted_digits(new.result_two))) then
      multiplier := case when length(bet_row.number) = 3 then 1000 else 100 end;
    elsif bet_row.bet_type = 'เลขชุด' and bet_row.number = new.result_full then
      multiplier := 500;
    end if;

    payout := bet_row.amount * multiplier;
    update public.demo_bets set status = 'settled' where id = bet_row.id and status = 'pending';
    if payout > 0 then
      insert into public.demo_wins (bet_id, user_id, payout_amount, status, reviewed_at)
      values (bet_row.id, bet_row.user_id, payout, 'paid', now())
      on conflict (bet_id) do nothing
      returning id into paid_win_id;
      if paid_win_id is not null then
        update public.profiles
        set demo_balance = demo_balance + payout
        where id = bet_row.user_id;
      end if;
      paid_win_id := null;
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function private.settle_demo_draw() from public, anon, authenticated;
drop trigger if exists settle_demo_draw_after_result on public.demo_draws;
create trigger settle_demo_draw_after_result
after insert or update of status, result_three, result_two, result_full
on public.demo_draws
for each row execute function private.settle_demo_draw();

-- Keep the single-bet RPC subject to the same draw-close rules as the batch UI.
create or replace function public.submit_demo_bet(
  p_market text,
  p_bet_type text,
  p_number text,
  p_amount numeric
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  member_balance numeric;
  new_bet_id uuid;
  item_draw_id uuid;
begin
  if auth.uid() is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 5000 then
    raise exception 'จำนวนเครดิตทดลองต้องอยู่ระหว่าง 1 ถึง 5,000';
  end if;
  if p_number is null or p_number !~ '^[0-9]{1,6}$' then
    raise exception 'เลขต้องเป็นตัวเลข 1 ถึง 6 หลัก';
  end if;
  select d.id into item_draw_id
  from public.demo_draws d
  where d.market = p_market and d.status = 'open'
    and (d.closes_at is null or d.closes_at > now())
  order by d.closes_at asc nulls last, d.draw_date asc
  limit 1 for share;
  if item_draw_id is null then raise exception 'ไม่พบงวดหวยที่กำลังเปิดรับ'; end if;

  update public.profiles set demo_balance = demo_balance - p_amount
  where id = auth.uid() and demo_balance >= p_amount
  returning demo_balance into member_balance;
  if not found then raise exception 'เครดิตทดลองคงเหลือไม่พอ'; end if;

  insert into public.demo_bets (user_id, draw_id, market, bet_type, number, amount, status)
  values (auth.uid(), item_draw_id, p_market, p_bet_type, p_number, p_amount, 'pending')
  returning id into new_bet_id;
  return jsonb_build_object('bet_id', new_bet_id, 'demo_balance', member_balance);
end;
$$;
revoke all on function public.submit_demo_bet(text, text, text, numeric) from public, anon;
grant execute on function public.submit_demo_bet(text, text, text, numeric) to authenticated;

-- Attach only legacy entries placed before a resulted draw's actual close time.
update public.demo_bets b
set draw_id = (
  select d.id
  from public.demo_draws d
  where d.market = b.market and d.status = 'resulted'
    and d.closes_at is not null and b.created_at <= d.closes_at
  order by d.closes_at asc
  limit 1
)
where b.draw_id is null and exists (
  select 1 from public.demo_draws d
  where d.market = b.market and d.status = 'resulted'
    and d.closes_at is not null and b.created_at <= d.closes_at
);

-- Revisit existing results so eligible legacy bets are settled once.
update public.demo_draws
set result_three = result_three
where status = 'resulted' and (result_three is not null or result_two is not null or result_full is not null);

