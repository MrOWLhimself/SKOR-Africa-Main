# v264: player contact privacy

Clubs register players with email and WhatsApp so SKOR can link each registration to a player profile.
Until now those details could be read by anyone through the API (team_players, tournament_players, player_profiles.whatsapp,
sport_people, players). The public player page also had a WhatsApp "Contact" button.

Who sees player contacts now:
- Club that registered the player (club staff, team manager): full email and WhatsApp.
- SKOR admins: full.
- Competition organiser: masked (080•••••123, jo•••@gmail.com) and "contact on file".
- The player: their own.
- Public, other clubs, scouts, other signed-in users: nothing.

App changes:
- One guard in the Supabase client: "*" on player tables becomes the readable column list; hidden columns are dropped.
- Club edit dialog, team dashboard, organiser player search and admin lists load contacts from skor_player_contacts.
- "My registrations" (Dashboard, My Teams) uses skor_my_competition_entries instead of reading by email.
- Public player page: WhatsApp Contact button removed; WhatsApp removed from public social links.
- Profile editor and registration forms prefill the player's own WhatsApp privately.

Database (two parts):
- 20261118090000_player_contact_functions.sql: contact functions, masking, squad contact copied on the server when a
  squad player is entered into a competition, market values view no longer references contacts. Safe any time.
- 20261118100000_player_contact_column_lock.sql: locks the columns. APPLY ONLY AFTER v264 is uploaded.

Not changed yet: club/organiser/follower emails (clubs.owner_email, teams.manager_email, tournament_followers emails).
