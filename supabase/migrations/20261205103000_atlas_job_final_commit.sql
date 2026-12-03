-- Atlas durable jobs: commit the terminal state against the live lease and request revision.

create or replace function public.atlas_job_checkpoint(p_job uuid, p_holder text, p_lease_seconds integer, p_live boolean)
returns table (ok boolean, action text, amends jsonb, version integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c   public.atlas_jobs_control;
  j   public.atlas_jobs;
  v_l integer := greatest(30, least(coalesce(p_lease_seconds, 150), 900));
  v_a jsonb;
begin
  select * into j from public.atlas_jobs x where x.id = p_job for update;
  if not found or j.lease_holder is distinct from left(p_holder, 80) or j.status <> 'running'
    or (p_live and (j.lease_until is null or j.lease_until <= clock_timestamp())) then
    return query select false, 'lost'::text, '[]'::jsonb, null::integer; return;
  end if;
  select * into c from public.atlas_jobs_control where id;
  select coalesce(jsonb_agg(e.data->>'note' order by e.id), '[]'::jsonb) into v_a from public.atlas_job_events e where e.job_id = p_job and e.kind = 'amend';
  if c is null or not c.enabled then
    return query select true, 'kill_switch'::text, v_a, j.amend_count; return;
  end if;
  if j.cancel_requested then return query select true, 'cancel'::text, v_a, j.amend_count; return; end if;
  update public.atlas_jobs x set lease_until = clock_timestamp() + make_interval(secs => v_l), updated_at = now() where x.id = p_job;
  return query select true, 'go'::text, v_a, j.amend_count;
end;
$$;
revoke execute on function public.atlas_job_checkpoint(uuid, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.atlas_job_checkpoint(uuid, text, integer, boolean) to service_role;

-- The shorter overload remains available to workers deployed before this migration.
create or replace function public.atlas_job_checkpoint(p_job uuid, p_holder text, p_lease_seconds integer)
returns table (ok boolean, action text, amends jsonb)
language sql
security definer
set search_path = ''
as $$
  select c.ok, c.action, c.amends from public.atlas_job_checkpoint(p_job, p_holder, p_lease_seconds, true) c;
$$;

-- Finish uses the same row lock as cancel, claim and amendments. Keep the candidate task
-- results even if a stop wins the race. A changed version requires a fresh task snapshot.
create or replace function public.atlas_job_finish(
  p_job uuid, p_holder text, p_status text, p_stop_reason text, p_result jsonb, p_error text, p_version integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.atlas_jobs;
  v_status text := p_status;
  v_reason text := coalesce(p_stop_reason, '');
begin
  if p_status is null or p_status not in ('done', 'partial', 'failed', 'cancelled') then return 'lost'; end if;
  select * into j from public.atlas_jobs x where x.id = p_job for update;
  if not found or j.status <> 'running' or j.lease_holder is distinct from left(p_holder, 80)
    or j.lease_until is null or j.lease_until <= clock_timestamp() then return 'lost'; end if;
  if p_version is not null and j.amend_count <> p_version then return 'changed'; end if;

  if not coalesce((select c.enabled from public.atlas_jobs_control c where c.id for share), false) then
    v_status := 'cancelled';
    v_reason := 'kill_switch';
  elsif j.cancel_requested then
    v_status := 'cancelled';
    v_reason := 'user';
  end if;
  if v_status = 'cancelled' then
    update public.atlas_job_tasks t set status = 'cancelled', ended_at = now()
      where t.job_id = p_job and t.status in ('queued', 'running');
  end if;
  update public.atlas_jobs x set status = v_status, stop_reason = left(v_reason, 40),
    result = coalesce(p_result, x.result), error = left(coalesce(p_error, ''), 400),
    lease_holder = null, lease_until = null, ended_at = now(), updated_at = now()
    where x.id = p_job;
  insert into public.atlas_job_events (job_id, user_id, kind, data) values
    (p_job, j.user_id, 'ended', jsonb_build_object('status', v_status, 'reason', v_reason, 'spentMicros', j.spent_micros));
  return 'finished';
end;
$$;
revoke execute on function public.atlas_job_finish(uuid, text, text, text, jsonb, text, integer) from public, anon, authenticated;
grant execute on function public.atlas_job_finish(uuid, text, text, text, jsonb, text, integer) to service_role;

create or replace function public.atlas_job_finish(p_job uuid, p_holder text, p_status text, p_stop_reason text, p_result jsonb, p_error text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select public.atlas_job_finish(p_job, p_holder, p_status, p_stop_reason, p_result, p_error, null) = 'finished';
$$;
