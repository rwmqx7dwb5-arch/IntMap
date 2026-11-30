-- Request budget lasts across browser attempts and job leases. Metered display stays
-- in atlas_request_cost, where unknown amounts and the estimated allowance are distinct.
create table public.atlas_request_spend (
  user_id uuid not null references auth.users (id) on delete cascade,
  request_key text not null,
  reserved_micros bigint not null default 0 check (reserved_micros >= 0),
  spent_micros bigint not null default 0 check (spent_micros >= 0),
  provisional boolean not null default false,
  primary key (user_id, request_key)
);
alter table public.atlas_request_spend enable row level security;
revoke all on public.atlas_request_spend from public, anon, authenticated;
grant all on public.atlas_request_spend to service_role;

insert into public.account_data_catalog (tbl, written_by, label_en, label_jp, purpose_en, purpose_jp, retention_en, retention_jp) values
  ('atlas_request_spend', 'intmap', 'Atlas request spending allowance', 'Atlasの依頼ごとの費用枠',
   'Records the Atlas allowance used or reserved per request across attempts and workers.',
   'Atlasの依頼ごとに、試行・子AIを通算した使用済みと予約中の費用枠を記録します。',
   'Kept until you delete your account.', 'アカウントを削除するまで保持します。')
on conflict (tbl) do nothing;

-- Foreground and background changes for one account serialize on the same transaction lock.
create function public.atlas_lock_request_spend(p_user uuid)
returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('atlas_request_spend:' || p_user::text, 0));
$$;
revoke execute on function public.atlas_lock_request_spend(uuid) from public, anon, authenticated;
grant execute on function public.atlas_lock_request_spend(uuid) to service_role;

create function public.atlas_request_allowance_used(p_user uuid, p_request text)
returns table (reserved bigint, spent bigint)
language sql set search_path = '' as $$
  with jobs as (
    select coalesce(sum(j.reserved_micros), 0)::bigint as reserved,
           coalesce(sum(j.spent_micros), 0)::bigint as spent,
           coalesce(sum(j.unreconciled_micros), 0)::bigint as unreconciled
      from public.atlas_jobs j where j.user_id = p_user and j.request_key = p_request
  )
  select jobs.reserved + jobs.unreconciled + coalesce(s.reserved_micros, 0),
         coalesce(s.spent_micros + jobs.spent, (select c.cost from public.atlas_request_cost(p_user, p_request) c))
    from jobs left join public.atlas_request_spend s on s.user_id = p_user and s.request_key = p_request;
$$;
revoke execute on function public.atlas_request_allowance_used(uuid,text) from public, anon, authenticated;
grant execute on function public.atlas_request_allowance_used(uuid,text) to service_role;

-- Each hold has a distinct root in the existing day ledger. Its UTC date survives
-- continuations across midnight, and unrelated calls can settle in either order.
create function public.reserve_atlas_request_spend(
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
    update public.atlas_request_spend s set reserved_micros = s.reserved_micros + amount
      where s.user_id = p_user and s.request_key = p_request;
  end if;
  return query select daily.allowed, used.reserved + case when daily.allowed then amount else 0 end,
    used.spent, daily.scope, daily.day_reserved_micros, daily.day_spent_micros;
end;
$$;
revoke execute on function public.reserve_atlas_request_spend(uuid,text,text,text,bigint,bigint,bigint,integer,boolean) from public, anon, authenticated;
grant execute on function public.reserve_atlas_request_spend(uuid,text,text,text,bigint,bigint,bigint,integer,boolean) to service_role;

create function public.settle_atlas_request_spend(
  p_user uuid, p_request text, p_hold text, p_actual bigint
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare held bigint;
begin
  perform public.atlas_lock_request_spend(p_user);
  select s.reserved_micros into held from public.ai_turn_spend s
    where s.user_id = p_user and s.root_key = p_hold and s.reserved_micros > 0 for update;
  if not found then return false; end if;
  if not public.settle_ai_spend(p_user, p_hold, held, p_actual) then return false; end if;
  delete from public.ai_turn_spend s where s.user_id = p_user and s.root_key = p_hold;
  update public.atlas_request_spend s
    set reserved_micros = s.reserved_micros - held, spent_micros = s.spent_micros + greatest(0, coalesce(p_actual, 0))
    where s.user_id = p_user and s.request_key = p_request;
  if not found then raise exception 'Atlas request missing for settlement'; end if;
  return true;
end;
$$;
revoke execute on function public.settle_atlas_request_spend(uuid,text,text,bigint) from public, anon, authenticated;
grant execute on function public.settle_atlas_request_spend(uuid,text,text,bigint) to service_role;

-- The current job's estimate still fits its own limit. Jobs without a request
-- (older clients and independent runs) keep the original job budget.
create function public.atlas_job_reserve(p_job uuid, p_holder text, p_micros bigint, p_request_cap bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare j public.atlas_jobs;
declare used record;
begin
  select * into j from public.atlas_jobs x where x.id = p_job for update;
  if not found or j.lease_holder is distinct from left(p_holder, 80) or j.status <> 'running' then return 'lease_lost'; end if;
  if j.request_key is not null and p_request_cap is not null then
    perform public.atlas_lock_request_spend(j.user_id);
    select * into used from public.atlas_request_allowance_used(j.user_id, j.request_key);
    if used.reserved + used.spent + greatest(0, coalesce(p_micros, 0)) > p_request_cap then return 'request_cost'; end if;
  end if;
  if public.atlas_job_reserve(p_job, p_holder, p_micros) then return 'reserved'; end if;
  return 'cost_cap';
end;
$$;
revoke execute on function public.atlas_job_reserve(uuid,text,bigint,bigint) from public, anon, authenticated;
grant execute on function public.atlas_job_reserve(uuid,text,bigint,bigint) to service_role;

create or replace function public.atlas_job_settle(p_job uuid, p_holder text, p_reserved bigint, p_actual bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.atlas_jobs;
declare held bigint := greatest(0, coalesce(p_reserved, 0));
begin
  select * into j from public.atlas_jobs x where x.id = p_job for update;
  if not found or j.lease_holder is distinct from left(p_holder, 80) or j.reserved_micros < held then return false; end if;
  if j.request_key is not null then perform public.atlas_lock_request_spend(j.user_id); end if;
  update public.atlas_jobs x set reserved_micros = x.reserved_micros - held,
    spent_micros = x.spent_micros + greatest(0, coalesce(p_actual, 0)),
    unreconciled_micros = x.unreconciled_micros + case when j.request_key is not null and p_actual is null then held else 0 end,
    unknown_cost_calls = x.unknown_cost_calls + case when p_actual is null then 1 else 0 end,
    updated_at = now() where x.id = p_job;
  return true;
end;
$$;

-- The existing accounting projection reconciles the journal and completed jobs.
-- A foreground hold can still be outstanding in another attempt when it runs.
alter function public.atlas_request_accounting(text) rename to atlas_request_accounting_observed;
revoke execute on function public.atlas_request_accounting_observed(text) from public, anon, authenticated;
create function public.atlas_request_accounting(p_request text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.atlas_request_accounting_observed(p_request) ||
    case when exists (select 1 from public.atlas_request_spend s where s.user_id = auth.uid()
       and s.request_key = p_request and s.reserved_micros > 0)
    then '{"cost_known":false}'::jsonb else '{}'::jsonb end;
$$;
revoke execute on function public.atlas_request_accounting(text) from public, anon;
grant execute on function public.atlas_request_accounting(text) to authenticated;
