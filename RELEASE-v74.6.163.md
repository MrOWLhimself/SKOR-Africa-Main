# v74.6.163

Active tournament managers and their linked registration/season records were synchronized for the three requested clubs. Club emails now prefer active manager roles. The protected communications engine is deployed as version 16. Archived managers and club ownership were preserved. No further resends were requested by this repair.

Legacy /team-dashboard?team= email links open the selected entry in My Teams. New registration payloads use /my-teams?team=.

Football rules support approved return and permanent concussion substitutions. Both are off by default, require an approval reference and enter the immutable kickoff snapshot. One concussion substitution is allowed per side, separately from normal counts and opportunities. The opposing side receives its additional allowance. A concussion-replaced player cannot return, including shootouts. Ordinary substitutions cannot reuse the special allowance.

Goalkeeper changes record confirmation that the referee was informed. The private detail report reconstructs keeper intervals and accepted goals conceded during each interval. Returning players have minutes calculated across all entries/exits. A clock rounding defect that could subtract a minute immediately after a clock update is fixed.

The match centre, analyst console and Recorded Analysis Report document include calculated recorded-action summaries. Deleted observations and duplicate suspects are excluded. Missing categories remain unknown. These are partial, provisional observations and do not change public official scores, cards, ratings or awards. Expected-goal modelling and new career clean-sheet policies are outside this release.

Validated with rolled-back football fixtures for returns, limits, permanent concussion withdrawal, opponent allowances, goalkeeper changes/goal attribution, passing accuracy and unauthorized report access; existing v161 football checks; mobile controls at 320/390/1280 pixels; manager recipient and permission checks; PDF generation and visual inspection; production build checks. No special protocol was enabled on a real tournament.

Backend changes are live. Upload the contents of the Hostinger ZIP for the new controls and corrected legacy links. The included SQL deployment snapshot is already applied in production; do not rerun it there.

IFAB protocol references reviewed 22 October 2026:
https://www.theifab.com/laws/latest/additional-permanent-concussion-substitutions-protocol/
https://theifab.com/laws/latest/guidelines-for-return-substitutes/
