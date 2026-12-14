// Publishes the sport engine content for the crawler pages (public/seo-render.php) and the sitemap.
import fs from "node:fs";
import path from "node:path";
import { SPORT_ENGINES, MORE_SPORTS, PLATFORM_FEATURES } from "../src/data/sportEngines.js";
const out = path.resolve("public/sport-engines.json");
fs.writeFileSync(out, JSON.stringify({ engines: SPORT_ENGINES, more: MORE_SPORTS, features: PLATFORM_FEATURES }, null, 1));
console.log(`sport-engines.json: ${SPORT_ENGINES.length} sports`);

// Editorial standards for the crawler version of /editorial-policy.
import { EDITORIAL_INTRO, EDITORIAL_SECTIONS, EDITORIAL_UPDATED, NEWSROOM_EMAIL } from "../src/data/editorialPolicy.js";
fs.writeFileSync(path.resolve("public/editorial-policy.json"), JSON.stringify({ intro: EDITORIAL_INTRO, sections: EDITORIAL_SECTIONS, updated: EDITORIAL_UPDATED, email: NEWSROOM_EMAIL }, null, 1));
console.log(`editorial-policy.json: ${EDITORIAL_SECTIONS.length} sections`);
