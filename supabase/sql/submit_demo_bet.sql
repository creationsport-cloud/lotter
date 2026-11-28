-- Atomically creates a simulated bet and deducts the authenticated member's demo balance.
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
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if p_amount < 1 or p_amount > 5000 then
    raise exception 'จำนวนเครดิตทดลองต้องอยู่ระหว่าง 1 ถึง 5,000';
  end if;

  update public.profiles
  set demo_balance = demo_balance - p_amount
  where id = auth.uid() and demo_balance >= p_amount
  returning demo_balance into member_balance;
  if not found then
    raise exception 'เครดิตทดลองคงเหลือไม่พอ';
  end if;

  insert into public.demo_bets (user_id, market, bet_type, number, amount, status)
  values (auth.uid(), p_market, p_bet_type, p_number, p_amount, 'pending')
  returning id into new_bet_id;

  return jsonb_build_object('bet_id', new_bet_id, 'demo_balance', member_balance);
end;
$$;

revoke all on function public.submit_demo_bet(text, text, text, numeric) from public, anon;
grant execute on function public.submit_demo_bet(text, text, text, numeric) to authenticated;
