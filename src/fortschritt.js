// Ziel fürs nächste Mal, Bestwerte, Sätze je Woche, Monatsrückblick und der Einfluss der Pausen. Alles reine Rechnung auf `auswerten`.
import { GRUPPEN, MUSKELN, naechstesGewicht } from "./logik.js";
import { STELLEN, stellenVon } from "./stellen.js";

/** Geschätztes Gewicht für eine einzige Wiederholung (Epley). Macht Sätze mit verschiedenem Gewicht vergleichbar. */
export const kraft = (s) => s.kg * (1 + s.wdh / 30);
const arbeit = (z) => z.saetze.filter((s) => !s.warm && s.kg > 0 && s.wdh > 0);

const MINDESTENS = 8; // Erst mehr Gewicht, wenn damit wohl noch so viele Wiederholungen gehen.
const LANGE_HER = 21 * 86400_000;
/** Kurzhanteln gehen in Schritten von 2 kg, alles ohne bekannten Stapel in 2,5. */
export const schrittVon = (g) => (/kurzhantel/i.test(g.name) ? 2 : 2.5);

/** Muskeln, die zusammen ermüden: obere und untere Brust zählen als einer, vordere und hintere Schulter nicht. */
const muskeln = (liste) => new Set(liste.filter((x) => STELLEN[x]).map((x) => `${STELLEN[x].seite}${STELLEN[x].s}`));
/**
 * Ist der Hauptmuskel von `g` schon vorbelastet? `davor`: [{ g, saetze }], was im selben Training vorher kam.
 * Ein Satz direkt für den Muskel zählt ganz, einer, bei dem er nur mithilft, halb. Ab zwei gilt er als vorbelastet.
 */
export function vorbelastet(g, davor) {
  const ziel = muskeln(stellenVon(g)[0]);
  const trifft = (liste) => [...muskeln(liste)].some((m) => ziel.has(m));
  let n = 0;
  for (const d of davor) {
    if (!d.g || d.g.id === g.id) continue;
    const [haupt, hilft] = stellenVon(d.g);
    n += trifft(haupt) ? d.saetze : trifft(hilft) ? d.saetze / 2 : 0;
  }
  return n >= 2;
}
/** Schreibt an jedes Gerät jedes Trainings, ob sein Muskel dort schon vorbelastet war (`muede`). */
export function belastungen({ trainings, verlauf }, geraete) {
  const mitId = (id) => (geraete[id] ? { ...geraete[id], id } : null);
  for (const t of trainings) {
    t.zeilen.forEach((z, i) => {
      if (!geraete[z.geraet]) return;
      z.muede = vorbelastet(mitId(z.geraet), t.zeilen.slice(0, i).map((x) => ({ g: mitId(x.geraet), saetze: x.anzahl })));
      verlauf[z.geraet].find((v) => v.training === t.id).muede = z.muede;
    });
  }
}
/** Das letzte Mal unter gleichen Bedingungen: genauso frisch oder genauso vorbelastet. */
export const gleicherFall = (verlauf, muede) => verlauf?.find((v) => v.sicher && v.muede === muede && v.best.kg > 0 && v.best.wdh > 0);

/** Ziel für den besten Satz nach dem letzten Mal unter gleichen Bedingungen. art: "gewicht", "wdh" oder "pause", wenn es lange her ist. */
export function ziel(g, verlauf, muede, jetzt = Date.now()) {
  const letztes = gleicherFall(verlauf, muede);
  if (!letztes) return null;
  const { best: s, start } = letztes;
  if (jetzt - new Date(start.replace(" ", "T")) > LANGE_HER) return { kg: s.kg, wdh: s.wdh, art: "pause", start };
  const mehr = naechstesGewicht(s.kg, schrittVon(g), g.stufen);
  const dann = Math.floor((kraft(s) / mehr - 1) * 30 + 1e-6);
  if (mehr > s.kg && dann >= MINDESTENS) return { kg: mehr, wdh: dann, art: "gewicht", start };
  return { kg: s.kg, wdh: s.wdh + 1, art: "wdh", start };
}

/** Geräte, an denen dieses Training besser war als jedes frühere unter gleichen Bedingungen: mehr Gewicht oder beim höchsten Gewicht mehr Wiederholungen. */
export function bestwerte(training, verlauf) {
  return training.zeilen.flatMap((z) => {
    if (!z.sicher || !z.geraet || !(z.best.kg > 0)) return [];
    const vorher = verlauf[z.geraet].filter((v) => v.sicher && v.muede === z.muede && v.start < training.start).map((v) => v.best);
    if (!vorher.length) return [];
    const alt = vorher.reduce((a, b) => (b.kg > a.kg || (b.kg === a.kg && b.wdh > a.wdh) ? b : a));
    return z.best.kg > alt.kg || (z.best.kg === alt.kg && z.best.wdh > alt.wdh) ? [{ geraet: z.geraet, muede: z.muede, neu: z.best, alt }] : [];
  });
}

