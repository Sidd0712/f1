/**
 * Builds this week's race brief alert from the site's data, for .github/workflows/race-week.yml.
 *
 *   npx vite-node scripts/race-week.ts -- <data dir> <out.json>
 *
 * Writes { send, alert, race } to out.json. send is false outside race week (the run is weekly, so most weeks
 * of the year there's nothing to say) unless FORCE=1. NOW overrides the clock for a dry run.
 */
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PodiumBundle, SiteIndex } from "../src/data";
import { PodiumModel } from "../src/model/podium";
import { normalizeProfiles } from "../src/strategy";
import { alertFor, buildBrief, isRaceWeek } from "../src/preview/brief";

const [dir = "public/data", outFile = "race-week.json"] = process.argv.slice(2).filter((a) => a !== "--");
const read = <T>(f: string): T | null => (existsSync(join(dir, f)) ? (JSON.parse(readFileSync(join(dir, f), "utf8")) as T) : null);

const index = read<SiteIndex>("index.json");
const bundle = read<PodiumBundle>("podium.json");
if (!index || !bundle) throw new Error(`index.json and podium.json are needed in ${dir}`);
const strat = read<Parameters<typeof normalizeProfiles>[0]>("strategy.json");
const now = process.env.NOW ? new Date(process.env.NOW) : new Date();

const brief = buildBrief({ index, model: new PodiumModel(bundle), pace: read("pace.json"), strat: strat ? normalizeProfiles(strat) : null, now });
const send = isRaceWeek(brief) || process.env.FORCE === "1";
const alert = brief ? alertFor(brief, process.env.SITE_URL ?? "https://sidd0712.github.io/f1/") : null;
writeFileSync(outFile, JSON.stringify({ send: send && !!alert, alert, race: brief && { year: brief.race.year, round: brief.race.round, days: brief.days } }, null, 2));
console.log(send && alert ? `Sending: ${alert.title}\n${alert.body}\n${alert.url}` : `Not race week${brief ? ` (${brief.race.race} is ${brief.days} days away)` : ""}; nothing to send.`);
