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
