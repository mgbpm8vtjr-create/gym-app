import test from "node:test"; import assert from "node:assert/strict"; import http from "node:http"; import { createHash } from "node:crypto";
import { Encoder, Profile } from "@garmin/fitsdk"; import { zipSync } from "fflate";
function fit() {
  const e = new Encoder(); const d = new Date(); const M = Profile.MesgNum;
  e.onMesg(M.FILE_ID, { type: "activity", manufacturer: "garmin", product: 1, serialNumber: 1, timeCreated: d });
  // Puls 100, steigt je Sekunde um 1, mit einem Aussetzer bei Sekunde 10 bis 19.
  for (let k = 0; k <= 60; k++) e.onMesg(M.RECORD, { timestamp: new Date(+d + k * 1000), heartRate: k >= 10 && k < 20 ? 45 : 100 + k });
  e.onMesg(M.SESSION, { timestamp: d, startTime: d, trainingLoadPeak: 31.5 });
  const s = (setType, kat, weight, repetitions, duration = 30) => e.onMesg(M.SET, { timestamp: d, startTime: d, setType, duration, ...(repetitions != null && { category: [kat, "unknown"], categorySubtype: [0, 0], weight, repetitions }) });
  s("active", "benchPress", 37.5, 8); s("rest", null, null, null, 90); s("active", "unknown", 0, 0); s("active", "row", 45, 7);
  return Buffer.from(zipSync({ "1.fit": e.close() }));
}
test("Sync: holt Neues einmal, lässt nutzer.json in Ruhe, meldet Fehler, verrät keinen Schlüssel", async () => {
  const repo = new Map([["nutzer.json", Buffer.from('{"meins":1}')]]); const sha = (b) => createHash("sha1").update(b).digest("hex"); let fits = 0; let gut = true;
  const liste = [{ activityId: 1, activityName: "Kraft", activityType: { typeKey: "strength_training" }, startTimeLocal: "2026-12-22 10:00:00", duration: 3000.4, averageHR: 120, maxHR: 150, distance: 0 }, { activityId: 2, activityType: { typeKey: "sleep_x" }, startTimeLocal: "2026-12-20 01:00:00" }, { activityId: 3, activityName: "Kite", activityType: { typeKey: "kiteboarding_v2" }, startTimeLocal: "2026-10-20 10:00:00", duration: 60, distance: 1200.7 }];
  const srv = http.createServer(async (q, r) => {
    let k = ""; for await (const c of q) k += c; const j = (s, x) => r.writeHead(s).end(JSON.stringify(x)); const p = q.url.split("?")[0];
    if (p.endsWith("/token")) return gut ? r.end("tok") : j(401, {});
    if (p.includes("activitylist")) return j(200, liste);
    if (p.includes("download-service")) { fits++; return r.end(fit()); }
    if (p === "/user") return j(200, { login: "v" });
    const f = p.split("/contents/")[1];
    if (q.method === "PUT") { const b = JSON.parse(k); if (repo.has(f) && b.sha !== sha(repo.get(f))) return j(409, {}); repo.set(f, Buffer.from(b.content, "base64")); return j(200, {}); }
    if (!f) return j(200, [...repo].map(([name, b]) => ({ name, sha: sha(b) }))); return repo.has(f) ? r.end(repo.get(f)) : j(404, {});
  }).listen(0);
  process.env.GARMIN_BASE = process.env.GITHUB_BASE = `http://127.0.0.1:${srv.address().port}`;
  const { lauf } = await import("../sync/garmin-sync.mjs"); const lies = (f) => JSON.parse(repo.get(f));
  assert.equal(await lauf("GEHEIM", "CODE"), 2);
  const a = lies("garmin.json").aktivitaeten; assert.deepEqual(a.map((x) => x.art), ["kraft", "kiten"]);
  assert.deepEqual(a[0].saetze.map(({ i, kg, wdh, pause, vorschlaege }) => [i, kg, wdh, pause, vorschlaege.join()]), [[0, 37.5, 8, 90, "benchPress"], [2, 45, 7, undefined, "row"]]);
  assert.equal(a[0].belastung, 32); assert.deepEqual(a[0].kurve, { schritt: 5, werte: "100,105,109,,120,125,130,135,140,145,150,155,160" }); assert.deepEqual(a[0].saetze[0].puls, { start: 100, max: 150, danach: null }); assert.equal(a[0].saetze[0].ab, 0);
  assert.equal(await lauf("GEHEIM", "CODE"), 0); assert.equal(fits, 1);
  // Ein schon bekanntes Training ohne Puls wird genau einmal ergänzt.
  const ohne = lies("garmin.json"); delete ohne.aktivitaeten[0].kurve; repo.set("garmin.json", Buffer.from(JSON.stringify(ohne)));
  assert.equal(await lauf("GEHEIM", "CODE"), 1); assert.ok(lies("garmin.json").aktivitaeten[0].kurve); assert.equal(lies("garmin.json").aktivitaeten.length, 2); assert.equal(await lauf("GEHEIM", "CODE"), 0); assert.equal(fits, 2);
  // Zehn alte Crosstrainer-Einheiten bekommen ihren Puls in zwei Portionen, ältere bleiben, wie sie sind.
  const cross = (k, tag) => ({ activityId: 100 + k, activityType: { typeKey: "elliptical" }, startTimeLocal: `${tag} 10:00:00`, duration: 600, averageHR: 150, maxHR: 170, distance: 0 });
  const alte = Array.from({ length: 10 }, (_, k) => cross(k, `2026-10-${10 + k}`)).concat(cross(50, "2026-08-01")); liste.push(...alte);
  const stand = lies("garmin.json"); stand.aktivitaeten.push(...alte.map((x) => ({ id: x.activityId, art: "crosstrainer", start: x.startTimeLocal, dauer: 600, puls: 150, pulsMax: 170 }))); repo.set("garmin.json", Buffer.from(JSON.stringify(stand)));
  const mitKurve = () => lies("garmin.json").aktivitaeten.filter((x) => x.art === "crosstrainer" && x.kurve).length;
  assert.equal(await lauf("GEHEIM", "CODE"), 8); assert.equal(mitKurve(), 8); assert.equal(await lauf("GEHEIM", "CODE"), 2); assert.equal(mitKurve(), 10); assert.equal(await lauf("GEHEIM", "CODE"), 0);
  assert.ok(lies("garmin.json").aktivitaeten.every((x) => x.art !== "crosstrainer" || !x.saetze)); assert.equal(lies("garmin.json").aktivitaeten.length, 13);
  gut = false; await assert.rejects(lauf("GEHEIM", "CODE"), /abgelehnt/); assert.match(lies("stand.json").fehler, /Schlüssel/); assert.ok(lies("stand.json").zeit); assert.equal(lies("garmin.json").aktivitaeten.length, 13);
  assert.equal(repo.get("nutzer.json").toString(), '{"meins":1}'); assert.ok(![...repo.values()].some((b) => /GEHEIM|CODE/.test(b))); srv.close();
});
