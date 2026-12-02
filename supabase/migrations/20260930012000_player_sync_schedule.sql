create table public.competition_player_sync_state(source_id uuid primary key references public.competition_sync_sources(id),directory_page int not null default 1,last_run_at timestamptz,last_result jsonb);
alter table public.competition_player_sync_state enable row level security;
grant all on public.competition_player_sync_state to service_role;
insert into public.competition_player_sync_state(source_id) select id from public.competition_sync_sources where id='15de7a2e-d346-41eb-b849-c6d67c6d4b75';
select cron.schedule('skor-1xcup-player-season-sync','*/5 * * * *',$job$
select net.http_post(url := (select decrypted_secret from vault.decrypted_secrets where name='skor_project_url') || '/functions/v1/skor-1xcup-player-sync-v1',headers:=jsonb_build_object('Content-Type','application/json','x-skor-cron-key',(select decrypted_secret from vault.decrypted_secrets where name='competition_sync_cron_key')),body:='{}'::jsonb,timeout_milliseconds:=50000);
$job$);
