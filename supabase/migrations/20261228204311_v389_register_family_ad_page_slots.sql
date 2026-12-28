-- v389: register the new page ad slots so sponsors can book them. Until a campaign is booked they show SKOR-family ads.
-- Reverse: delete from public.commercial_placements p where p.placement_key in ('match_centre_list_inline','match_centre_rail','network_inline','clubs_directory_inline','predict_inline','fan_zone_inline','sports_hub_inline') and not exists (select 1 from public.commercial_campaign_placements c where c.placement_id = p.id);
insert into public.commercial_placements (placement_key,name,owner_type,owner_id,scope_type,format,surface,inventory_class,organizer_sellable,min_sponsorship_tier,desktop_width,desktop_height,mobile_width,mobile_height,max_file_mb,description) values
('match_centre_list_inline','Live Centre list sponsor','platform','skor','platform','banner','match_centre','platform_only',false,'associate',728,90,320,100,1,'Above the match list on the Live Centre.'),
('match_centre_rail','Live Centre right column','platform','skor','platform','rectangle','match_centre','platform_only',false,'associate',300,250,0,0,1,'Top of the Live Centre right column. Desktop only.'),
('network_inline','Live, results and athletes sponsor','platform','skor','platform','banner','network','platform_only',false,'associate',728,90,320,100,1,'Under the header on Live, Results, Athletes, Schedule, Rankings, Leaders, Trending, Opportunities and My SKOR.'),
('clubs_directory_inline','Club directory sponsor','platform','skor','platform','banner','clubs','platform_only',false,'associate',728,90,320,100,1,'Under the header on the club directory.'),
('predict_inline','Predict sponsor','platform','skor','platform','banner','predict','platform_only',false,'associate',728,90,320,100,1,'Under the header on SKOR Predict.'),
('fan_zone_inline','Fan Zone sponsor','platform','skor','platform','banner','fans','platform_only',false,'associate',728,90,320,100,1,'Under the header on the Fan Zone.'),
('sports_hub_inline','Sports hub sponsor','platform','skor','platform','banner','sports','platform_only',false,'associate',728,90,320,100,1,'Above Choose a sport on the sports hub.')
on conflict (placement_key) do nothing;
