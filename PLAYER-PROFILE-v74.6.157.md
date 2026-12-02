# Player profile hotfix v74.6.157

Fixed the PlayerProfile administrator view crashing with `ReferenceError: ShieldCheck is not defined`. The public-profile button now imports its icon from lucide-react.

Added PlayerProfile.jsx to the existing public-page build audit with no-undef enforcement. The player profile page and all player components pass that check.

Upload the contents of the Hostinger dist ZIP to the site's web root. This frontend hotfix needs no database migration and retains the changes from v74.6.156.
