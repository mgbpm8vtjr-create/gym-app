import * as F from "../src/fortschritt.js";
import { ueblicherPuls } from "../src/aufwaermen.js";
import { tippsZu, verteilen } from "../src/ablauf.js"; import { naechsterTag, vorschlag } from "../src/tage.js";
import { pulsVergleich } from "../src/puls.js";
import test from "node:test"; import assert from "node:assert/strict";
import * as L from "../src/logik.js";
const T=(id,start,rows)=>({id,art:"kraft",start,saetze:rows.map(([kg,wdh,v],i)=>({i,kg,wdh,vorschlaege:v??[]}))});
const N=()=>({geraete:{a:{name:"Brustpresse",muskel:"brust",upd:1},b:{name:"Rudern",muskel:"ruecken",upd:1},c:{name:"Bizeps",muskel:"bizeps",upd:1}},plan:{},korrekturen:{}});
test("schwerster Satz: Gewicht vor Wiederholungen, bei Gleichstand der frühere",()=>{
  assert.equal(L.schwerster([{kg:40,wdh:12},{kg:45,wdh:8},{kg:45,wdh:9}]).nr,3);
  assert.equal(L.schwerster([{kg:45,wdh:8},{kg:45,wdh:8}]).nr,1);
});
test("von = gerundeter Schnitt, mindestens die Satznummer; Aufwärmsätze zählen nicht",()=>{
  const n=N(); const t1=T(1,"2026-01-01",[[20,15],[45,8],[45,7]]),t2=T(2,"2026-01-03",[[45,8],[45,8],[45,8],[50,5]]);
  for(const t of [t1,t2]) for(const s of t.saetze) n.korrekturen[L.satzId(t.id,s.i)]={geraet:"a",upd:1};
  const {trainings,verlauf}=L.auswerten({aktivitaeten:[t1,t2]},n);
  assert.equal(verlauf.a[0].schnitt,3);
  const z2=trainings[0].zeilen[0]; assert.equal(z2.best.nr,4); assert.equal(z2.von,4);
  const z1=trainings[1].zeilen[0]; assert.equal(z1.saetze[0].warm,true); assert.equal(z1.best.nr,1); assert.equal(z1.anzahl,2); assert.equal(z1.von,3);
});
test("Korrekturen überleben neue Garmin-Daten und den Abgleich",()=>{
  const n=N(); n.korrekturen["1:0"]={kg:50,geraet:"b",upd:5};
  const g=T(1,"2026-01-01",[[45,8]]); assert.equal(L.saetze({...g,saetze:[{i:0,kg:44,wdh:9}]},n.korrekturen)[0].kg,50);
  const m=L.zusammenfuehren(n,{korrekturen:{"1:0":{kg:10,upd:4}},geraete:{a:{weg:true,upd:9}}});
  assert.equal(m.korrekturen["1:0"].kg,50); assert.equal(m.geraete.a.weg,true); assert.equal(Object.keys(m.geraete).length,3);
});
test("lernt aus bestätigten Sätzen Reihenfolge und Gewicht",()=>{
  const n=N(); const alt=T(1,"2026-01-01",[[35,8,["pullUp"]],[37.5,8,["shoulderPress"]],[45,8,["lunge"]],[45,7],[30,10,["squat"]],[25,7,["flye"]]]);
  ["a","a","b","b","c","c"].forEach((g,i)=>n.korrekturen[L.satzId(1,i)]={geraet:g,upd:1});
  const neu=T(2,"2026-01-08",[[37.5,8,["benchPress"]],[37.5,8],[47.5,8,["row"]],[47.5,6],[30,9,["curl"]],[30,8]]);
  const z=L.auswerten({aktivitaeten:[alt,neu]},n).trainings[0].zeilen;
  assert.deepEqual(z.map(x=>x.geraet),["a","b","c"]); assert.ok(z.every(x=>x.sicher));
});
test("ohne Geräte bleibt alles offen",()=>{
  const z=L.auswerten({aktivitaeten:[T(1,"2026-01-01",[[35,8]])]},L.leer()).trainings[0].zeilen; assert.equal(z[0].geraet,null); assert.equal(z[0].sicher,false);
});
test("ein neues Gerät füllt seinen Verlauf erst nach einer Bestätigung oder mit Platz im Plan",()=>{
  const n=N(); const alt=T(1,"2026-01-01",[[35,8],[35,8]]); for(const i of [0,1]) n.korrekturen[L.satzId(1,i)]={geraet:"a",upd:1};
  const neu=T(2,"2026-01-08",[[160,8,["row"]],[160,8,["row"]]]); const g={aktivitaeten:[alt,neu]};
  const w=L.auswerten(g,n); assert.equal(w.verlauf.b,undefined); const z=w.trainings[0].zeilen[0]; assert.equal(z.geraet,null); assert.equal(z.sicher,false); assert.ok(z.rang.includes("b"));
  n.plan.t={name:"Tag 1",upd:1,uebungen:[{geraet:"b",kg:160}]}; assert.equal(L.auswerten(g,n).verlauf.b.length,1);
});
test("Gewicht springt auf die Stufen des Geräts",()=>{
  const st=[5,12,19,26]; assert.equal(L.naechstesGewicht(12,2.5,st),19); assert.equal(L.naechstesGewicht(14.5,-2.5,st),12); assert.equal(L.naechstesGewicht(26,2.5,st),26); assert.equal(L.naechstesGewicht(null,2.5,st),5);
  assert.equal(L.naechstesGewicht(40,2.5),42.5); assert.equal(L.naechstesGewicht(1,-2.5,[]),0);
});
test("freie Übungen ändern die Vorschläge erst nach der ersten Bestätigung",()=>{
  const n=N(); const alt=T(1,"2026-01-01",[[35,8,["benchPress"]],[35,8]]); for(const i of [0,1]) n.korrekturen[L.satzId(1,i)]={geraet:"a",upd:1};
  const neu=T(2,"2026-01-08",[[35,8,["benchPress"]],[12,8,["curl"]]]); const g={aktivitaeten:[alt,neu]}; const vorher=L.auswerten(g,n);
  n.geraete.f={name:"Kurzhantel Curls",muskel:"bizeps",frei:true,upd:1}; assert.deepEqual(L.auswerten(g,n),vorher);
  n.korrekturen["2:1"]={geraet:"f",upd:1}; assert.equal(L.auswerten(g,n).verlauf.f.length,1);
});
test("ältere Trainings lassen sich ausblenden",()=>{
  const g={aktivitaeten:[T(1,"2026-01-01",[[35,8]]),T(2,"2026-01-08",[[40,8]])]};
  assert.deepEqual(L.auswerten(g,L.leer(),"2026-01-08").trainings.map((t)=>t.id),[2]); assert.equal(L.auswerten(g,L.leer()).trainings.length,2);
});

