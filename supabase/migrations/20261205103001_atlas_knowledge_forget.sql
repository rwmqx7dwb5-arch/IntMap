-- Store the deletion version, without the deleted statement or sources.
create or replace function public.atlas_knowledge_guard_deletion()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  cutoff timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 1762));
  if new.payload @> '{"deleted":true}'::jsonb then
    if tg_op = 'UPDATE' and old.payload @> '{"deleted":true}'::jsonb and old.updated_at >= new.updated_at then
      return null;
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and old.payload @> '{"deleted":true}'::jsonb then
    return null;
  end if;
  select updated_at into cutoff from public.atlas_knowledge_claims
    where user_id = new.user_id and id = 'kn-forget-all' and payload @> '{"deleted":true}'::jsonb;
  if new.created_at <= cutoff or new.id = 'kn-forget-all' then
    return null;
  end if;
  return new;
end;
$$;
revoke all on function public.atlas_knowledge_guard_deletion() from public, anon, authenticated;

drop trigger if exists atlas_knowledge_a_guard_deletion on public.atlas_knowledge_claims;
create trigger atlas_knowledge_a_guard_deletion
before insert or update on public.atlas_knowledge_claims
for each row execute function public.atlas_knowledge_guard_deletion();

create or replace function public.atlas_knowledge_forget_all(p_before timestamptz)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  cutoff timestamptz;
begin
  if owner_id is null or p_before is null then
    raise exception 'knowledge-forget-needs-owner-and-version' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text, 1762));
  -- Remove the content in the same transaction that records the cutoff.
  delete from public.atlas_knowledge_claims
    where user_id = owner_id and id <> 'kn-forget-all' and created_at <= p_before;
  insert into public.atlas_knowledge_claims (user_id, id, created_at, updated_at, statement, payload)
    values (owner_id, 'kn-forget-all', p_before, p_before, 'Deleted', '{"deleted":true}'::jsonb)
    on conflict (user_id, id) do update set updated_at = excluded.updated_at
      where atlas_knowledge_claims.updated_at < excluded.updated_at;
end;
$$;
revoke all on function public.atlas_knowledge_forget_all(timestamptz) from public, anon;
grant execute on function public.atlas_knowledge_forget_all(timestamptz) to authenticated;

update public.account_data_catalog
  set retention_en = 'Claims stay until you forget them, delete the account copy, or delete your account. Forgetting removes the content and keeps a deletion record so another device cannot restore it.',
      retention_jp = '主張を削除するか、アカウント上のコピーまたはアカウントを削除するまで保持します。主張を削除したときは本文と出典を除き、別の端末から復元されないよう削除記録を残します。'
  where tbl = 'atlas_knowledge_claims';
