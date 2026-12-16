# Release 373 · Event structured data for Google

Includes everything from v372.

## Google Search Console: Events structured data
Search Console reported three non-critical issues on skor.africa Events: missing "image", missing "description"
and missing "address" (in "location").
- Every Event / SportsEvent the site describes (match pages, tournament pages, the match block in news
  articles, competition links in reports) now always carries a description, an image and, when it has a
  location, an address. Values a page already has are kept; gaps are filled from the page's own description
  and share image, and the venue name is used as the address.
- Tournament pages use the tournament's city as the location when no venue is set.

## Also in this upload
- Cover photo for the 1xCup 2026 final story: /images/news/1xcup-2026-tonic-fc-champions.jpg.
