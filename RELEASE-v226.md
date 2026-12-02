# Release v226 (app 74.6.207)

- PDFs print names typed with "fancy" Unicode letters. A FUOYE player's name was saved as 𝐎𝐋𝐔𝐅𝐄𝐌𝐈 𝐃𝐀𝐍𝐈𝐄𝐋 (mathematical bold letters). Phones display them, but the PDF font has no such characters, so the start list showed shirt 69 with no name. Every PDF now turns these into ordinary letters and drops emoji before printing.
- SQL supabase/migrations/20261104110000_normalize_fancy_names.sql cleans names when they are saved (players, squads, profiles, lineups, events, match records, teams) and fixes the existing rows, so the website shows ordinary text too.