/** Arbeitssätze je Muskelgruppe von `von` bis vor `bis` (Tage wie 2027-01-31). */
function zaehlen(trainings, geraete, von, bis) {
  const hier = trainings.filter((t) => t.start >= von && t.start < bis);
  const je = Object.fromEntries(Object.keys(GRUPPEN).map((k) => [k, 0]));
  let offen = 0;
  for (const z of hier.flatMap((t) => t.zeilen)) {
    const k = z.sicher && MUSKELN[geraete[z.geraet]?.muskel]?.gruppe;
    if (k) je[k] += z.anzahl;
    else offen += z.anzahl;
  }
  return { je, offen, trainings: hier.length };
}

const tag = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Arbeitssätze je Muskelgruppe in der Woche (Montag bis Sonntag), in der `start` liegt, und in der davor. */
export function woche(trainings, geraete, start) {
  const mo = new Date(`${start.slice(0, 10)}T12:00`);
  mo.setDate(mo.getDate() - ((mo.getDay() + 6) % 7));
  const um = (n) => {
    const d = new Date(mo);
    d.setDate(d.getDate() + n);
    return tag(d);
  };
  return { von: um(0), bis: um(6), jetzt: zaehlen(trainings, geraete, um(0), um(7)), davor: zaehlen(trainings, geraete, um(-7), um(0)) };
}

/** Rückblick auf einen Monat (wie "2027-01"): Trainings, Sätze je Muskel, was stärker wurde und was zu kurz kam. */
export function rueckblick({ trainings, verlauf }, geraete, monat) {
  const [j, m] = monat.split("-").map(Number);
  const ab = (n) => tag(new Date(j, m - 1 + n, 1));
  const [jetzt, davor] = [zaehlen(trainings, geraete, ab(0), ab(1)), zaehlen(trainings, geraete, ab(-1), ab(0))];
  const staerker = [];
  for (const [id, liste] of Object.entries(verlauf)) {
    if (!geraete[id] || geraete[id].weg) continue;
    for (const muede of [false, true]) {
      const alle = liste.filter((v) => v.sicher && v.muede === muede && v.best.kg > 0 && v.best.wdh > 0).reverse();
      const hier = alle.filter((v) => v.start >= ab(0) && v.start < ab(1)).map((v) => v.best);
      const frueher = alle.filter((v) => v.start < ab(0)).map((v) => v.best);
      if (!frueher.length) frueher.push(...hier.splice(0, 1));
      if (!hier.length || !frueher.length) continue;
      const bester = (l) => l.reduce((a, b) => (kraft(b) > kraft(a) ? b : a));
      const [alt, neu] = [bester(frueher), bester(hier)];
      if (kraft(neu) > kraft(alt)) staerker.push({ geraet: id, muede, alt, neu, mehr: kraft(neu) / kraft(alt) - 1 });
    }
  }
  const meiste = Math.max(...Object.values(jetzt.je));
  return { jetzt, davor, staerker: staerker.sort((a, b) => b.mehr - a.mehr), kurz: Object.keys(GRUPPEN).filter((k) => jetzt.je[k] < meiste / 3) };
}

const GENUG = 10; // Paare je Seite, bevor die App etwas behauptet.
/** Wie viel Kraft bleibt im nächsten Satz am selben Gerät, nach kürzeren und nach längeren Pausen? */
export function pausen(trainings) {
  const paare = trainings.flatMap((t) => {
    const alle = t.zeilen.flatMap((z) => z.saetze.map((s) => ({ s, z }))).sort((a, b) => a.s.i - b.s.i);
    return alle.slice(1).flatMap(({ s, z }, k) => {
      const vor = alle[k];
      if (vor.z !== z || !z.sicher || !(vor.s.pause > 0) || !arbeit(z).includes(s) || !arbeit(z).includes(vor.s)) return [];
      return [{ pause: vor.s.pause, rest: kraft(s) / kraft(vor.s) }];
    });
  });
  if (paare.length < 2 * GENUG) return { anzahl: paare.length, fehlen: 2 * GENUG - paare.length };
  paare.sort((a, b) => a.pause - b.pause);
  // In der Mitte teilen, gleich lange Pausen bleiben zusammen.
  const grenze = paare[Math.floor(paare.length / 2)].pause;
  const teile = [paare.filter((p) => p.pause < grenze), paare.filter((p) => p.pause >= grenze)];
  const schnitt = (l) => l.reduce((n, p) => n + p.rest, 0) / l.length;
  const streuung = (l) => l.reduce((n, p) => n + (p.rest - schnitt(l)) ** 2, 0) / (l.length - 1) / l.length;
  if (teile.some((l) => l.length < 5)) return { anzahl: paare.length, grenze, klar: false };
  const [kurz, lang] = teile.map(schnitt);
  // Klar ist ein Unterschied erst, wenn er deutlich über dem liegt, was Zufall ausmacht.
  return { anzahl: paare.length, grenze, kurz, lang, klar: Math.abs(lang - kurz) > Math.max(0.02, 2 * Math.sqrt(streuung(teile[0]) + streuung(teile[1]))) };
}
