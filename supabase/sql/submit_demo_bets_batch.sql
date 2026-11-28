-- Atomically saves one demo ticket containing multiple number selections.
create or replace function public.submit_demo_bets_batch(p_bets jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  member_balance numeric;
  total_amount numeric := 0;
  item jsonb;
  item_market text;
  item_type text;
  item_number text;
  item_amount numeric;
  item_count integer;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if p_bets is null or jsonb_typeof(p_bets) <> 'array' then
    raise exception 'ข้อมูลโพยไม่ถูกต้อง';
  end if;
  item_count := jsonb_array_length(p_bets);
  if item_count < 1 or item_count > 50 then
    raise exception 'โพยต้องมี 1 ถึง 50 ชุด';
  end if;

  for item in select value from jsonb_array_elements(p_bets) as entries(value)
  loop
    if jsonb_typeof(item) <> 'object' then
      raise exception 'ข้อมูลเลขในโพยไม่ถูกต้อง';
    end if;
    item_market := btrim(coalesce(item->>'market', ''));
    item_type := coalesce(item->>'bet_type', '');
    item_number := coalesce(item->>'number', '');
    if length(item_market) < 2 or length(item_market) > 100 then
      raise exception 'ตลาดหวยไม่ถูกต้อง';
    end if;
    if item_type not in ('สองตัว', 'สามตัว', 'วิ่งบน', 'วิ่งล่าง', 'กลับเลข', 'เลขชุด') then
      raise exception 'ประเภทเลขไม่ถูกต้อง';
    end if;
    if item_number !~ '^[0-9]{1,6}$' then
      raise exception 'เลขต้องเป็นตัวเลข 1 ถึง 6 หลัก';
    end if;
    begin
      item_amount := (item->>'amount')::numeric;
    exception when others then
      raise exception 'จำนวนเครดิตไม่ถูกต้อง';
    end;
    if item_amount is null or item_amount < 1 or item_amount > 5000 then
      raise exception 'เครดิตทดลองต่อชุดต้องอยู่ระหว่าง 1 ถึง 5,000';
    end if;
    total_amount := total_amount + item_amount;
  end loop;

  update public.profiles
  set demo_balance = demo_balance - total_amount
  where id = auth.uid() and demo_balance >= total_amount
  returning demo_balance into member_balance;
  if not found then
    raise exception 'เครดิตทดลองคงเหลือไม่พอ';
  end if;

  insert into public.demo_bets (user_id, market, bet_type, number, amount, status)
  select auth.uid(), btrim(entry->>'market'), entry->>'bet_type', entry->>'number', (entry->>'amount')::numeric, 'pending'
  from jsonb_array_elements(p_bets) as entries(entry);

  return jsonb_build_object(
    'bets_count', item_count,
    'total_amount', total_amount,
    'demo_balance', member_balance
  );
end;
$$;

revoke all on function public.submit_demo_bets_batch(jsonb) from public, anon;
grant execute on function public.submit_demo_bets_batch(jsonb) to authenticated;

