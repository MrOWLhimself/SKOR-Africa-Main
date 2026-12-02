// Publishes the sport engine content for the crawler pages (public/seo-render.php) and the sitemap.
import fs from "node:fs";
import path from "node:path";
import { SPORT_ENGINES, MORE_SPORTS, PLATFORM_FEATURES } from "../src/data/sportEngines.js";
const out = path.resolve("public/sport-engines.json");
fs.writeFileSync(out, JSON.stringify({ engines: SPORT_ENGINES, more: MORE_SPORTS, features: PLATFORM_FEATURES }, null, 1));
console.log(`sport-engines.json: ${SPORT_ENGINES.length} sports`);
