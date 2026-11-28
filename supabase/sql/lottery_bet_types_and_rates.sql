-- Simplify the member bet menu and apply the requested demo payout rates.
alter table public.demo_bets drop constraint demo_bets_bet_type_check;
alter table public.demo_bets add constraint demo_bets_bet_type_check
  check (bet_type in (
    'สองตัว', 'สองตัวบน', 'สองตัวล่าง', 'สามตัว',
    'วิ่งบน', 'วิ่งล่าง', 'กลับเลข', 'เลขชุด'
  ));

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
  if new.status <> 'resulted' then return new; end if;

  for bet_row in
    select b.* from public.demo_bets b
    where b.draw_id = new.id and b.status = 'pending'
      and (case b.bet_type
        when 'สามตัว' then new.result_three is not null
        when 'สองตัวบน' then new.result_three is not null
        when 'สองตัวล่าง' then new.result_two is not null
        when 'สองตัว' then new.result_two is not null
        when 'วิ่งบน' then new.result_three is not null
        when 'วิ่งล่าง' then new.result_two is not null
        when 'กลับเลข' then (length(b.number) = 3 and new.result_three is not null)
          or (length(b.number) = 2 and new.result_two is not null)
        when 'เลขชุด' then new.result_full is not null
        else false end)
    order by b.created_at, b.id
    for update
  loop
    multiplier := 0;
    if bet_row.bet_type = 'สามตัว' and bet_row.number = new.result_three then
      multiplier := 900;
    elsif bet_row.bet_type = 'สองตัวบน' and bet_row.number = right(new.result_three, 2) then
      multiplier := 90;
    elsif bet_row.bet_type in ('สองตัว', 'สองตัวล่าง') and bet_row.number = new.result_two then
      multiplier := 90;
    elsif bet_row.bet_type = 'กลับเลข' and length(bet_row.number) = 3
      and bet_row.number = new.result_three then
      multiplier := 900;
    elsif bet_row.bet_type = 'กลับเลข' and length(bet_row.number) = 2
      and bet_row.number = new.result_two then
      multiplier := 90;
    elsif bet_row.bet_type = 'วิ่งบน' and position(bet_row.number in coalesce(new.result_three, '')) > 0 then
      multiplier := 3.2;
    elsif bet_row.bet_type = 'วิ่งล่าง' and position(bet_row.number in coalesce(new.result_two, '')) > 0 then
      multiplier := 4.2;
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
        update public.profiles set demo_balance = demo_balance + payout where id = bet_row.user_id;
      end if;
      paid_win_id := null;
    end if;
  end loop;
  return new;
end;
$$;

