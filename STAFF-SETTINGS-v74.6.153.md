# Competition staff settings v74.6.153

Fixed the competition settings crash caused by calling join on a permissions value that was not an array. Staff permission labels now safely handle arrays, serialized JSON, boolean maps, missing values and invalid legacy values. This normalization is for display only; authorization rules are unchanged.

Validation: seven targeted tests (including sponsor removal regression), ESLint, and staff panel render checks across seven permission formats passed. The full production build and 600-file asset integrity check passed.

All changes from v74.6.152 are included. Upload the Hostinger dist ZIP contents into public_html to publish. No database edits were needed.