test("Pulsvergleich: der Satz liegt bei jeder Dauer auf demselben Abschnitt", () => {
  const training = (dauer) => ({ t: { kurve: { schritt: 5, werte: Array.from({ length: 60 }, (_, i) => 100 + i).join(",") } }, s: { ab: 60, dauer }, farbe: "#fff" });
  const svg = pulsVergleich([training(20), training(63)]);
  const saetze = [...svg.matchAll(/class="kurve " d="M([\d.]+) [^"]*L([\d.]+) /g)].map((m) => [m[1], m[2]]);
  assert.equal(saetze.length, 2);
  assert.deepEqual(saetze[0], saetze[1]);
  assert.doesNotMatch(svg, /NaN|undefined/);
});

// Ein Training um 18 Uhr mit je zwei Sätzen an a, b und c, alle vier Minuten einer.
const alt = () => T(1, "2026-01-01 18:00:00", [[35, 8, ["benchPress"]], [35, 8, ["benchPress"]], [60, 8, ["row"]], [60, 8, ["row"]], [20, 10, ["curl"]], [20, 9, ["curl"]]]);
const mitVerlauf = () => { const n = { ...N(), ablauf: {} }; ["a", "a", "b", "b", "c", "c"].forEach((g, i) => (n.korrekturen[L.satzId(1, i)] = { geraet: g, upd: 1 })); return n; };
const um = (min) => +new Date("2026-01-08T18:00:00") + min * 60_000;
const heute = (kg) => ({ ...T(2, "2026-01-08 18:00:00", kg.map((x) => [x, 8])), dauer: kg.length * 240, saetze: kg.map((x, i) => ({ i, kg: x, wdh: 8, dauer: 40, pause: 200, vorschlaege: [] })) });
const ergebnis = (t, n) => L.auswerten({ aktivitaeten: [alt(), t] }, n).trainings[0].zeilen.map((z) => [z.geraet, z.saetze.length, z.sicher]);

