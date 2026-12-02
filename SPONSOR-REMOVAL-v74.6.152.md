# Sponsor removal v74.6.152

Sponsor removal now checks the record after a delete request, including when its response is lost. A successful toast appears only after the record is confirmed absent. Failed or uncertain outcomes display an inline message and refresh button. Refresh is required before another removal attempt. Deletion is never retried automatically. Sponsor list loading and read failures are explicit.

This release retains the organizer workspace, mobile overlay, competition advertising and player registration changes from v74.6.151. It does not change sponsor data or resolve the underlying network connection interruption.

Validation: four targeted unit tests, ESLint and the full production build with asset integrity checks passed. No production sponsor was deleted during validation.

Upload the contents of the Hostinger dist ZIP into public_html. The source ZIP is for development.
