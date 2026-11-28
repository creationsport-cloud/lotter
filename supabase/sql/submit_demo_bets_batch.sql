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
  requested_market text;
  item_type text;
  item_number text;
  item_amount numeric;
  item_draw_id uuid;
  item_stale_market text;
  item_draw_name text;
  item_draw_date date;
  active_draw_count integer;
  global_open_draw_count integer;
  item_count integer;
  normalized_bets jsonb := '[]'::jsonb;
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

    -- When the site has one accepting draw, it is unambiguous and protects
    -- members from stale IDs/market labels left in an open ticket modal.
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
    else
      item_draw_id := null;
      begin
        item_draw_id := nullif(item->>'draw_id', '')::uuid;
      exception when invalid_text_representation then
        item_draw_id := null;
      end;
      if item_draw_id is null then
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
    else
      -- A draw ID is the canonical selection. Use its stored market to avoid
      -- rejecting a valid draw when a stale client sends an older market label.
      select d.market into item_market
      from public.demo_draws d
      where d.id = item_draw_id
        and d.status = 'open'
        and (d.closes_at is null or d.closes_at > now())
      for share;
      if not found then
        -- A draw may have been recreated while a member kept the modal open.
        -- Resolve that stale ID by the selected market and round identity.
        select d.market into item_stale_market
        from public.demo_draws d
        where d.id = item_draw_id;
        if found and lower(regexp_replace(btrim(item_stale_market), '[[:space:]]+', '', 'g')) =
            lower(regexp_replace(btrim(requested_market), '[[:space:]]+', '', 'g')) then
          requested_market := item_stale_market;
        end if;
        if item_draw_name <> '' and item_draw_date is not null then
          select d.id, d.market into item_draw_id, item_market
          from public.demo_draws d
          where lower(regexp_replace(btrim(d.market), '[[:space:]]+', '', 'g')) =
                lower(regexp_replace(btrim(requested_market), '[[:space:]]+', '', 'g'))
            and d.draw_name = item_draw_name
            and d.draw_date = item_draw_date
            and d.status = 'open'
            and (d.closes_at is null or d.closes_at > now())
          order by d.closes_at asc nulls last
          limit 1
          for share;
        end if;
        if not found then
          -- Legacy pages may submit only a stale draw ID. Rebind only when
          -- exactly one accepting draw exists for this market.
          select count(*) into active_draw_count
          from public.demo_draws d
          where lower(regexp_replace(btrim(d.market), '[[:space:]]+', '', 'g')) =
                lower(regexp_replace(btrim(requested_market), '[[:space:]]+', '', 'g'))
            and d.status = 'open'
            and (d.closes_at is null or d.closes_at > now());
          if active_draw_count = 0 then
            -- Older clients can send an unrecognized market label. If the
            -- entire site has exactly one accepting round, bind to that round.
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
            elsif global_open_draw_count > 1 then
              raise exception 'ข้อมูลตลาดไม่ตรงกันและมีหลายงวดเปิดรับ กรุณาปิดแล้วเลือกงวดอีกครั้ง';
            else
              raise exception 'ไม่มีงวดเปิดรับในขณะนี้';
            end if;
          elsif active_draw_count = 1 then
            select d.id, d.market into item_draw_id, item_market
            from public.demo_draws d
            where lower(regexp_replace(btrim(d.market), '[[:space:]]+', '', 'g')) =
                  lower(regexp_replace(btrim(requested_market), '[[:space:]]+', '', 'g'))
              and d.status = 'open'
              and (d.closes_at is null or d.closes_at > now())
            limit 1
            for share;
          elsif active_draw_count > 1 then
            raise exception 'ตลาดนี้มีหลายงวดเปิดรับ กรุณารีเฟรชแล้วเลือกงวดอีกครั้ง';
          end if;
        end if;
        if not found then
          raise exception 'ไม่พบงวดเปิดรับของตลาดนี้';
        end if;
      end if;
    end if;
      if item_draw_id is null then
        raise exception 'ไม่พบงวดหวยที่กำลังเปิดรับ';
      end if;
    end if;

    if item_draw_id is null then
      raise exception 'ไม่พบงวดหวยที่กำลังเปิดรับ';
    end if;
    -- Prefer the market selected from the draw query; older clients may only
    -- supply the market label, so keep it as a non-null fallback.
    item_market := coalesce(nullif(item_market, ''), nullif(requested_market, ''));
    if item_market is null then
      raise exception 'ไม่พบชื่อตลาดสำหรับงวดหวยนี้';
    end if;

    normalized_bets := normalized_bets || jsonb_build_array(jsonb_build_object(
      'draw_id', item_draw_id,
      'market', item_market,
      'bet_type', item_type,
      'number', item_number,
      'amount', item_amount
    ));
    total_amount := total_amount + item_amount;
  end loop;

  update public.profiles
  set demo_balance = demo_balance - total_amount
  where id = auth.uid() and demo_balance >= total_amount
  returning demo_balance into member_balance;
  if not found then
    raise exception 'เครดิตทดลองคงเหลือไม่พอ';
  end if;

  insert into public.demo_bets (user_id, draw_id, market, bet_type, number, amount, status)
  select auth.uid(), (entry->>'draw_id')::uuid, entry->>'market', entry->>'bet_type', entry->>'number', (entry->>'amount')::numeric, 'pending'
  from jsonb_array_elements(normalized_bets) as entries(entry);

  return jsonb_build_object(
    'bets_count', item_count,
    'total_amount', total_amount,
    'demo_balance', member_balance
  );
end;
$$;

revoke all on function public.submit_demo_bets_batch(jsonb) from public, anon;
grant execute on function public.submit_demo_bets_batch(jsonb) to authenticated;

