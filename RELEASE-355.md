# Release 355: Newsroom as an international sports desk, reports in the news

Version 74.6.355, 14 December 2026. Builds on release 354 (upload 355 instead; it contains 354 and 353).

## Database (live already, no upload needed)
- `20261214220000_newsroom_report_links.sql`:
  - `blog_posts.report_id` links a story to an official report (`report_documents`).
  - The story editor (`newsroom_save_post`) accepts `report_id`.
  - When an organiser publishes a report, `skor_report_save` links the newsroom story already written about it
    (same competition, tagged "Technical report", not yet linked), or opens a draft story for the newsroom desk.
- Two draft stories written from the reports, ready for an editor to review and publish:
  - "Kakawa FC's title in numbers: what the DSL Season 2 technical report shows"
  - "Defence won it: inside the IHFL 6.0 technical report"
  Both link to their PDF automatically once the organisers publish the reports in the Organiser Hub.

## Newsroom
- Navigation lists only sections that hold stories (no more links to empty Interviews or Women's sport pages),
  plus Reports and the new Archive.
- Masthead shows the real record: stories published and matches on the record.
- Front page: Latest column with times, Official reports strip, Most read (last 30 days, numbered),
  each story appears once, and a picture already used higher on the page is replaced by a section cover
  (no more rows of the same poster). Stories without a picture get a designed section cover instead of a grey box.
- Full publication footer: sections, editorial standards, corrections, newsroom team, report an error,
  write for SKOR, explore links, advertise, contact, privacy, terms, copyright.
- New story archive at `/newsroom/archive` and `/newsroom/archive/YYYY-MM`: every published story by month and day.
- Competition news hubs show that competition's official reports.
- Publisher schema on newsroom pages: NewsMediaOrganization with publishing principles, corrections, ethics,
  masthead and feedback policies.

## Stories
- A story with a linked report ends with the report's cover card: Read the report and Download PDF.
  Report cards in lists carry a "Report" label.
- Story editor: new "Official report" field.
