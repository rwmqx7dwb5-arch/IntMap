begin;
select plan(12);

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000c0001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pgtap-final-commit@example.test');

create temp table finish_job as select * from public.atlas_job_create(
  '00000000-0000-0000-0000-0000000c0001', 'final-commit-1', 'final commit',
  '[{"id":"ready","key":"ready","contract":{"goal":"first"},"deps":[]},{"id":"open","key":"open","contract":{"goal":"second"},"deps":[]}]'::jsonb);
grant select on finish_job to public;

select is((select count(*)::int from public.atlas_job_claim('original', 60, (select job_id from finish_job))), 1, 'claim the job');
select is((select version from public.atlas_job_checkpoint((select job_id from finish_job), 'original', 60, true)), 0, 'checkpoint reads the amendment revision');
select is(public.atlas_job_task_start((select job_id from finish_job), 'original', 'ready'), true, 'first task starts');
select is(public.atlas_job_task_finish((select job_id from finish_job), 'original', 'ready', 'done', '', '{"summary":"saved result"}', 0, 0), true, 'first task has persisted evidence');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c0001","role":"authenticated"}', true);
select is(public.atlas_job_amend((select job_id from finish_job), 'change conditions', '{}'), 1, 'amend after the previous checkpoint');
reset role;

select is(public.atlas_job_finish((select job_id from finish_job), 'original', 'done', '', '{}', '', 0), 'changed', 'old revision cannot publish a final snapshot');
select is(public.atlas_job_finish((select job_id from finish_job), 'wrong-holder', 'done', '', '{}', '', 1), 'lost', 'different holder cannot publish');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c0001","role":"authenticated"}', true);
select is(public.atlas_job_cancel((select job_id from finish_job)), 'cancelling', 'stop after the last checkpoint');
reset role;

select is(public.atlas_job_finish((select job_id from finish_job), 'original', 'done', '', '{"summary":"saved result"}', '', 1), 'finished', 'the job finishes and the database honours the committed stop');
select is((select status || ':' || stop_reason || ':' || (result->>'summary') from public.atlas_jobs where id = (select job_id from finish_job)),
  'cancelled:user:saved result', 'no done state and the completed material is retained');
select is((select string_agg(status, ',' order by task_id) from public.atlas_job_tasks where job_id = (select job_id from finish_job)),
  'cancelled,done', 'only the open task is cancelled');

update public.atlas_jobs set status = 'running', cancel_requested = false, lease_holder = 'expired', lease_until = clock_timestamp() - interval '1 second'
  where id = (select job_id from finish_job);
select is(public.atlas_job_finish((select job_id from finish_job), 'expired', 'done', '', '{}', '', 1), 'lost', 'an expired holder cannot finish before another claim');

select * from finish();
rollback;