const getippt = (minuten) => { const n = mitVerlauf(); n.ablauf.x = { beginn: um(0), letzt: um(20), geraete: ["a", "b", "c"].map((geraet, i) => ({ geraet, zeit: minuten[i] == null ? null : um(minuten[i]) })), upd: 1 }; return n; };
test("angetippt: zwei Sätze je Gerät stimmen immer, auch bei spätem Tipp oder Nachtrag", () => {
  for (const m of [[-1, 7, 15], [2, 10, 19], [3, 13, 23], [26, 26.1, 26.2], [null, null, null]])
    assert.deepEqual(ergebnis(heute([35, 35, 60, 60, 20, 20]), getippt(m)), [["a", 2, true], ["b", 2, true], ["c", 2, true]], JSON.stringify(m));
});
test("angetippt: ein oder drei Sätze stimmen bei rechtzeitigem Tipp, sonst wird im Zweifel gefragt", () => {
  const t = heute([35, 60, 60, 60, 20, 20]);
  assert.deepEqual(ergebnis(t, getippt([-1, 3, 15])), [["a", 1, true], ["b", 3, true], ["c", 2, true]]);
  const soll = { a: 1, b: 3, c: 2 };
  for (const m of [[2, 10, 23], [26, 26.1, 26.2], [null, null, null]]) for (const [g, anzahl, sicher] of ergebnis(t, getippt(m))) assert.ok(!sicher || anzahl <= soll[g], `${m}: ${g} ${anzahl}`);
});
test("angetippt: ein vergessenes Gerät bleibt offen, statt beim Nachbarn zu landen", () => {
  const n = mitVerlauf(); n.ablauf.x = { beginn: um(0), letzt: um(20), geraete: [{ geraet: "a", zeit: um(-1) }, { geraet: "c", zeit: um(15) }], upd: 1 };
  const z = ergebnis(heute([35, 35, 60, 60, 20, 20]), n);
  assert.ok(z.some(([g, , sicher]) => g === null && !sicher)); assert.ok(z.every(([g, , sicher]) => g !== "b" || !sicher));
});
test("angetippt: eine Korrektur von Hand gewinnt", () => {
  const n = mitVerlauf(); n.ablauf.x = { beginn: um(0), letzt: um(20), geraete: [{ geraet: "a", zeit: um(-1) }], upd: 1 }; n.korrekturen["2:1"] = { geraet: "c", upd: 1 };
  assert.deepEqual(ergebnis(heute([35, 20]), n), [["a", 1, true], ["c", 1, true]]);
});
test("Tipps gehören zum richtigen Training, Nachgetragenes gilt allein", () => {
  const t = heute([35, 35]); const ab = { x: { beginn: um(-10), geraete: [{ geraet: "a", zeit: um(-10) }] }, y: { beginn: um(24 * 60), geraete: [{ geraet: "b", zeit: um(24 * 60) }] } };
  assert.deepEqual(tippsZu(t, null, ab), [{ geraet: "a", zeit: um(-10) }]);
  assert.deepEqual(tippsZu(t, null, { ...ab, z: { training: 2, beginn: um(0), geraete: [{ geraet: "c", zeit: null }] } }), [{ geraet: "c", zeit: null }]);
});
test("Chancen je Satz ergeben zusammen 1", () => {
  const c = verteilen([0, 1, 2].map((i) => ({ von: i * 100, bis: i * 100 + 40 })), [{ zeit: 0 }, { zeit: null }], (i, k) => (k == null ? -2 : -Math.abs(i - k)));
  for (const x of c) assert.ok(Math.abs(x.reduce((a, b) => a + b) - 1) < 1e-9);
});
test("Push, Pull, dann Beine oder Core; ausgelassene Beine werden gezählt", () => {
  const g = { p: { muskel: "brust" }, l: { muskel: "ruecken" }, b: { muskel: "quad" }, k: { muskel: "bauch" } };
  const tr = (s) => [...s].map((x) => ({ zeilen: [{ sicher: true, geraet: x, saetze: [1, 1] }] })); // das neueste zuerst
  assert.deepEqual(naechsterTag(tr("p"), g), { tag: "pull", oder: null, ausgelassen: 0 });
  assert.deepEqual(naechsterTag(tr("lp"), g), { tag: "beine", oder: "bauch", ausgelassen: 0 });
  assert.deepEqual(naechsterTag(tr("klp"), g), { tag: "push", oder: null, ausgelassen: 1 });
  assert.equal(naechsterTag(tr("plpklp"), g).ausgelassen, 2);
  assert.equal(naechsterTag(tr("pblpklp"), g).ausgelassen, 0);
  assert.equal(naechsterTag([], g).tag, "push");
});
test("Vorschlag nimmt, was am längsten nicht dran war", () => {
  const liste = [{ id: "a", muskel: "brust" }, { id: "b", muskel: "brust" }, { id: "s", muskel: "schulter" }, { id: "neu", muskel: "brust" }];
  const v = { a: [{ sicher: true, start: "2026-01-08" }], b: [{ sicher: true, start: "2026-01-01" }], s: [{ sicher: true, start: "2026-01-08" }] };
  assert.deepEqual(vorschlag("push", liste, v).map((g) => g.id), ["b", "s", "a"]);
  assert.deepEqual(vorschlag("beine", liste, v), []);
});

