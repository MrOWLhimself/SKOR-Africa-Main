-- join_intake_claim_requires_matching_email (already applied to the live database)
-- Verifying an email only grants club ownership when that email is the club's registered manager/owner email.
do $$ declare src text;
begin
  src := pg_get_functiondef('public.claim_my_join_intakes()'::regprocedure);
  src := replace(src,
    'where id=r.club_id and (owner_user_id is null or owner_user_id=v_uid or lower(coalesce(manager_email,''''))=v_email);
        insert into public.club_roles(id,club_id,user_id,user_email,role,status,assigned_at)
        values(gen_random_uuid()::text,r.club_id,v_uid,v_email,''manager'',''active'',now()) on conflict do nothing;',
    'where id=r.club_id and (owner_user_id=v_uid or (owner_user_id is null and (lower(coalesce(manager_email,''''))=v_email or lower(coalesce(owner_email,''''))=v_email)));
        insert into public.club_roles(id,club_id,user_id,user_email,role,status,assigned_at)
        select gen_random_uuid()::text,r.club_id,v_uid,v_email,''manager'',''active'',now()
        where exists(select 1 from public.clubs c where c.id=r.club_id and (c.owner_user_id=v_uid or lower(coalesce(c.manager_email,''''))=v_email))
        on conflict do nothing;');
  if position('owner_email,'''''')' in src) = 0 and position('lower(coalesce(owner_email' in src) = 0 then raise exception 'patch did not apply'; end if;
  execute src;
end $$;;
