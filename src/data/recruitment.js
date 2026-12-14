// Copy for /write-for-skor and /campus-reps. Also published for the crawler pages
// (scripts/build-sport-pages.mjs writes public/recruitment.json for public/seo-render.php).

export const WRITE_FOR_SKOR = {
  path: "/write-for-skor",
  title: "Write for SKOR Africa",
  metaTitle: "Write for SKOR Africa | Sports writers and campus journalists wanted",
  description: "Report on African grassroots, school, university and community sport under your own name. Apply to write for the SKOR Africa Newsroom.",
  eyebrow: "SKOR AFRICA NEWSROOM",
  intro: "We are looking for sports writers, student journalists and local reporters who follow grassroots sport closely. Write match reports, previews, player features and interviews, published under your own name on the SKOR Africa Newsroom.",
  sections: [
    {
      heading: "What we publish",
      list: [
        "Match reports, previews and reviews from campus, school, academy and community competitions",
        "Player and coach features, interviews and profiles",
        "Transfers, awards, records and the stories behind the results",
        "Football, basketball, volleyball, athletics, scrabble and every other sport played on SKOR",
      ],
    },
    {
      heading: "Who should apply",
      list: [
        "Student journalists and campus press members",
        "Local sports reporters, bloggers and club media officers",
        "Anyone who attends matches regularly and writes clearly",
      ],
    },
    {
      heading: "What you get",
      list: [
        "Your byline on every story you write, and your own author page listing all your work",
        "Feedback from an editor before each story is published",
        "Official SKOR match data, scorers, lineups and statistics to build your reports on",
        "Readers through the SKOR Newsroom, Google and SKOR's social channels",
      ],
    },
    {
      heading: "How it works",
      list: [
        "Apply below with one to three samples of your writing, if you have them.",
        "An editor reviews your application and replies by email.",
        "Create a free SKOR account with the same email. We set up your writer access and author page.",
        "Write in the newsroom desk and send each story for review.",
        "An editor checks it and publishes it under your name.",
      ],
    },
    {
      heading: "Our standards",
      paragraphs: [
        "Stories under your name must be your own reporting and writing. Facts are checked against the official match record, and quotes must come from the person quoted. Read the full editorial standards before you apply.",
      ],
    },
  ],
};

export const CAMPUS_REPS = {
  path: "/campus-reps",
  title: "SKOR Campus Reps",
  metaTitle: "SKOR Campus Reps | Represent SKOR Africa at your university",
  description: "Bring your campus competitions onto SKOR, make sure every result is recorded and tell the stories of your campus sport. Apply to be a SKOR Campus Rep.",
  eyebrow: "CAMPUS PROGRAMME",
  intro: "SKOR Campus Reps are students who represent SKOR Africa at their university, polytechnic or college of education. You help campus competitions run on SKOR, make sure every result is recorded, and get your campus sport seen.",
  sections: [
    {
      heading: "What Campus Reps do",
      list: [
        "Bring faculty, departmental, hostel and freshers' competitions onto SKOR, and help organisers register teams and publish fixtures",
        "Make sure results, scorers and lineups are recorded on match day",
        "Send results, match photos and news tips to the SKOR Newsroom, and write stories if you enjoy writing",
        "Share results, tables and player cards with campus groups and pages",
        "Be the link between SKOR and campus sports directors, sports secretaries, coaches and team captains",
      ],
    },
    {
      heading: "Who we are looking for",
      list: [
        "Current students at a university, polytechnic or college of education in Africa",
        "Involved in campus sport as a player, organiser, official, media member or committed fan",
        "Organised, reliable and comfortable talking to organisers and team captains",
        "A smartphone and regular internet access, and a few hours a week during competitions",
      ],
    },
    {
      heading: "What you get",
      list: [
        "Hands-on experience in sports media, data and event operations",
        "Your name on the stories and photos you contribute",
        "A direct line to the SKOR team and early access to new features",
        "A reference from SKOR for reps who stay active for a full season",
      ],
    },
    {
      heading: "How it works",
      list: [
        "Apply below. Tell us about your campus and the competitions you know.",
        "The SKOR team reviews your application and contacts you by email or WhatsApp.",
        "Selected reps get a short onboarding on running competitions and recording matches on SKOR.",
      ],
    },
  ],
};

export const WRITER_BEATS = ["Football", "Basketball", "Volleyball", "Athletics", "Campus sport", "Youth and academies", "Women's sport", "Other sports"];
