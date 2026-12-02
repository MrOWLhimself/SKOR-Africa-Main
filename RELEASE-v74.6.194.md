# v74.6.194 – Stats engine, rankings, paper analysis sheet entry

## Stats engine (applied in the database)
- Team stats and player match records now fill from every official event and every Match Desk analysis event:
  shots (on/off target, blocked, woodwork), corners, fouls, fouls won, offsides, saves, passes and accuracy,
  key passes, crosses, dribbles, tackles, interceptions, clearances, blocks, recoveries, pressures, ground and aerial
  duels, errors; possession from the Match Desk. The larger of official vs analysis count is used (no double counting).
- Player ratings recalculate after every match update; advanced rating rules apply when a match has analysis data.
- Rankings now count published results (no match had ever been formally verified, so all rankings were empty).
- Back-filled 372 completed matches: 1,653 ratings, 401 ranked players.

## Paper analysis sheet entry (Document Centre → Blank Analysis Capture Sheet → Enter sheet data)
Type each box from a completed sheet: metric (same order as the printed pages), team, shirt number, minute, Enter.
The uploaded sheet shows beside the form. Saving turns entries into analysis events linked to the uploaded document
(corners go to the official record); saving again replaces that sheet's entries. Rows with an unknown shirt number are
highlighted. Stats, ratings and rankings update within a minute.
Needs SQL `20261103090000_paper_sheet_entry.sql`.
