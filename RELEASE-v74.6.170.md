# v74.6.170

Staff assignment sends invited_by instead of the nonexistent created_by_email field. Verified authenticated insertion inside a rolled-back transaction.

Operator clock writes canonical period values. Kickoff does not attempt to change duration after an existing kickoff. Period normalization unit test and full production build passed.

Pending: NOT-APPLIED-period-label-compatibility-v170.sql is a proposed production function correction, rejected by automatic approval review. It has NOT been applied. Existing noncanonical period values can still block half-time.

Kickoff rejection reproduced for an unprepared Freshers Cup fixture: strict lineup rules require 7 to 11 starters per team, one starting goalkeeper and no duplicate shirt numbers. No rules were disabled.

The Inter Hostel competition ID incorrectly queried as a tournament remains a separate routing issue; no fix claimed in this release.
