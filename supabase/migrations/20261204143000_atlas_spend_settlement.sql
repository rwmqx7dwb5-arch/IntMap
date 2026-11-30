-- Persist the original charge with the specific hold before attempting to settle it.
-- A lost reply can be retried by hold ID, including across the billing-day boundary.
alter table public.ai_turn_spend
  add column atlas_request_key text,
  add column atlas_settlement_micros bigint check (atlas_settlement_micros >= 0),
  add column atlas_settled_at timestamptz;

create index ai_turn_spend_atlas_pending on public.ai_turn_spend (user_id, atlas_request_key)
  where atlas_settlement_micros is not null and atlas_settled_at is null;

create function public.note_atlas_request_settlement(p_user uuid, p_request text, p_hold text, p_actual bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actual bigint := greatest(0, coalesce(p_actual, 0));
begin
  perform public.atlas_lock_request_spend(p_user);
  update public.ai_turn_spend h set atlas_settlement_micros = actual
    where h.user_id = p_user and h.root_key = p_hold and h.atlas_request_key = p_request
      and h.atlas_settlement_micros is null and h.atlas_settled_at is null;
  if found then return true; end if;
  return exists (select 1 from public.ai_turn_spend h where h.user_id = p_user and h.root_key = p_hold
      and h.atlas_request_key = p_request and h.atlas_settlement_micros = actual);
end;
$$;
revoke execute on function public.note_atlas_request_settlement(uuid,text,text,bigint) from public, anon, authenticated;
grant execute on function public.note_atlas_request_settlement(uuid,text,text,bigint) to service_role;

create or replace function public.settle_atlas_request_spend(p_user uuid, p_request text, p_hold text, p_actual bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  hold record;
  actual bigint := greatest(0, coalesce(p_actual, 0));
begin
  perform public.atlas_lock_request_spend(p_user);
  select h.reserved_micros, h.atlas_request_key, h.atlas_settlement_micros, h.atlas_settled_at into hold
    from public.ai_turn_spend h where h.user_id = p_user and h.root_key = p_hold for update;
  if not found or (hold.atlas_request_key is not null and hold.atlas_request_key <> p_request) then return false; end if;
  if hold.atlas_settlement_micros is not null and hold.atlas_settlement_micros <> actual then return false; end if;
  if hold.atlas_settled_at is not null then return true; end if;
  -- Holds created by the preceding Edge release were not bound to a request.
  if hold.atlas_request_key is null and hold.reserved_micros = 0 then return false; end if;
  if not public.settle_ai_spend(p_user, p_hold, hold.reserved_micros, actual) then return false; end if;
  update public.atlas_request_spend s
    set reserved_micros = s.reserved_micros - hold.reserved_micros, spent_micros = s.spent_micros + actual
    where s.user_id = p_user and s.request_key = p_request;
  if not found then raise exception 'Atlas request missing for settlement'; end if;
  update public.ai_turn_spend h set atlas_request_key = p_request, atlas_settlement_micros = actual, atlas_settled_at = now()
    where h.user_id = p_user and h.root_key = p_hold;
  return true;
end;
$$;

create function public.reconcile_atlas_request_spend(p_user uuid, p_request text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  hold record;
  settled integer := 0;
begin
  perform public.atlas_lock_request_spend(p_user);
  for hold in select h.root_key, h.atlas_settlement_micros from public.ai_turn_spend h
    where h.user_id = p_user and h.atlas_request_key = p_request
      and h.atlas_settlement_micros is not null and h.atlas_settled_at is null
  loop
    if public.settle_atlas_request_spend(p_user, p_request, hold.root_key, hold.atlas_settlement_micros) then
      settled := settled + 1;
    end if;
  end loop;
  return settled;
end;
$$;
revoke execute on function public.reconcile_atlas_request_spend(uuid,text) from public, anon, authenticated;
grant execute on function public.reconcile_atlas_request_spend(uuid,text) to service_role;

create or replace function public.reserve_atlas_request_spend(
  p_user uuid, p_request text, p_attempt text, p_hold text, p_micros bigint,
  p_cap_micros bigint, p_day_cap_micros bigint, p_ttl_seconds integer, p_provisional boolean
)
returns table (allowed boolean, reserved_micros bigint, spent_micros bigint, scope text, day_reserved_micros bigint, day_spent_micros bigint)
language plpgsql security definer set search_path = '' as $$
declare
  amount bigint := greatest(0, coalesce(p_micros, 0));
  used record;
  daily record;
  routing_cost bigint;
begin
  perform public.atlas_lock_request_spend(p_user);
  perform public.reconcile_atlas_request_spend(p_user, p_request);
  if p_attempt <> p_request then
    perform public.reconcile_atlas_request_spend(p_user, p_attempt);
  end if;
  if not exists (select 1 from public.atlas_request_spend s where s.user_id = p_user and s.request_key = p_request) then
    select * into used from public.atlas_request_allowance_used(p_user, p_request);
    insert into public.atlas_request_spend (user_id, request_key, spent_micros, provisional)
    values (p_user, p_request, greatest(0, used.spent -
      (select coalesce(sum(j.spent_micros), 0) from public.atlas_jobs j where j.user_id = p_user and j.request_key = p_request)),
      p_provisional and p_attempt = p_request);
  end if;
  -- Deciding whether a typed follow-up belongs to an existing request happens
  -- before the browser knows the key. Assign the settled sizing call once.
  if p_attempt <> p_request then
    select s.spent_micros into routing_cost from public.atlas_request_spend s
      where s.user_id = p_user and s.request_key = p_attempt and s.provisional and s.reserved_micros = 0;
    if found then
      update public.atlas_request_spend s set provisional = false, spent_micros = 0
        where s.user_id = p_user and s.request_key = p_attempt;
      update public.atlas_request_spend s set spent_micros = s.spent_micros + routing_cost
        where s.user_id = p_user and s.request_key = p_request;
    end if;
  end if;
  if not p_provisional then
    update public.atlas_request_spend s set provisional = false
      where s.user_id = p_user and s.request_key = p_request and s.provisional;
  end if;
  select * into used from public.atlas_request_allowance_used(p_user, p_request);
  if exists (select 1 from public.ai_turn_spend h where h.user_id = p_user and h.root_key = p_hold
      and (h.atlas_settled_at is not null or h.atlas_request_key <> p_request)) then
    return query select false, used.reserved, used.spent, 'request'::text, 0::bigint, 0::bigint;
    return;
  end if;
  if exists (select 1 from public.ai_turn_spend s
      where s.user_id = p_user and s.root_key = p_hold and s.reserved_micros > 0) then
    return query select true, used.reserved, used.spent, ''::text, d.reserved_micros, d.spent_micros
      from public.ai_turn_spend h join public.ai_spend_day d on d.user_id = p_user and d.usage_date = h.usage_date
      where h.user_id = p_user and h.root_key = p_hold;
    return;
  end if;
  if used.reserved + used.spent + amount > p_cap_micros then
    return query select false, used.reserved, used.spent, 'request'::text, coalesce(d.reserved_micros, 0), coalesce(d.spent_micros, 0)
      from (select 1) seed left join public.ai_spend_day d on d.user_id = p_user and d.usage_date = current_date;
    return;
  end if;
  select * into daily from public.reserve_ai_spend(p_user, p_hold, amount, p_cap_micros, p_ttl_seconds, p_day_cap_micros);
  if daily.allowed then
    update public.ai_turn_spend h set atlas_request_key = p_request
      where h.user_id = p_user and h.root_key = p_hold;
    update public.atlas_request_spend s set reserved_micros = s.reserved_micros + amount
      where s.user_id = p_user and s.request_key = p_request;
  end if;
  return query select daily.allowed, used.reserved + case when daily.allowed then amount else 0 end,
    used.spent, daily.scope, daily.day_reserved_micros, daily.day_spent_micros;
end;
$$;