test("üblicher Puls beim Aufwärmen: ohne die Einheit selbst, erst ab fünf anderen", () => {
  const l = [146, 160, 162, 164, 166, 168].map((puls) => ({ puls }));
  assert.deepEqual(ueblicherPuls(l, l[0]), { mitte: 164, von: 161, bis: 167 }); assert.equal(ueblicherPuls(l.slice(1), l[1]), null);
});

const am = +new Date("2027-01-05T10:00");
const GE = { a: { name: "x", muskel: "brust", haupt: ["brust-oben"] }, d: { name: "y", muskel: "brust", haupt: ["brust-unten"], hilft: ["trizeps"] }, b: { name: "z", muskel: "ruecken" }, c: { name: "t", muskel: "trizeps" } };
// Trainings mit dem neuesten zuerst: je Training eine Liste aus [Gerät, kg, wdh]
const lage = (...l) => { const verlauf = {}; const trainings = l.map(([start, ...r], id) => ({ id, start, zeilen: r.map(([geraet, kg, wdh, sicher = true]) => { const e = { training: id, start, geraet, sicher, anzahl: 2, best: { kg, wdh } }; (verlauf[geraet] ??= []).push({ ...e }); return e; }) })); const a = { trainings, verlauf }; F.belastungen(a, GE); return a; };
test("Ziel: erst mehr Wiederholungen, dann mehr Gewicht, nach langer Pause wie zuletzt", () => {
  const z = (g, kg, wdh, start = "2027-01-01") => { const { start: _, ...r } = F.ziel({ id: "a", name: "x", ...g }, lage([start, ["a", kg, wdh]]).verlauf.a, false, am) ?? {}; return Object.values(r).join(" "); };
  assert.equal(z({}, 40, 10), "40 11 wdh"); assert.equal(z({}, 40, 11), "42.5 8 gewicht"); assert.equal(z({}, 77.5, 12), "80 10 gewicht");
  assert.equal(z({ stufen: [82, 89, 96] }, 82, 12), "89 8 gewicht"); assert.equal(z({ stufen: [82, 89] }, 89, 15), "89 16 wdh"); assert.equal(z({ name: "Seitheben, Kurzhanteln" }, 30, 12), "32 9 gewicht");
  assert.equal(z({}, 40, 12, "2026-12-01"), "40 12 pause"); assert.equal(z({}, 0, 12), ""); assert.equal(F.ziel({ id: "q", name: "x" }, undefined, false, am), null);
});
test("frisch oder vorbelastet: gleicher Muskel zählt ganz, Mithelfen halb", () => {
  const g = (id) => ({ id, ...GE[id] }); const v = (id, ...d) => F.vorbelastet(g(id), d.map(([x, saetze]) => ({ g: g(x), saetze })));
  assert.equal(v("a", ["d", 2]), true); assert.equal(v("a", ["b", 4]), false); assert.equal(v("c", ["d", 2]), false); assert.equal(v("c", ["d", 4]), true); assert.equal(v("a", ["a", 3]), false); assert.equal(F.vorbelastet(g("a"), [{ g: null, saetze: 3 }]), false);
});
test("Ziel und Bestwerte vergleichen nur frisch mit frisch und vorbelastet mit vorbelastet", () => {
  const l = lage(["2027-01-04", ["d", 50, 8], ["a", 32.5, 8]], ["2027-01-03", ["d", 50, 8], ["a", 30, 8]], ["2027-01-01", ["b", 50, 8], ["a", 40, 8]]);
  const z = (m) => { const r = F.ziel({ id: "a", ...GE.a }, l.verlauf.a, m, am); return `${r.kg} ${r.wdh}`; }; assert.equal(z(false), "40 9"); assert.equal(z(true), "32.5 9");
  assert.equal(F.ziel({ id: "a", ...GE.a }, lage(["2027-01-01", ["a", 40, 8]]).verlauf.a, true, am), null);
  assert.deepEqual(F.bestwerte(l.trainings[0], l.verlauf).map((b) => [b.geraet, b.muede, b.neu.kg, b.alt.kg]), [["a", true, 32.5, 30]]); assert.equal(F.bestwerte(l.trainings[1], l.verlauf).length, 0);
  const u = lage(["2027-01-04", ["a", 45, 8]], ["2027-01-03", ["a", 60, 8, false]], ["2027-01-01", ["a", 40, 8]]); assert.deepEqual(F.bestwerte(u.trainings[0], u.verlauf).map((b) => b.alt.kg), [40]); assert.equal(F.bestwerte(u.trainings[1], u.verlauf).length, 0);
});
test("Monatsrückblick: nur der Monat, stärker gegen vorher, zu kurz Gekommenes", () => {
  const l = lage(["2027-02-01 00:10:00", ["a", 99, 8]], ["2027-01-31 23:50:00", ["a", 45, 8], ["d", 30, 8]], ["2027-01-10", ["a", 42.5, 8]], ["2026-12-30", ["a", 40, 8], ["b", 50, 8]]);
  const r = F.rueckblick(l, GE, "2027-01"); assert.deepEqual([r.jetzt.trainings, r.davor.trainings, r.jetzt.je.bru], [2, 1, 6]); assert.deepEqual(r.staerker.map((x) => [x.geraet, x.alt.kg, x.neu.kg]), [["a", 40, 45]]); assert.ok(r.kurz.includes("bei") && !r.kurz.includes("bru"));
  assert.equal(F.rueckblick(l, GE, "2026-12").staerker.length, 0);
});
test("Woche: Montag bis Sonntag, auch über den Jahreswechsel, Unsicheres getrennt", () => {
  const z = (geraet, anzahl, sicher = true) => ({ geraet, anzahl, sicher }); const w = F.woche([{ start: "2027-01-03 23:30:00", zeilen: [z("a", 3), z("b", 2, false)] }, { start: "2026-12-28 00:10:00", zeilen: [z("b", 2)] }, { start: "2026-12-27 20:00:00", zeilen: [z("a", 4)] }], N().geraete, "2027-01-03 23:30:00");
  assert.deepEqual([w.von, w.bis, w.jetzt.je.bru, w.jetzt.je.rue, w.jetzt.offen, w.jetzt.trainings, w.davor.je.bru], ["2026-12-28", "2027-01-03", 3, 2, 2, 2, 4]);
});
test("Pausen: behauptet erst etwas, wenn genug da ist und der Unterschied klar ist", () => {
  const tr = (n, f) => Array.from({ length: n }, (_, k) => ({ zeilen: [{ sicher: true, saetze: [{ i: 0, kg: 40, wdh: 10, pause: k % 2 ? 240 : 90 }, { i: 2, kg: 40, wdh: f(k), pause: 5 }] }] }));
  assert.equal(F.pausen(tr(19, () => 8)).fehlen, 1); const klar = F.pausen(tr(20, (k) => (k % 2 ? 10 : 7))); assert.ok(klar.klar && klar.lang > klar.kurz); assert.equal(F.pausen(tr(20, (k) => 6 + (k >> 1) % 5)).klar, false);
});
