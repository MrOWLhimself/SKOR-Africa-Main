# v74.6.162

Fix tournament settings saves when optional start or end dates are blank. The shared tournament write client converts empty or whitespace-only date strings to null, preserves valid dates and leaves omitted fields untouched.

Confirmed the reported Inter Hostel Football League Season 6 failure in server logs: invalid input syntax for type date. Tested date normalization and a database update in a rolled-back transaction. The production build and its required checks passed. No production tournament settings were changed.

Deploy the contents of the Hostinger dist archive to the web root, replacing matching files. No database migration is required.
