alter table private.communication_jobs add column if not exists claimed_at timestamptz;
create or replace function public.claim_communication_jobs(p_secret text,p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_jobs jsonb;
begin
  if p_secret is null or p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name='skor_communication_worker_key')
    then raise exception 'Worker authentication required'; end if;
  with claimed as (
    select j.id from private.communication_jobs j where
      (j.status in ('pending','failed') and j.due_at<=now() or j.status='processing' and j.claimed_at<now()-interval '10 minutes')
      and j.attempts<5
    order by j.due_at,j.created_at for update skip locked limit least(greatest(p_limit,1),50)
  ), updated as (update private.communication_jobs j set status='processing',attempts=j.attempts+1,claimed_at=now()
    from claimed where j.id=claimed.id returning j.id,j.recipient_email,j.subject,j.body)
    select coalesce(jsonb_agg(to_jsonb(updated)),'[]'::jsonb) into v_jobs from updated;
  return v_jobs;
end $$;
revoke all on function public.claim_communication_jobs(text,integer) from public,anon,authenticated;
grant execute on function public.claim_communication_jobs(text,integer) to service_role;
