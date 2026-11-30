-- Atomically saves one demo ticket containing multiple number selections.
alter table public.demo_bets
  add column if not exists submission_id uuid;

-- Preserve legacy batches: rows inserted by one batch share the same timestamp.
with legacy_groups as (
  select id,
         min(id::text) over (partition by user_id, draw_id, created_at)::uuid as grouped_id
  from public.demo_bets
  where submission_id is null
)
update public.demo_bets b
set submission_id = legacy_groups.grouped_id
from legacy_groups
where b.id = legacy_groups.id;

alter table public.demo_bets
  alter column submission_id set default gen_random_uuid(),
  alter column submission_id set not null;

create index if not exists demo_bets_user_submission_created_idx
  on public.demo_bets (user_id, submission_id, created_at desc);

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
create or replace function private.submit_demo_bets_batch(p_bets jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  member_balance numeric;
  total_amount numeric := 0;
  item jsonb;
  item_market text;
  requested_market text;
  item_type text;
  item_number text;
  item_amount numeric;
  item_draw_id uuid;
  requested_draw_id uuid;
  item_draw_name text;
  item_draw_date date;
  matching_draw_count integer;
  global_open_draw_count integer;
  item_count integer;
  submission_id_value uuid := gen_random_uuid();
  normalized_bets jsonb[] := '{}';
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if p_bets is null or jsonb_typeof(p_bets) <> 'array' then
    raise exception 'ข้อมูลโพยไม่ถูกต้อง';
  end if;
  item_count := jsonb_array_length(p_bets);
  if item_count < 1 then
    raise exception 'โพยต้องมีอย่างน้อย 1 รายการ';
  end if;

  -- Each row costs at least one credit. Reject oversize requests before resolving draws.
  select demo_balance into member_balance from public.profiles where id = auth.uid();
  if not found or member_balance < item_count then
    raise exception 'เครดิตทดลองคงเหลือไม่พอ';
  end if;

  for item in select value from jsonb_array_elements(p_bets) as entries(value)
  loop
    if jsonb_typeof(item) <> 'object' then
      raise exception 'ข้อมูลเลขในโพยไม่ถูกต้อง';
    end if;

    item_market := btrim(coalesce(item->>'market', ''));
    requested_market := item_market;
    item_type := coalesce(item->>'bet_type', '');
    item_number := coalesce(item->>'number', '');
    item_draw_name := btrim(coalesce(item->>'draw_name', ''));
    begin
      item_draw_date := nullif(item->>'draw_date', '')::date;
    exception when others then
      item_draw_date := null;
    end;

    if length(item_market) < 2 or length(item_market) > 100 then
      raise exception 'ตลาดหวยไม่ถูกต้อง';
    end if;
    if item_type not in ('สองตัว', 'สองตัวบน', 'สองตัวล่าง', 'สามตัว', 'วิ่งบน', 'วิ่งล่าง', 'กลับเลข', 'เลขชุด') then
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
    if total_amount > member_balance then
      raise exception 'เครดิตทดลองคงเหลือไม่พอ';
    end if;

    -- Reset per ticket row so a previous selection can never leak into this one.
    item_draw_id := null;
    item_market := null;
    requested_draw_id := null;
    begin
      requested_draw_id := nullif(item->>'draw_id', '')::uuid;
    exception when invalid_text_representation then
      requested_draw_id := null;
    end;

    -- The selected draw ID is canonical when it still accepts bets.
    if requested_draw_id is not null then
      select d.id, d.market
        into item_draw_id, item_market
      from public.demo_draws d
      where d.id = requested_draw_id
        and d.status = 'open'
        and (d.closes_at is null or d.closes_at > now())
      for share;
      if not found then
        item_draw_id := null;
        item_market := null;
      end if;
    end if;

    -- Recover stale IDs by matching the exact market/round identity first.
    if item_draw_id is null then
      select count(*) into matching_draw_count
      from public.demo_draws d
      where lower(regexp_replace(btrim(d.market), '[[:space:]]+', '', 'g')) =
            lower(regexp_replace(btrim(requested_market), '[[:space:]]+', '', 'g'))
        and (item_draw_name = '' or d.draw_name = item_draw_name)
        and (item_draw_date is null or d.draw_date = item_draw_date)
        and d.status = 'open'
        and (d.closes_at is null or d.closes_at > now());

      if matching_draw_count = 1 then
        select d.id, d.market into item_draw_id, item_market
        from public.demo_draws d
        where lower(regexp_replace(btrim(d.market), '[[:space:]]+', '', 'g')) =
              lower(regexp_replace(btrim(requested_market), '[[:space:]]+', '', 'g'))
          and (item_draw_name = '' or d.draw_name = item_draw_name)
          and (item_draw_date is null or d.draw_date = item_draw_date)
          and d.status = 'open'
          and (d.closes_at is null or d.closes_at > now())
        order by d.closes_at asc nulls last, d.draw_date asc
        limit 1
        for share;
      elsif matching_draw_count > 1 then
        raise exception 'ตลาดนี้มีหลายงวดเปิดรับ กรุณาปิดแล้วเลือกงวดอีกครั้ง';
      else
        -- Some older pages omit the market/round identity. Only use a global
        -- fallback when there is exactly one accepting draw, so bets stay unambiguous.
        select count(*) into global_open_draw_count
        from public.demo_draws d
        where d.status = 'open'
          and (d.closes_at is null or d.closes_at > now());

        if global_open_draw_count = 1 then
          select d.id, d.market into item_draw_id, item_market
          from public.demo_draws d
          where d.status = 'open'
            and (d.closes_at is null or d.closes_at > now())
          limit 1
          for share;
        elsif global_open_draw_count = 0 then
          raise exception 'ไม่มีงวดเปิดรับในขณะนี้';
        else
          raise exception 'ไม่พบงวดหวยที่กำลังเปิดรับ กรุณารีเฟรชแล้วเลือกงวดใหม่';
        end if;
      end if;
    end if;

    if item_draw_id is null then
      raise exception 'ไม่พบงวดหวยที่กำลังเปิดรับ กรุณารีเฟรชแล้วเลือกงวดใหม่';
    end if;
    if item_market is null or btrim(item_market) = '' then
      raise exception 'ไม่พบชื่อตลาดสำหรับงวดหวยนี้';
    end if;

    normalized_bets := array_append(normalized_bets, jsonb_build_object(
      'draw_id', item_draw_id,
      'market', item_market,
      'bet_type', item_type,
      'number', item_number,
      'amount', item_amount
    ));
  end loop;

  update public.profiles
  set demo_balance = demo_balance - total_amount
  where id = auth.uid() and demo_balance >= total_amount
  returning demo_balance into member_balance;
  if not found then
    raise exception 'เครดิตทดลองคงเหลือไม่พอ';
  end if;

  insert into public.demo_bets (user_id, submission_id, draw_id, market, bet_type, number, amount, status)
  select auth.uid(), submission_id_value, (entry->>'draw_id')::uuid, entry->>'market', entry->>'bet_type', entry->>'number', (entry->>'amount')::numeric, 'pending'
  from unnest(normalized_bets) as entries(entry);

  return jsonb_build_object(
    'bets_count', item_count,
    'submission_id', submission_id_value,
    'total_amount', total_amount,
    'demo_balance', member_balance
  );
end;
$$;

revoke all on function private.submit_demo_bets_batch(jsonb) from public, anon;
grant execute on function private.submit_demo_bets_batch(jsonb) to authenticated;
create or replace function public.submit_demo_bets_batch(p_bets jsonb)
returns jsonb language sql security invoker set search_path = pg_catalog
as 'select private.submit_demo_bets_batch(p_bets)';
revoke all on function public.submit_demo_bets_batch(jsonb) from public, anon;
grant execute on function public.submit_demo_bets_batch(jsonb) to authenticated;


