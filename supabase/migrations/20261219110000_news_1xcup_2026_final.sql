-- SKOR News: 1xCup 2026 final and awards (house story, SKOR Africa Newsroom).
-- Inserted as a Draft; it is published by a later step once its cover photo is live at
-- https://skor.africa/images/news/1xcup-2026-tonic-fc-champions.jpg.
-- Social: Instagram off for this story, Facebook on (editor's choice).
-- Rollback: delete from public.social_post_options where post_id = (select id from public.blog_posts where slug = 'tonic-fc-win-1xcup-2026');
--           delete from public.blog_posts where slug = 'tonic-fc-win-1xcup-2026' and lower(status) = 'draft';
do $mig$
declare v_id text;
begin
  if exists (select 1 from public.blog_posts where slug = 'tonic-fc-win-1xcup-2026') then
    raise exception 'A story with this web address already exists';
  end if;
  insert into public.blog_posts (title, slug, subtitle, excerpt, content, cover_image, cover_image_url, cover_image_alt, cover_image_credit,
    category, newsroom_section, status, tags, author, author_name, author_slug, seo_title, seo_description, seo_keywords, reading_time,
    source_type, source_name, competition_id, tournament_id)
  values ($s$Debutants Tonic FC beat Young Strikers on penalties to win 1xCup 2026$s$, 'tonic-fc-win-1xcup-2026', $s$A goalless final at the Inspire Sports Arena in Oshodi went to a 4-2 shootout. Tonic FC take the ₦10 million prize; Young Strikers win four of the six individual awards.$s$, $s$A goalless final at the Inspire Sports Arena in Oshodi went to a 4-2 shootout. Tonic FC take the ₦10 million prize; Young Strikers win four of the six individual awards.$s$, $s$<p>Tonic FC are the 2026 1xCup champions at the first attempt. The Ikorodu side held Young Strikers FC to a goalless draw in the final at the Inspire Sports Arena, Cappa, Oshodi, on October 31, then won the shootout 4-2. Abdulahi Jamiu scored the fourth Tonic penalty to settle it.</p><p>The win is worth ₦10 million. Young Strikers, the Lagos Island club that has played in all four editions of the tournament and reached the semi-finals in 2023, take ₦5 million as runners-up.</p><p>JP Young Stars FC finished third. Their play-off with Collins Edwin SC ended 2-2 and they won the shootout 4-2 to collect ₦3 million.</p><h2>Young Strikers own the awards</h2><p>Losing the final did not stop Young Strikers from dominating the individual honours:</p><ul><li>MVP of the Tournament: Lawal Muiz (Young Strikers FC)</li><li>Golden Boot: Ezeji Ikenna (Ighalo FA)</li><li>Golden Glove: Afeez Shittu (Young Strikers FC)</li><li>Best Coach: Waheed Kosoko (Young Strikers FC)</li><li>Goal of the Tournament: Agboluaje Fawaz (Inspire SA)</li><li>Save of the Season: Afeez Shittu (Young Strikers FC)</li></ul><p>Ezeji Ikenna had nine goals and two assists from seven matches by the time Ighalo FA went out. Lawal Muiz and Collins Edwin SC forward Obiora Sunny were both on six goals with games still to play, but neither caught him. Lawal Muiz instead takes the MVP award after leading Young Strikers all the way to the final.</p><p>Young Strikers goalkeeper Afeez Shittu leaves with two awards, the Golden Glove, which carries a ₦250,000 cash prize, and Save of the Season. Waheed Kosoko, who guided Young Strikers to the final, is named Best Coach. The remaining award, Goal of the Tournament, goes to Inspire SA midfielder Agboluaje Fawaz.</p><h2>The tournament</h2><p>This was the fourth edition of the 1xCup, organised by 1xBet Nigeria. About 100 teams from the five divisions of Lagos entered qualifying over a little more than three months, and 24 reached the group stage. The total prize fund was ₦20 million.</p><p>Former Super Eagles striker Odion Ighalo and Lagos State Sports Commission Director-General Lekan Fatodu were among the guests on final day. Ighalo used the occasion to call for greater investment in grassroots football.</p><p><em>Sources: the 1xCup 2026 official awards list, and reporting by ThisDay, Complete Sports, OwnGoal Nigeria, P.M. News and allAfrica. Photo: 1xCup.</em></p>$s$,
    'https://skor.africa/images/news/1xcup-2026-tonic-fc-champions.jpg', 'https://skor.africa/images/news/1xcup-2026-tonic-fc-champions.jpg',
    'Tonic FC players celebrate with medals and the 1xCup 2026 winners'' cheque for ten million naira in Lagos', '1xCup',
    'News', 'Grassroots', 'Draft', array['1xCup', '1xCup 2026', 'Tonic FC', 'Young Strikers FC', 'Lagos football', 'Grassroots football'],
    'SKOR Africa Newsroom', 'SKOR Africa Newsroom', 'skor-africa-newsroom', $s$Tonic FC beat Young Strikers on penalties to win 1xCup 2026$s$, $s$Debutants Tonic FC beat Young Strikers 4-2 on penalties to win the 2026 1xCup and ₦10m in Lagos. Lawal Muiz is MVP, Ezeji Ikenna wins the Golden Boot.$s$,
    '1xCup 2026, Tonic FC, Young Strikers FC, 1xCup final, Lawal Muiz, Ezeji Ikenna, Afeez Shittu, Lagos grassroots football',
    2, 'editorial_analysis', '1xCup 2026 official awards list; ThisDay, Complete Sports, OwnGoal Nigeria, P.M. News, allAfrica',
    '1xcup-competition', '1xcup-2026-tournament')
  returning id into v_id;
  insert into public.social_post_options (post_id, options)
  values (v_id, '{"instagram":{"mode":"off"},"facebook":{"mode":"on"}}'::jsonb);
end $mig$;
