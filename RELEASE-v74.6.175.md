# v74.6.175 playoff draw configuration

Added group-specific random, highest-versus-lowest position, and manual rank pairing to Season management > Standings and awards > Competition rules. Previewed random pairings are saved rather than redrawn during render. Manual draw validation requires every eligible position exactly once. Existing competition formats are preserved when rules are saved.

FUOYE live configuration: Oye direct 1-2, playoffs 3-8; Ikole direct 1, playoffs 2-5; single-leg playoffs; eight quarterfinalists; three league matches per team. No draw method selected on behalf of the organizer. Automatic progression disabled for this custom format to avoid the old equal-qualifier rule.

Scope: this release configures and saves position-based draw plans. It does not yet resolve final standings into published playoff fixtures, automate quarterfinal progression, assign all campus rosters, or generate the three-opponent league schedule. Existing matches were not modified. These are remaining integration work, not completed features.

Validation: four playoff pairing tests, targeted lint and full production build passed. Hostinger deployment required for the editor.
