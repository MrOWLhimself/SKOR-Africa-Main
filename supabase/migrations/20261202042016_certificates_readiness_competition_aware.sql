-- certificates_readiness_competition_aware (already applied to the live database)
drop function if exists private.player_readiness(text);
do $$ declare src text;
begin
  src := pg_get_functiondef('public.skor_cert_issue(jsonb)'::regprocedure);
  src := replace(src, 'rd := private.player_readiness(c.profile_id);', 'rd := private.player_readiness(c.profile_id, v_t);');
  src := replace(src, '''Your certificate is ready'', ''Your '' || t.name || '' certificate is ready to download and share.'', ''/certificates''', '''Your certificate has arrived 🎁'', ''Your '' || t.name || '' certificate is boxed and waiting for you to open it.'', ''/certificates/'' || v_id');
  execute src;
  src := pg_get_functiondef('public.skor_cert_overview(text)'::regprocedure);
  src := replace(src, '''readiness'', private.player_readiness(c.profile_id)', '''readiness'', private.player_readiness(c.profile_id, p_tournament)');
  execute src;
  src := pg_get_functiondef('public.skor_cert_remind(text)'::regprocedure);
  src := replace(src, 'rd := private.player_readiness(r.profile_id);', 'rd := private.player_readiness(r.profile_id, p_tournament);');
  execute src;
end $$;

create or replace function public.skor_my_profile_checklist()
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('profile_id', pp.id, 'name', pp.full_name, 'slug', pp.public_slug, 'photo', pp.photo_url,
     'date_of_birth', sp.date_of_birth, 'gender', sp.gender, 'dob_locked', pp.verification_status = 'verified',
     'institution', pp.institution, 'department', pp.department, 'study_level', pp.study_level, 'state_of_origin', pp.state_of_origin,
     'readiness', private.player_readiness(pp.id, (select c.tournament_id from public.certificates c where c.profile_id = pp.id and c.status = 'awaiting_profile' order by c.issued_at desc limit 1)),
     'certificates', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'code', case when c.status = 'issued' then c.code end, 'status', c.status, 'kind', c.kind,
        'honour', c.honour, 'competition', c.competition_name, 'season', c.season_label, 'missing', c.missing, 'opened', c.opened_at is not null) order by c.issued_at desc)
        from public.certificates c where c.profile_id = pp.id and c.status in ('issued','awaiting_profile')), '[]'))), '[]')
  from public.player_profiles pp left join public.sport_people sp on sp.id = pp.sport_person_id
  where pp.user_id = auth.uid()::text and pp.public_slug not like '%-merged-%';
$$;

do $$ declare src text;
begin
  src := pg_get_functiondef('public.skor_update_my_identity(text,date,text)'::regprocedure);
  src := replace(src, 'return private.player_readiness(p_profile);', 'perform private.cert_release_for_profile(p_profile); return private.player_readiness(p_profile);');
  execute src;
end $$;;
