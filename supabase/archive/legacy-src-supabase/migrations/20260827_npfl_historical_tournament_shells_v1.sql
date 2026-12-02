insert into public.tournaments(id,competition_id,season_id,name,slug,sport,status,tournament_type,start_date,end_date,description,is_public,max_teams,victory_points,draw_points,defeat_points)
values
('npfl-2025-26','npfl','npfl-2025-26-season','NPFL 2025/26','npfl-2025-26','Football','Completed','league','2025-08-01','2026-05-24','Historical NPFL season archive shell.',true,20,3,1,0),
('npfl-2024-25','npfl','npfl-2024-25-season','NPFL 2024/25','npfl-2024-25','Football','Completed','league','2024-08-01','2025-05-31','Historical NPFL season archive shell.',true,20,3,1,0),
('npfl-2023-24','npfl','npfl-2023-24-season','NPFL 2023/24','npfl-2023-24','Football','Completed','league','2023-08-01','2024-06-23','Historical NPFL season archive shell.',true,20,3,1,0),
('npfl-2022-23','npfl','npfl-2022-23-season','NPFL 2022/23','npfl-2022-23','Football','Completed','league','2022-08-01','2023-06-11','Historical NPFL season archive shell.',true,20,3,1,0)
on conflict (id) do update set competition_id=excluded.competition_id,season_id=excluded.season_id,name=excluded.name,status=excluded.status,start_date=excluded.start_date,end_date=excluded.end_date,is_public=true;
