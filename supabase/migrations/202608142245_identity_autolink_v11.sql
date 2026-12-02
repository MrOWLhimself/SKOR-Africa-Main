-- Automatic cross-sport canonical identity linking.
create or replace function public.resolve_or_create_sport_organization(p_name text,p_short_name text default null,p_type text default 'club',p_city text default null,p_state text default null,p_logo_url text default null)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare x uuid;
begin
 if coalesce(trim(p_name),'')='' then raise exception 'Organization name required'; end if;
 select id into x from public.sport_organizations where merged_into_id is null and lower(name)=lower(trim(p_name)) and organization_type=coalesce(nullif(p_type,''),'club') and lower(coalesce(city,''))=lower(coalesce(p_city,'')) limit 1;
 if x is null then
  insert into public.sport_organizations(name,short_name,organization_type,city,state,logo_url) values(trim(p_name),p_short_name,coalesce(nullif(p_type,''),'club'),p_city,p_state,p_logo_url) returning id into x;
 else
  update public.sport_organizations set short_name=coalesce(p_short_name,short_name),state=coalesce(p_state,state),logo_url=coalesce(p_logo_url,logo_url),updated_at=now() where id=x;
 end if;
 return x;
end $$;
grant execute on function public.resolve_or_create_sport_organization(text,text,text,text,text,text) to authenticated,service_role;

create or replace function public.autolink_player_profile_identity() returns trigger language plpgsql security definer set search_path=public,private as $$
begin
 if new.sport_person_id is null then new.sport_person_id:=public.resolve_or_create_sport_person(new.full_name,null,null,new.user_id,new.photo_url,null,null); end if;
 return new;
end $$;
drop trigger if exists trg_player_profile_identity on public.player_profiles;
create trigger trg_player_profile_identity before insert or update of full_name,user_id,photo_url on public.player_profiles for each row execute function public.autolink_player_profile_identity();

create or replace function public.autolink_game_athlete_identity() returns trigger language plpgsql security definer set search_path=public,private as $$
begin
 if new.sport_person_id is null then new.sport_person_id:=public.resolve_or_create_sport_person(new.full_name,new.email,new.phone,null,new.photo_url,new.date_of_birth,new.gender); end if;
 return new;
end $$;
drop trigger if exists trg_game_athlete_identity on public.game_athletes;
create trigger trg_game_athlete_identity before insert or update of full_name,email,phone,photo_url,date_of_birth,gender on public.game_athletes for each row execute function public.autolink_game_athlete_identity();

create or replace function public.autolink_club_identity() returns trigger language plpgsql security definer set search_path=public,private as $$
begin
 if new.sport_organization_id is null then new.sport_organization_id:=public.resolve_or_create_sport_organization(new.name,null,'club',new.city,new.state,new.logo_url); end if;
 return new;
end $$;
drop trigger if exists trg_club_identity on public.clubs;
create trigger trg_club_identity before insert or update of name,city,state,logo_url on public.clubs for each row execute function public.autolink_club_identity();

create or replace function public.autolink_game_institution_identity() returns trigger language plpgsql security definer set search_path=public,private as $$
begin
 if new.sport_organization_id is null then new.sport_organization_id:=public.resolve_or_create_sport_organization(new.name,new.short_name,coalesce(new.institution_type,'institution'),new.city,new.state,new.logo_url); end if;
 return new;
end $$;
drop trigger if exists trg_game_institution_identity on public.game_institutions;
create trigger trg_game_institution_identity before insert or update of name,short_name,institution_type,city,state,logo_url on public.game_institutions for each row execute function public.autolink_game_institution_identity();
