// Spielt die App in Chrome gegen ein nachgebautes GitHub durch. Aufruf: node test/e2e.mjs [Ordner mit garmin.json und nutzer.json]
import assert from "node:assert/strict"; import http from "node:http"; import { createHash } from "node:crypto"; import { readFileSync, existsSync, mkdirSync } from "node:fs"; import { chromium } from "playwright-core";
const daten = process.argv[2] ?? "test/daten"; const bild = process.env.BILDER ?? "/tmp/shots"; mkdirSync(bild, { recursive: true });
const repo = new Map(["garmin.json", "nutzer.json", "stand.json"].filter((f) => existsSync(`${daten}/${f}`)).map((f) => [f, readFileSync(`${daten}/${f}`)]));
const sha = (b) => createHash("sha1").update(b).digest("hex"); const lade = (f) => JSON.parse(repo.get(f)); let konflikt = 0;
const typ = { html: "text/html", js: "text/javascript", css: "text/css", png: "image/png", woff2: "font/woff2", webmanifest: "application/manifest+json" };
const srv = http.createServer((q, r) => { const p = "dist/app" + (q.url.split("?")[0].replace(/\/$/, "/index.html")); if (!existsSync(p)) return r.writeHead(404).end(); r.writeHead(200, { "content-type": typ[p.split(".").pop()] ?? "text/plain" }).end(readFileSync(p)); }).listen(0); const url = `http://localhost:${srv.address().port}/`;
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const fehler = [];
async function geraet(groesse = { width: 402, height: 874 }) {
  const ctx = await b.newContext({ viewport: groesse, deviceScaleFactor: 2, locale: "de-DE", timezoneId: "Europe/Berlin", hasTouch: true });
  await ctx.route("https://api.github.com/**", async (rt) => {
    const q = rt.request(); const kopf = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (q.method() === "OPTIONS") return rt.fulfill({ status: 204, headers: kopf });
    const ant = (status, j) => rt.fulfill({ status, headers: kopf, contentType: "application/json", body: typeof j === "string" || Buffer.isBuffer(j) ? j : JSON.stringify(j) });
    if (q.headers().authorization !== "Bearer GUT") return ant(401, {});
    const p = new URL(q.url()).pathname; if (p === "/user") return ant(200, { login: "test" });
    const f = p.replace("/repos/test/gym-daten/contents/", "");
    if (q.method() === "PUT") { const j = q.postDataJSON(); if (konflikt-- > 0) return ant(409, {}); if (repo.has(f) && sha(repo.get(f)) !== j.sha) return ant(repo.has(f) && !j.sha ? 422 : 409, {}); repo.set(f, Buffer.from(j.content, "base64")); return ant(200, { content: { sha: sha(repo.get(f)) } }); }
    if (!f) return ant(200, [...repo].filter(([n]) => !n.includes("/")).map(([name, x]) => ({ name, sha: sha(x) })));
    return repo.has(f) ? ant(200, repo.get(f)) : ant(404, {});
  });
  const p = await ctx.newPage(); p.on("pageerror", (e) => fehler.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load|ERR_/.test(m.text()) && fehler.push(m.text()));
  await p.goto(url); return { ctx, p, foto: (n) => p.screenshot({ path: `${bild}/${n}.png` }) };
}
const anmelden = async (p) => { await p.fill("#code", "GUT"); await p.click('[data-a="verbinden"]'); await p.waitForSelector(".karte"); await p.waitForTimeout(400); };
const ruhe = (p) => p.waitForTimeout(1900);
const h = await geraet(); await h.foto("0-start");
await h.p.fill("#code", "FALSCH"); await h.p.click('[data-a="verbinden"]'); await h.p.waitForFunction(() => /gilt nicht/.test(document.querySelector("#meldung").textContent));
await anmelden(h.p); await h.p.waitForTimeout(3600); await h.foto("1-uebersicht");
// überlappen Zeilen oder ragt etwas hinaus?
const pruefe = async (p) => p.evaluate(() => ({ kurz: [...document.querySelectorAll(".reihe .n")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent), breit: document.documentElement.scrollWidth - innerWidth, ueber: [...document.querySelectorAll(".reihe .w,.eintrag")].filter((e) => e.scrollWidth > e.clientWidth + 1 || [...e.querySelectorAll("u")].some((u) => { const n = u.nextElementSibling.getBoundingClientRect(); const r = u.getBoundingClientRect(); return u.getClientRects().length > 1 || r.right > n.left; })).map((e) => e.textContent) }));
console.log("Layout 402", await pruefe(h.p));
await h.p.click(".reihe >> nth=0"); await h.p.waitForTimeout(150); await h.foto("2-geraet"); await h.p.click(".blatt .zu");
await h.p.click('[data-a="training"][aria-label^="Früheres"]'); await h.p.waitForTimeout(150); await h.foto("3-frueher");
const offen = h.p.locator('.reihe[data-a="pruefen"]'); const vorher = await offen.count(); console.log("unsicher:", vorher);
if (vorher) { await offen.first().click(); await h.p.waitForTimeout(150); await h.foto("4-pruefen"); await h.p.click('.blatt [data-a="zuordnen"] >> nth=0'); await ruhe(h.p); assert.ok((await offen.count()) < vorher); }
const mitKg = () => Object.values(lade("nutzer.json").korrekturen).filter((k) => k.kg != null).length; const kgVorher = mitKg();
// Satz korrigieren
await h.p.click('.reihe[data-a="geraet"] >> nth=0'); await h.p.click(".blatt .satz >> nth=0"); if (await h.p.locator('.blatt .pulstitel').count()) await h.p.click('.blatt [data-a="satz"]'); await h.p.click('[data-a="schritt"][data-f="kg"][data-x="2.5"]'); await h.p.waitForTimeout(100); await h.foto("5-satz"); await h.p.click('[data-a="satzSpeichern"]');
await ruhe(h.p); assert.equal(mitKg(), kgVorher + 1);
// Garmin liefert neu: Korrektur bleibt
const g = lade("garmin.json"); g.aktivitaeten.push({ id: 1, art: "kiten", name: "Kite", start: "2026-10-10 13:52:21", dauer: 687, puls: 136, pulsMax: 164, distanz: 517 }); repo.set("garmin.json", Buffer.from(JSON.stringify(g)));
await h.p.click(".stand"); await ruhe(h.p); assert.equal(mitKg(), kgVorher + 1);
// zweites Gerät (Mac), Konflikt beim Speichern
const m = await geraet({ width: 1280, height: 860 }); await anmelden(m.p); await m.foto("6-mac");
// Aufwärmen auf dem Crosstrainer
await h.p.click('[data-x="uebersicht"]'); while (await h.p.locator('[aria-label^="Späteres"]:not([disabled])').count()) await h.p.click('[aria-label^="Späteres"]');
if (await h.p.locator(".verweis").count()) { await h.p.click(".verweis"); await h.p.waitForTimeout(150); await h.foto("16-aufwaermen"); assert.ok(await h.p.locator(".blatt circle").count()); await h.p.click('.blatt .legende button >> nth=1'); assert.ok(await h.p.locator(".blatt .legende .an").count()); assert.equal(await h.p.evaluate(() => { const b = document.querySelector(".blatt"); return b.scrollWidth - b.clientWidth; }), 0); await h.p.click(".blatt .zu"); }
// Bestwerte, Woche, Ziel
if (await h.p.locator('[data-a="bestwerte"]').count()) { await h.p.click('[data-a="bestwerte"]'); await h.p.waitForTimeout(150); await h.foto("17-bestwerte"); await h.p.click(".blatt .eintrag >> nth=0"); assert.match(await h.p.textContent(".blatt p.ziel"), /Ziel \d/); await h.foto("18-ziel"); await h.p.click(".blatt .zu"); }
assert.equal(await h.p.locator(".woche tbody tr").count(), 6); await h.p.locator(".woche").scrollIntoViewIfNeeded(); await h.p.evaluate(() => scrollTo(0, 1e6)); await h.p.waitForTimeout(3500); await h.foto("19-woche"); await h.p.evaluate(() => scrollTo(0, 0));
await h.p.click('[data-a="rueckblick"]'); await h.p.waitForTimeout(150); await h.foto("20-rueckblick"); assert.equal(await h.p.locator(".blatt .woche tbody tr").count(), 6); await h.p.click(".blatt .zu");
// Aktuelles Training: antippen, umsortieren, auf dem Mac sehen
await h.p.click('[data-x="training"]'); await h.foto("7-training"); for (const g of ["rudermaschine", "bizepsmaschine", "schulterpresse"]) { await h.p.click(`[data-a="antippen"][data-x="${g}"]`); await h.p.waitForTimeout(120); }
assert.match(await h.p.textContent(".jetzt"), /J4.*(Ziel|Diesmal)/s); assert.equal(await h.p.locator(".heute .haupt").count() > 2, true); assert.equal(await h.p.locator(".dran-zeile").count(), 2); await h.p.click(".dran-zeile >> nth=0"); await h.p.click('[data-a="eintragSchieben"][data-i="-1"]'); assert.match(await h.p.textContent(".dran-zeile >> nth=1"), /J9/); await h.p.click('[data-a="antippen"][data-x="armstrecker"]'); await h.p.click('[data-a="letztesZurueck"]'); await h.p.waitForTimeout(100); assert.match(await h.p.textContent(".jetzt"), /J4/); await h.p.waitForTimeout(3700); await h.foto("8-training-laeuft");
assert.deepEqual(await h.p.evaluate(() => [...document.querySelectorAll(".kachel span,.tage button,.jetzt")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)), []);
await m.p.click('[data-x="geraete"]'); await m.p.click('[data-a="geraetNeu"]'); await m.p.fill('[data-f="name"]', "Beinpresse <b>"); await m.p.selectOption('[data-f="muskel"]', "quad"); await m.p.fill('[data-f="notiz"]', "Sitz 4"); 
const png = await m.p.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } }); await m.p.setInputFiles('[data-w="foto"]', { name: "a.png", mimeType: "image/png", buffer: png }); await m.p.waitForSelector(".blatt img.gfoto[src]"); assert.equal(await m.p.inputValue('[data-f="name"]'), "Beinpresse <b>"); await m.foto("9-geraet-neu");
konflikt = 1; await m.p.click('[data-a="geraetSpeichern"]'); await ruhe(m.p); await ruhe(h.p);
await m.p.click(".stand"); await ruhe(m.p); await h.p.click(".stand"); await ruhe(h.p);
let n = lade("nutzer.json"); assert.deepEqual(Object.values(n.ablauf)[0].geraete.map((x) => x.geraet), ["bizepsmaschine", "rudermaschine", "schulterpresse"]); assert.ok(Object.values(n.geraete).some((x) => x.name === "Beinpresse <b>" && x.foto)); assert.ok([...repo.keys()].some((k) => k.startsWith("fotos/")));
await h.p.click('[data-x="geraete"]'); await h.p.click('[data-a="aufklappen"][data-x="Beine"]'); await h.p.waitForTimeout(500); await h.foto("10-geraete"); assert.ok(await h.p.getByText("Beinpresse <b>").count()); await h.foto("10-geraete");
await h.p.click('[data-x="andere"]'); await h.p.waitForTimeout(100); await h.foto("11-andere");
// Alles entfernen und neu anfangen
await h.p.click('[data-x="training"]'); await h.p.click('[data-a="verwerfen"]'); assert.equal(await h.p.locator(".jetzt").count(), 1); await h.p.click('[data-a="verwerfen"]'); await h.p.waitForTimeout(100); assert.equal(await h.p.locator(".jetzt").count(), 0); await ruhe(h.p); await h.p.reload(); await h.p.waitForSelector(".karte"); await h.p.click('[data-x="training"]'); assert.equal(await h.p.locator(".jetzt").count(), 0);
// Nachtragen: ein Training ohne Zuordnung, die Reihenfolge erst hinterher
{ const n2 = lade("nutzer.json"); const alt = repo.get("nutzer.json"); const t = lade("garmin.json").aktivitaeten.find((a) => a.art === "kraft"); const folge = [...new Set(t.saetze.map((s) => n2.korrekturen[`${t.id}:${s.i}`]?.geraet))];
if (folge.every(Boolean)) { for (const k of Object.keys(n2.korrekturen)) if (k.startsWith(`${t.id}:`)) delete n2.korrekturen[k]; n2.ablauf = {}; repo.set("nutzer.json", Buffer.from(JSON.stringify(n2)));
const k = await geraet(); await anmelden(k.p); await k.p.click('[data-x="training"]'); await k.p.click('[data-a="nachtragen"]'); for (const g of folge) { await k.p.click(`[data-a="antippen"][data-x="${g}"]`); await k.p.waitForTimeout(80); } await k.foto("14-nachtragen"); await k.p.click('[data-a="nachtragZu"]'); await k.p.waitForTimeout(200); await k.foto("15-nachgetragen"); console.log("nachgetragen, noch zu prüfen:", await k.p.locator('[data-a="pruefen"]').count(), "von", folge.length); assert.equal(await k.p.locator('[data-a="pruefen"]').count(), 0); await ruhe(k.p); await k.ctx.close(); repo.set("nutzer.json", alt); } }
// offline: neu starten, ändern, wieder online
await h.p.evaluate(() => navigator.serviceWorker.ready); await h.p.waitForTimeout(500); await h.ctx.unrouteAll(); await h.ctx.setOffline(true); await h.p.reload(); await h.p.waitForSelector(".karte"); assert.ok(await h.p.locator(".reihe").count()); await h.p.click('[data-x="training"]'); await h.p.click('[data-a="antippen"][data-x="armstrecker"]'); assert.match(await h.p.textContent(".jetzt"), /J8/); await h.p.click('[data-x="uebersicht"]'); await h.p.click(".stand"); await h.p.waitForFunction(() => /Kein Netz/.test(document.querySelector("#meldung").textContent), null, { timeout: 8000 }).catch(async () => { throw new Error("keine Offline-Meldung: " + (await h.p.textContent(".stand"))); }); await h.foto("12-offline");
await Promise.all([[375, 667], [393, 852], [430, 932], [360, 740]].map(async ([w, hh]) => { const k = await geraet({ width: w, height: hh }); await anmelden(k.p); const l = await pruefe(k.p); console.log("Layout", w, l); assert.deepEqual(l, { kurz: [], breit: 0, ueber: [] }); await k.foto(`13-${w}`); if (w === 360) { await k.p.click('[data-x="training"]'); await k.p.click('[data-a="alleKacheln"]'); for (const g of ["butterfly", "brustpresse"]) { await k.p.click(`[data-a="antippen"][data-x="${g}"]`); await k.p.waitForTimeout(100); } assert.match(await k.p.textContent(".jetzt"), /Diesmal vorbelastet/); await k.p.evaluate(() => scrollTo(0, 0)); await k.p.waitForTimeout(3500); await k.foto("21-vorbelastet"); assert.equal(await k.p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); } await k.ctx.close(); }));
console.log("Seitenfehler:", fehler); assert.equal(fehler.length, 0); await b.close(); srv.close(); console.log("alles ok");
