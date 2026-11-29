-- Publish the current GIS output and its resumable transcript under the same lease.
create or replace function public.atlas_job_task_progress(p_job uuid, p_holder text, p_task text, p_progress jsonb, p_yield boolean default false)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.atlas_job_tasks t
     set progress = p_progress - 'published',
         result = case when p_progress ? 'published' then nullif(p_progress->'published', 'null'::jsonb) else t.result end,
         status = case when p_yield then 'queued' else t.status end,
         started_at = case when p_yield then null else t.started_at end
   where t.job_id = p_job and t.task_id = p_task and t.status = 'running'
     and exists (select 1 from public.atlas_jobs x where x.id = p_job and x.lease_holder = left(p_holder, 80) and x.status = 'running');
  return found;
end;
$$;
-- Preserve versioned checkpoints on manual retry. The runner compares input and contract versions.
create or replace function public.atlas_job_resume(p_job uuid, p_only text[] default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare j public.atlas_jobs; c public.atlas_jobs_control; v_has boolean; v_reset integer;
begin
  select * into j from public.atlas_jobs x where x.id = p_job and x.user_id = (select auth.uid()) for update;
  if not found then return 'not_found'; end if;
  if j.status in ('queued', 'running') then return 'running'; end if;
  select * into c from public.atlas_jobs_control limit 1;
  v_has := found;
  if v_has and not c.enabled then return 'disabled'; end if;
  update public.atlas_job_tasks t set status = 'queued', code = '', result = case when t.result->>'intermediate' = 'true' and t.progress->>'conditionsVersion' = j.amend_count::text then t.result end,
         progress = case when t.progress ? 'scope' then t.progress end, started_at = null, ended_at = null
   where t.job_id = p_job and t.status in ('failed', 'refused', 'cancelled')
     and (p_only is null or coalesce(array_length(p_only, 1), 0) = 0 or t.task_id = any (p_only));
  get diagnostics v_reset = row_count;
  if v_reset = 0 then return 'nothing_to_resume'; end if;
  update public.atlas_jobs x set status = 'queued', stop_reason = '', cancel_requested = false, error = '', result = null, ended_at = null,
         lease_holder = null, lease_until = null, reserved_micros = 0, updated_at = now(),
         tasks_done = (select count(*) from public.atlas_job_tasks t where t.job_id = p_job and t.status in ('done', 'partial'))
   where x.id = p_job;
  insert into public.atlas_job_events (job_id, user_id, kind, data) values (p_job, j.user_id, 'resume', jsonb_build_object('tasks', v_reset, 'only', coalesce(p_only, '{}')));
  return 'queued';
end;
$$;
