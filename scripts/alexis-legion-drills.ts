/** Drills all 100 Legion roles against real code. Usage: npx tsx scripts/alexis-legion-drills.ts [output.json] */
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runLegionDrills, type EngineHelpers } from "../lib/server/alexis/legion/drills";

const engineDir = join(dirname(fileURLToPath(import.meta.url)), "../vendor/alexus-engine/src");
const engine: EngineHelpers = {};
const load = async (file: string) => (existsSync(join(engineDir, file)) ? import(pathToFileURL(join(engineDir, file)).href) : {});
try { engine.qualify = (await load("elite/qualify.ts")).qualifyWallet; } catch (e) { console.error("qualify unavailable:", String(e).slice(0, 160)); }
try { engine.capital = (await load("corps/capital.ts")).snapshotCapital; } catch (e) { console.error("capital unavailable:", String(e).slice(0, 160)); }
const roles = runLegionDrills(engine);
const count = (r: string) => roles.filter((x) => x.result === r).length;
const report = { at: new Date().toISOString(), pass: count("pass"), fail: count("fail"), notWorking: count("not working"), roles };
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(report, null, 1));
console.log(`pass ${report.pass}  fail ${report.fail}  not working ${report.notWorking}`);
for (const r of roles.filter((x) => x.result === "fail")) console.log("FAIL", r.id, r.role, "|", r.detail);
