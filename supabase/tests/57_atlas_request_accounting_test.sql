begin;
select no_plan();

insert into auth.users(id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000c0001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','request-accounting@example.test');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000c0001","role":"authenticated"}',true);
select public.log_atlas_turn_metrics('attempt1','{"pending_delegation":false,"model_calls":1,"provider_call_ids":["call1"],"task_key":"attempt1","cost_micros":100}');
select public.log_atlas_turn_metrics('attempt2','{"pending_delegation":false,"model_calls":1,"provider_call_ids":["call2"],"task_key":"attempt1","cost_micros":30}');
select public.log_ai_delegation(auth.uid(), 'attempt1', '', 'atlas_turn','ok','',200,'model',1,1,1,100,false,0,0,true,'call1');
select public.log_ai_delegation(auth.uid(), 'attempt2', '', 'atlas_verify','ok','',200,'model',1,1,1,30,false,0,0,true,'call2','attempt1');
select public.log_ai_delegation(auth.uid(), 'attempt2', 'child', 'atlas_delegate','ok','',200,'model',1,1,1,7,false,0,0,true,'worker','attempt1');
create temp table new_job as select * from public.atlas_job_create(auth.uid(),'idem','shared request','[{"id":"a","key":"a","contract":{}}]', 'attempt1');
select is((select created from public.atlas_job_create(auth.uid(),'idem','replayed job','[{"id":"a","key":"a","contract":{}}]', 'another')),false,'idempotent creation retains original ownership');
update public.atlas_jobs set status='done', spent_micros=42 where id=(select job_id from new_job);
select is(public.atlas_request_accounting('attempt1'), '{"cost_micros":179,"cost_known":true,"attempts":2,"jobs":1}'::jsonb,'worker, verifier, both attempts and completed job counted once');
update public.atlas_jobs set unknown_cost_calls=1 where id=(select job_id from new_job);
select is(public.atlas_request_accounting('attempt1')->'cost_known','false'::jsonb,'unknown job usage turns the cumulative cost into a floor');
select public.log_ai_delegation(auth.uid(), 'tab-closed', '', 'vision_read','ok','',200,'model',1,1,1,20,false,0,0,true,'vision','attempt1');
select is(public.atlas_request_accounting('attempt1'), '{"cost_micros":199,"cost_known":false,"attempts":3,"jobs":1}'::jsonb,'closed browser still contributes its server-observed cost');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000c0002","role":"authenticated"}',true);
select is(public.atlas_request_accounting('attempt1')->'attempts','0'::jsonb,'another account cannot read the request');
select * from finish();
rollback;
