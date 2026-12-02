insert into public.seasons(id,competition_id,name,status,start_date,end_date,champion_team_name,tournament_id,year,tournament_type,max_teams)
values
('npfl-2025-26-season','npfl','NPFL 2025/26','Completed','2025-08-01','2026-05-24','Rangers International FC','npfl-2025-26',2025,'league',20),
('npfl-2024-25-season','npfl','NPFL 2024/25','Completed','2024-08-01','2025-05-31','Remo Stars FC','npfl-2024-25',2024,'league',20),
('npfl-2023-24-season','npfl','NPFL 2023/24','Completed','2023-08-01','2024-06-23','Rangers International FC','npfl-2023-24',2023,'league',20),
('npfl-2022-23-season','npfl','NPFL 2022/23','Completed','2022-08-01','2023-06-11','Enyimba FC','npfl-2022-23',2022,'league',20)
on conflict (id) do update set champion_team_name=excluded.champion_team_name,status=excluded.status,competition_id=excluded.competition_id,tournament_id=excluded.tournament_id;
