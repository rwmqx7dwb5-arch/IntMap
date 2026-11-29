-- Only explicitly attributed browser resource reads are observable. Older rows have unknown counts.
alter table public.atlas_turn_metrics
  add column observed_fetches integer check (observed_fetches >= 0),
  add column repeated_fetches integer check (repeated_fetches between 0 and observed_fetches),
  add column goal_outcome text check (goal_outcome in ('met', 'unmet', 'unobserved')),
  add column goal_evidence_count integer check (goal_evidence_count >= 0);
comment on column public.atlas_turn_metrics.observed_fetches is 'Attributed browser data requests from instrumented readers, including same-origin files, retries and failed attempts. A lower bound on total requests.';
comment on column public.atlas_turn_metrics.repeated_fetches is 'Additional observed reads of the same resource, method and byte range in the same observed request, including live continuations. A relay retry counts against the original resource.';
comment on column public.atlas_turn_metrics.goal_outcome is 'Result of the turn goal check, with met requiring positive evidence. NULL for old clients.';
comment on column public.atlas_turn_metrics.metrics_version is '1: original. 2: visible results and sources. 3: submission time and reconciled model calls. 4: observed resource requests and evidence-based goal outcome.';

create or replace function public.log_atlas_turn_metrics(p_turn text, p_row jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r jsonb := coalesce(p_row, '{}'::jsonb);
begin
  if v_user is null or coalesce(btrim(p_turn), '') = '' then return false; end if;
  insert into public.atlas_turn_metrics
    (user_id, turn_key, total_ms, first_useful_ms, model_calls, model_ms, tool_ms, cost_micros, cost_known, delegated_cost_micros, delegated_tasks,
     completion, stopped, ops_asked, ops_executed, ops_reused, ops_rejected, ops_unknown_tool, claims_total, claims_grounded,
     verify_program, verify_model, verify_unchecked, critical_tool, critical_ms,
     metrics_version, useful_shown, claims_cited, claims_evidenced, claims_backing, task_key, evidence_arrived_ms, evidence_used_ms, pending_delegation, provider_call_ids, delegated_model_tasks,
     observed_fetches, repeated_fetches, goal_outcome, goal_evidence_count)
  values
    (v_user, left(btrim(p_turn), 120),
     least(greatest(coalesce((r->>'total_ms')::numeric, 0), 0), 86400000)::integer,
     case when r->>'first_useful_ms' is null then null else least(greatest((r->>'first_useful_ms')::numeric, 0), 86400000)::integer end,
     least(greatest(coalesce((r->>'model_calls')::numeric, 0), 0), 100000)::integer,
     least(greatest(coalesce((r->>'model_ms')::numeric, 0), 0), 86400000)::integer,
     least(greatest(coalesce((r->>'tool_ms')::numeric, 0), 0), 86400000)::integer,
     least(greatest(coalesce((r->>'cost_micros')::numeric, 0), 0), 100000000000)::bigint,
     coalesce((r->>'cost_known')::boolean, false),
     least(greatest(coalesce((r->>'delegated_cost_micros')::numeric, 0), 0), 100000000000)::bigint,
     least(greatest(coalesce((r->>'delegated_tasks')::numeric, 0), 0), 100000)::integer,
     case when r->>'completion' in ('complete', 'partial') then r->>'completion' else 'none' end,
     left(coalesce(r->>'stopped', ''), 40),
     least(greatest(coalesce((r->>'ops_asked')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'ops_executed')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'ops_reused')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'ops_rejected')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'ops_unknown_tool')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'claims_total')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'claims_grounded')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'verify_program')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'verify_model')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'verify_unchecked')::numeric, 0), 0), 1000000)::integer,
     left(coalesce(r->>'critical_tool', ''), 80),
     least(greatest(coalesce((r->>'critical_ms')::numeric, 0), 0), 86400000)::integer,
     case when r ? 'goal_outcome' then 4 when r ? 'pending_delegation' then 3 when r ? 'useful_shown' then 2 else 1 end,
     coalesce((r->>'useful_shown')::boolean, false),
     least(greatest(coalesce((r->>'claims_cited')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'claims_evidenced')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'claims_backing')::numeric, 0), 0), 1000000)::integer,
     nullif(left(btrim(coalesce(r->>'task_key', '')), 120), ''),
     case when r->>'evidence_arrived_ms' is null then null else least(greatest((r->>'evidence_arrived_ms')::numeric, 0), 86400000)::integer end,
     case when r->>'evidence_used_ms' is null then null else least(greatest((r->>'evidence_used_ms')::numeric, 0), 86400000)::integer end,
     coalesce((r->>'pending_delegation')::boolean, false),
     array(select distinct id from jsonb_array_elements_text(coalesce(r->'provider_call_ids', '[]'::jsonb)) as call_ids(id)
            where id ~ '^[a-zA-Z0-9-]{1,80}$' limit 1000),
     least(greatest(coalesce((r->>'delegated_model_tasks')::numeric, 0), 0), 100000)::integer,
     (r->>'observed_fetches')::integer, (r->>'repeated_fetches')::integer,
     case when r->>'goal_outcome' in ('met', 'unmet', 'unobserved') then r->>'goal_outcome' end,
     (r->>'goal_evidence_count')::integer)
  on conflict (user_id, turn_key) do nothing;
  return true;
