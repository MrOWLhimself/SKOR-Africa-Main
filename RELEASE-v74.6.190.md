# v74.6.190 – Club managers can remove registered competition players

- Remove now really removes: the app checks the database removed the player and shows the real reason otherwise
  (before, a blocked delete showed "removed" while the player stayed). Confirmation before removing.
- Remove button: always visible on phones (it only appeared on mouse hover), larger tap target.
- Team dashboard (My Teams): each registered player has a Remove button for the team manager and the club's manager.
- Squad limit: squads show "18 / 25" from the competition's limit (was a fixed "/ 25"), with a warning when over or under.
  Submitting a squad over the limit is blocked with "Remove N players before submitting".
- Approved squads stay locked; the message tells the club to ask the organiser to return the squad (organiser:
  Registrations → Return to club), after which players can be removed.
- Database (applied yesterday, `20261102130000`): the club's manager may edit the club's competition squad.
