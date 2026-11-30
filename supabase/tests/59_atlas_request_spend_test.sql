begin;
select plan(23);

insert into auth.users(id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000e0001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','request-budget@example.test'),
  ('00000000-0000-0000-0000-0000000e0002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','request-budget-other@example.test');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000e0001","role":"authenticated"}',true);

select ok((select allowed from public.reserve_atlas_request_spend(auth.uid(),'request','attempt1','parent',30,100,350,900,false)), 'first foreground call holds 30');
select is((select reserved_micros from public.reserve_atlas_request_spend(auth.uid(),'request','attempt1','parent',30,100,350,900,false)), 30::bigint, 'retrying a reservation with the same hold does not count it twice');
select ok((select allowed from public.reserve_atlas_request_spend(auth.uid(),'request','attempt1','child',20,100,350,900,false)), 'a worker uses the same allowance');
create temp table request_job as select job_id from public.atlas_job_create(auth.uid(),'test-request-job','job','[{"id":"a","key":"a","contract":{}}]','request');
update public.atlas_jobs set status='running', lease_holder='runner' where id=(select job_id from request_job);
select is(public.atlas_job_reserve((select job_id from request_job),'runner',40,100), 'reserved', 'background job holds after the foreground and child');
select is((select scope from public.reserve_atlas_request_spend(auth.uid(),'request','attempt2','resume-denied',11,100,350,900,false)), 'request', 'manual continuation cannot reset the cap');
select ok(public.settle_atlas_request_spend(auth.uid(),'request','child',12), 'a late child can settle before the foreground call');
select ok(public.settle_atlas_request_spend(auth.uid(),'request','child',12), 'a duplicate settlement succeeds without charging again');
select ok((select allowed from public.reserve_atlas_request_spend(auth.uid(),'request','attempt2','resume-allowed',11,100,350,900,false)), 'the continuation can use released allowance');
select is(public.atlas_job_reserve((select job_id from request_job),'runner',8,100), 'request_cost', 'a concurrent continuation also reduces the job’s allowance');
select ok(public.atlas_job_settle((select job_id from request_job),'runner',40,null), 'unmetered job usage settles as uncertain');
select is((select reserved from public.atlas_request_allowance_used(auth.uid(),'request')), 81::bigint, 'an unknown job retains its allowance without recording a confirmed charge');

select allowed from public.reserve_atlas_request_spend(auth.uid(),'typed','typed','routing',6,100,350,900,true);
select public.settle_atlas_request_spend(auth.uid(),'typed','routing',6);
select is((select scope from public.reserve_atlas_request_spend(auth.uid(),'request','typed','typed-first',2,100,350,900,false)), 'request', 'a typed continuation carries its sizing cost into the existing allowance');
select is((select spent from public.atlas_request_allowance_used(auth.uid(),'request')), 18::bigint, 'sizing cost is added once to the original request');
select ok((select allowed from public.reserve_atlas_request_spend('00000000-0000-0000-0000-0000000e0002','request','a','other-account',100,100,350,900,false)), 'the same request key is a different account’s allowance');
select public.log_ai_delegation(
  p_user => auth.uid(), p_root => 'before-change', p_child => '', p_task => 'atlas_turn',
  p_outcome => 'ok', p_code => '', p_http => 200, p_model => 'model', p_latency_ms => 1,
  p_input => 1, p_output => 1, p_cost_micros => 60, p_web => false,
  p_cost_complete => true, p_call_id => 'old-call', p_request => 'before-change');
select is((select scope from public.reserve_atlas_request_spend(auth.uid(),'before-change','new-attempt','legacy-hold',41,100,350,900,false)), 'request', 'a request that started before deployment retains recorded spend');

select ok((select allowed from public.reserve_atlas_request_spend(auth.uid(),'repair','repair','interrupted',90,100,350,900,false)), 'a later request reserves 90');
update public.ai_turn_spend set active_at = now() - interval '1 day' where user_id = auth.uid() and root_key = 'interrupted';
select ok(not public.note_atlas_request_settlement(auth.uid(),'wrong-request','interrupted',10), 'a hold cannot be moved to another request');
select ok(public.note_atlas_request_settlement(auth.uid(),'repair','interrupted',10), 'save the known settlement before an interruption');
select ok(not public.note_atlas_request_settlement(auth.uid(),'repair','interrupted',11), 'a conflicting charge cannot replace the recorded amount');
select ok((select allowed from public.reserve_atlas_request_spend(auth.uid(),'repair','repair','next-call',20,100,350,900,false)), 'the next reservation reconciles the staged settlement before testing the cap');
select is((select spent from public.atlas_request_allowance_used(auth.uid(),'repair')), 10::bigint, 'the recorded charge is applied exactly once');
select ok(public.settle_atlas_request_spend(auth.uid(),'repair','interrupted',10), 'the interrupted caller can safely replay its settlement later');
select is((select spent from public.atlas_request_allowance_used(auth.uid(),'repair')), 10::bigint, 'replay does not add any spend');

select * from finish();
rollback;