exception when others then
  return false;   -- best-effort: a record that cannot be written is never a failed answer
end;
$$;

-- Cost and observed work use the same ownership rule for attempts whose browser closed.
create function public.atlas_request_roots(p_user uuid, p_request text)
returns table(turn_key text) language sql stable set search_path = '' as $$
  select m.turn_key from public.atlas_turn_metrics m
      where m.user_id = p_user and (m.task_key = p_request or (m.task_key is null and m.turn_key = p_request))
    union
    select distinct j.root_key from public.ai_delegation_journal j
      where j.user_id = p_user
        and (j.request_key = p_request or (j.root_key = p_request and not exists
             (select 1 from public.ai_delegation_journal tagged where tagged.user_id = p_user
               and tagged.root_key = j.root_key and tagged.request_key is not null)))
        and not exists (select 1 from public.atlas_turn_metrics m where m.user_id = j.user_id and m.turn_key = j.root_key);
$$;
revoke execute on function public.atlas_request_roots(uuid,text) from public, anon, authenticated;

create or replace function public.atlas_request_cost(p_user uuid, p_request text)
returns table(cost bigint, traced boolean, attempts bigint, jobs bigint)
language sql stable set search_path = '' as $$
  with roots as (
    select * from public.atlas_request_roots(p_user, p_request)
  ), observations as (
    select c.cost, c.traced, false as job from roots r
      join public.atlas_turn_metrics m on m.user_id = p_user and m.turn_key = r.turn_key
      cross join lateral public.atlas_cost_observation(m) c
    union all
    select sum(j.cost_micros)::bigint, false, false from roots r
      join public.ai_delegation_journal j on j.user_id = p_user and j.root_key = r.turn_key
      where not exists (select 1 from public.atlas_turn_metrics m where m.user_id = p_user and m.turn_key = r.turn_key)
      group by r.turn_key
    union all
    select j.spent_micros,
           j.status not in ('queued','running') and j.unknown_cost_calls = 0 and j.unreconciled_micros = 0 and j.reserved_micros = 0, true
      from public.atlas_jobs j where j.user_id = p_user and j.request_key = p_request
  )
  select coalesce(sum(o.cost), 0)::bigint, coalesce(bool_and(o.traced is true), false),
         count(*) filter (where not job), count(*) filter (where job)
    from observations o;
$$;

-- Preserve request cost reconciliation (including server-only attempts and jobs) and its legacy response.
-- An absent observations object means that none of this request's attempts reported the new telemetry.
create or replace function public.atlas_request_accounting(p_request text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with roots as (
    select * from public.atlas_request_roots(auth.uid(), p_request)
  ), turns as (
    select m.* from public.atlas_turn_metrics m join roots r on r.turn_key = m.turn_key
     where m.user_id = auth.uid()
  ), journal as (
    select j.root_key, min(j.created_at) as started_at,
           count(*) filter (where j.child_key is null) as root_calls,
           count(*) filter (where j.child_key is not null) as child_calls
      from public.ai_delegation_journal j join roots r on r.turn_key = j.root_key
     where j.user_id = auth.uid()
     group by j.root_key
  ), attempts as (
    select t.*, j.root_key, j.root_calls, j.child_calls, coalesce(j.started_at, t.created_at) as started_at
      from turns t full join journal j on j.root_key = t.turn_key
  ), latest as (
    select goal_outcome from attempts order by started_at desc, id desc nulls first limit 1
  ), observations as (
    select count(*) filter (where observed_fetches is not null) as observed_attempts,
           sum(observed_fetches) as fetches, sum(repeated_fetches) as repeats,
           sum(greatest(coalesce(model_calls, 0), coalesce(root_calls, 0)) + coalesce(child_calls, 0)) as observed_model_calls,
           bool_or(metrics_version >= 4) as has_metrics
      from attempts
  )
  select jsonb_build_object('cost_micros', c.cost, 'cost_known', c.traced, 'attempts', c.attempts, 'jobs', c.jobs)
       || case when o.has_metrics then jsonb_build_object('observations', jsonb_build_object(
          'observed_attempts', o.observed_attempts, 'observed_fetches', o.fetches, 'repeated_fetches', o.repeats,
          'observed_model_calls', o.observed_model_calls,
          'goal_outcome', coalesce((select goal_outcome from latest), 'unobserved')))
          else '{}'::jsonb end
    from public.atlas_request_cost(auth.uid(), p_request) c cross join observations o;
$$;
