// Editorial standards for the SKOR Africa Newsroom.
// Used by the /editorial-policy page and, through scripts/build-sport-pages.mjs, by the
// crawler page (public/seo-render.php reads public/editorial-policy.json).

export const EDITORIAL_UPDATED = "14 December 2026";
export const NEWSROOM_EMAIL = "skorafrica.app@gmail.com";

export const EDITORIAL_INTRO =
  "The SKOR Africa Newsroom reports on African grassroots, school, university and community sport: match reports, results, player stories, transfers and features. This page explains who publishes it, how stories are made and checked, and how to ask for a correction.";

export const EDITORIAL_SECTIONS = [
  {
    id: "who-we-are",
    heading: "Who we are",
    paragraphs: [
      "The SKOR Africa Newsroom is published by SKOR Africa, the multi-sport competition and sports data platform at skor.africa. It covers the competitions that run on SKOR and the wider grassroots game around them, including campus leagues, inter-hostel and departmental tournaments, youth academies, community leagues and multi-sport Games.",
      "Stories written by a reporter carry that reporter's name and link to their profile. Match reports and data stories built from official match records are published under the SKOR Africa Newsroom byline.",
    ],
  },
  {
    id: "how-stories-are-made",
    heading: "How stories are made",
    paragraphs: [
      "Scores, scorers, cards, lineups, tables and player statistics come from the official match record. Organisers register clubs and players and approve squads, and match officials record each game on the SKOR Match Desk. A report is built from that record once the organiser has confirmed the result.",
      "Some match reports and data stories are drafted with automated tools, including AI writing tools, working only from the official match record and information the competition has published. These stories appear under the SKOR Africa Newsroom byline, never under a reporter's name.",
    ],
  },
  {
    id: "accuracy",
    heading: "Accuracy and sources",
    list: [
      "Names, scores and statistics are checked against the competition's official record on SKOR before publication.",
      "Quotes are attributed to the person who said them. We do not invent quotes or publish anonymous claims as fact.",
      "When a match record is later corrected by the organiser, the related story is updated to match.",
    ],
  },
  {
    id: "independence",
    heading: "Independence",
    paragraphs: [
      "Competition organisers, clubs, sponsors and partners do not approve or edit our stories before publication. Partner presence on a competition, such as a presenting sponsor for Team of the Week, does not change how that competition is reported.",
      "Paid or sponsored content is labelled as such on the story.",
    ],
  },
  {
    id: "corrections",
    heading: "Corrections",
    paragraphs: [
      "If something in a story is wrong, tell us through the Report an Error page, the contact form or by email. Include the story link and what needs fixing.",
      "We fix factual errors as soon as they are confirmed. When a correction changes the meaning of a story, such as a wrong score, scorer, name or result, a correction note with the date appears at the top of the story. Spelling and formatting fixes are made without a note.",
      "A story shows an \"Updated\" date only when its content has been changed.",
    ],
  },
  {
    id: "contact",
    heading: "Contact the newsroom",
    paragraphs: [
      `Story tips, corrections and media enquiries: ${NEWSROOM_EMAIL}, or the contact form at skor.africa/contact.`,
    ],
  },
];
