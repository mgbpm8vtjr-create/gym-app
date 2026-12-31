// Reine Rechenlogik ohne Oberfläche: Zuordnung, Auswertung, Zusammenführen.
import { satzZeiten, tippsZu, verteilen } from "./ablauf.js";

export const GRUPPEN = {
  bru: { name: "Brust", farbe: "#e59c8b" },
  rue: { name: "Rücken", farbe: "#8fc0dc" },
  sch: { name: "Schultern", farbe: "#e6c67c" },
  arm: { name: "Arme", farbe: "#97cda9" },
  bau: { name: "Bauch", farbe: "#c9cf86" },
  bei: { name: "Beine", farbe: "#d3b0dc" },
};

// seite: 0 = vorne, 1 = hinten. Die Reihenfolge je Seite bestimmt, in welcher Folge die Zeilen
// neben der Figur stehen: außen liegende Muskeln zuerst, damit sich die Linien nicht kreuzen.
export const MUSKELN = {
  schulter: { name: "Schulter, vorne und seitlich", gruppe: "sch", seite: 0, teile: ["deltoids"], garmin: ["shoulderPress", "lateralRaise"] },
  bizeps: { name: "Bizeps", gruppe: "arm", seite: 0, teile: ["biceps"], garmin: ["curl"] },
  unterarm: { name: "Unterarm", gruppe: "arm", seite: 0, teile: ["forearm"], garmin: ["curl", "carry"] },
  brust: { name: "Brust", gruppe: "bru", seite: 0, teile: ["chest"], garmin: ["benchPress", "flye", "pushUp"] },
  bauch: { name: "Bauch", gruppe: "bau", seite: 0, teile: ["abs", "obliques"], garmin: ["crunch", "sitUp", "core", "legRaise", "plank"] },
  quad: { name: "Oberschenkel, vorne", gruppe: "bei", seite: 0, teile: ["quadriceps"], garmin: ["squat", "lunge", "legRaise"] },
  adduktoren: { name: "Oberschenkel, innen", gruppe: "bei", seite: 0, teile: ["adductors"], garmin: ["hipStability", "squat"] },
  nacken: { name: "Nacken", gruppe: "rue", seite: 1, teile: ["trapezius"], garmin: ["shrug"] },
  hschulter: { name: "Schulter, hinten", gruppe: "sch", seite: 1, teile: ["deltoids"], garmin: ["flye", "row", "lateralRaise"] },
  trizeps: { name: "Trizeps", gruppe: "arm", seite: 1, teile: ["triceps"], garmin: ["tricepsExtension"] },
  ruecken: { name: "Rücken", gruppe: "rue", seite: 1, teile: ["upper-back"], garmin: ["row", "pullUp"] },
  uruecken: { name: "Unterer Rücken", gruppe: "rue", seite: 1, teile: ["lower-back"], garmin: ["hyperextension", "deadlift"] },
  gesaess: { name: "Gesäß", gruppe: "bei", seite: 1, teile: ["gluteal"], garmin: ["hipRaise", "deadlift", "squat"] },
  beinbeuger: { name: "Oberschenkel, hinten", gruppe: "bei", seite: 1, teile: ["hamstring"], garmin: ["legCurl", "deadlift"] },
  waden: { name: "Waden", gruppe: "bei", seite: 1, teile: ["calves"], garmin: ["calfRaise"] },
};

export const leer = () => ({ geraete: {}, plan: {}, korrekturen: {}, ablauf: {} });
export const satzId = (trainingId, i) => `${trainingId}:${i}`;
export const aktiv = (eintraege) => Object.entries(eintraege ?? {}).filter(([, e]) => !e.weg).map(([id, e]) => ({ id, ...e }));

/** Führt zwei Stände zusammen. Je Eintrag gewinnt der jüngere, gelöscht wird nur über `weg`. */
export function zusammenfuehren(a, b) {
  const out = leer();
  for (const teil of Object.keys(out)) {
    out[teil] = { ...(a?.[teil] ?? {}) };
    for (const [id, e] of Object.entries(b?.[teil] ?? {})) {
      const alt = out[teil][id];
      if (!alt || (e.upd ?? 0) > (alt.upd ?? 0)) out[teil][id] = e;
    }
  }
  return out;
}

/** Sätze eines Trainings mit den Korrekturen des Nutzers. Garmins Rohwerte bleiben unverändert. */
export function saetze(training, korrekturen) {
  return (training.saetze ?? []).map((s) => {
    const k = korrekturen[satzId(training.id, s.i)];
    return {
      ...s,
      kg: k?.kg ?? s.kg,
      wdh: k?.wdh ?? s.wdh,
      geraet: k?.geraet ?? null,
      warm: k?.warm ?? null,
      aus: k?.aus ?? false,
      korrigiert: k?.kg != null || k?.wdh != null,
    };
  });
}

const GEWICHTE = [0.6, 0.25, 0.15];
const MAX_LAUF = 6;
const summe = (l) => l.reduce((x, y) => x + y, 0);
function logSumme(l) {
  const m = Math.max(...l);
  return m === -Infinity ? m : m + Math.log(summe(l.map((x) => Math.exp(x - m))));
}

/** Lernt aus allen Sätzen, deren Gerät der Nutzer bestätigt hat. */
export function lernen(trainings, nutzer) {
  const wissen = { geraete: {}, folge: {} };
  const g = (id) => (wissen.geraete[id] ??= { kg: [], kat: {}, n: 0, laeufe: [] });
  for (const t of [...trainings].sort((a, b) => (a.start < b.start ? -1 : 1))) {
    let vorher = "start";
    let lauf = 0;
    for (const s of saetze(t, nutzer.korrekturen)) {
      if (s.aus) continue;
      if (!s.geraet) {
        vorher = null;
        continue;
      }
      const w = g(s.geraet);
      w.n++;
      if (s.kg != null) w.kg.push(s.kg);
      (s.vorschlaege ?? []).forEach((k, i) => (w.kat[k] = (w.kat[k] ?? 0) + GEWICHTE[i]));
      if (s.geraet === vorher) w.laeufe[w.laeufe.length - 1] = ++lauf;
      else {
        w.laeufe.push((lauf = 1));
        if (vorher) {
          const f = (wissen.folge[vorher] ??= {});
          f[s.geraet] = (f[s.geraet] ?? 0) + 1;
        }
      }
      vorher = s.geraet;
    }
  }
  for (const w of Object.values(wissen.geraete)) {
    w.kg = w.kg.slice(-14);
    w.schnitt = summe(w.laeufe.slice(-8)) / Math.min(8, w.laeufe.length);
  }
  return wissen;
}

function passtZu(satz, geraet, wissen, plankg) {
  if (!geraet) return Math.log(0.02);
  const w = wissen.geraete[geraet.id];
  const grund = MUSKELN[geraet.muskel]?.garmin ?? [];
  const spitze = w ? Math.max(0.6, ...Object.values(w.kat)) : 1;
  const n = Math.min(w?.n ?? 0, 8);
  let treffer = 0;
  (satz.vorschlaege ?? []).forEach((k, i) => {
    const gelernt = (w?.kat[k] ?? 0) / spitze;
    treffer += GEWICHTE[i] * ((n * gelernt + 1.5 * (grund.includes(k) ? 1 : 0)) / (n + 1.5));
  });
  let punkte = Math.log(0.2 + treffer);
  const ueblich = [...(w?.kg ?? []), ...(plankg != null ? [plankg] : [])].filter((x) => x > 0);
  if (satz.kg > 0) {
    punkte += ueblich.length ? Math.log(0.06 + Math.max(...ueblich.map((x) => Math.exp(-0.5 * (Math.log(satz.kg / x) / 0.13) ** 2)))) : Math.log(0.25);
  }
  return punkte;
}

function bleibt(wissen, id, lauf) {
  const schnitt = wissen.geraete[id]?.schnitt;
  if (!schnitt) return [0.8, 0.5, 0.25][lauf - 1] ?? 0.1;
  const r = Math.round(schnitt);
  return lauf < r ? 0.85 : lauf === r ? 0.22 : 0.08;
}

function wechsel(wissen, von, nach, anzahl) {
  const f = wissen.folge[von] ?? {};
  return Math.log(((f[nach] ?? 0) + 0.25) / (summe(Object.values(f)) + 0.25 * anzahl));
}

/** Vorwärts-Rückwärts-Rechnung über alle Sätze: Wie wahrscheinlich ist welches Gerät bei welchem Satz? */
function rechne(liste, geraete, wissen, planTag) {
  const zustaende = [];
  for (const g of [...geraete, null]) for (let l = 1; l <= MAX_LAUF; l++) zustaende.push({ g, id: g?.id ?? "", l });
  const imPlan = planTag ? new Map(planTag.uebungen.map((u) => [u.geraet, u.kg])) : null;
  const emission = liste.map((s) => {
    const je = new Map();
    for (const g of [...geraete, null]) {
      const id = g?.id ?? "";
      let p = s.geraet ? (s.geraet === id ? 0 : -Infinity) : passtZu(s, g, wissen, imPlan?.get(id));
      if (imPlan && g) p += imPlan.has(id) ? 0.5 : -0.5;
      je.set(id, p);
    }
    return je;
  });
  const n = geraete.length + 1;
  const ueber = (a, b) => {
    if (a.id === b.id && a.g === b.g) {
      if (b.l === Math.min(a.l + 1, MAX_LAUF)) return Math.log(bleibt(wissen, a.id, a.l));
      return -Infinity;
    }
    return b.l === 1 ? Math.log(1 - bleibt(wissen, a.id, a.l)) + wechsel(wissen, a.id, b.id, n) : -Infinity;
  };
  const T = zustaende.map((a) => zustaende.map((b) => ueber(a, b)));
  const vor = [];
  liste.forEach((_, t) => {
    vor.push(
      zustaende.map((b, j) => {
        const e = emission[t].get(b.id);
        if (e === -Infinity) return e;
        if (t === 0) return b.l === 1 ? e + wechsel(wissen, "start", b.id, n) : -Infinity;
        return e + logSumme(zustaende.map((_, i) => vor[t - 1][i] + T[i][j]));
      }),
    );
  });
  const rueck = liste.map(() => zustaende.map(() => 0));
  for (let t = liste.length - 2; t >= 0; t--) {
    zustaende.forEach((_, i) => {
      rueck[t][i] = logSumme(zustaende.map((b, j) => T[i][j] + emission[t + 1].get(b.id) + rueck[t + 1][j]));
    });
  }
  const gesamt = logSumme(vor.at(-1));
  const chancen = liste.map((_, t) => {
    const je = {};
    zustaende.forEach((z, i) => (je[z.id] = (je[z.id] ?? 0) + Math.exp(vor[t][i] + rueck[t][i] - gesamt)));
    return je;
  });
  return { gesamt, chancen };
}

export const SICHER_AB = 0.8;

// So schlecht dürfen Gewicht und Bewegung zu einem Gerät passen, bevor eher eines fehlt, das niemand angetippt hat.
const OHNE_TIPP = -1.8;

/** Die Chancen je Satz, wenn im Gym angetippt wurde, welche Geräte dran waren. */
function nachTipps(training, liste, nutzer, wissen, tipps) {
  if (!tipps.length) return null;
  const zeiten = satzZeiten(training);
  const geraete = tipps.map((t) => ({ id: t.geraet, ...nutzer.geraete[t.geraet] }));
  const chancen = verteilen(
    liste.map((s) => zeiten.get(s.i)),
    tipps,
    (i, k) => {
      const s = liste[i];
      if (k == null) return s.geraet ? 0 : OHNE_TIPP;
      return s.geraet ? (s.geraet === geraete[k].id ? 0 : -Infinity) : passtZu(s, geraete[k], wissen);
    },
  );
  return {
    chancen: chancen.map((c) => {
      const je = { "": c.at(-1) };
      geraete.forEach((g, k) => (je[g.id] = (je[g.id] ?? 0) + c[k]));
      return je;
    }),
  };
}

/** Ordnet jedem Satz ein Gerät zu. Ergebnis: Satzgruppen in Trainingsreihenfolge. */
export function zuordnen(training, nutzer, wissen, tipps = []) {
  const liste = saetze(training, nutzer.korrekturen).filter((s) => !s.aus);
  if (!liste.length) return [];
  const tage = aktiv(nutzer.plan).filter((t) => t.uebungen?.length);
  // Ein Gerät ohne bestätigten Satz und ohne Platz im Plan ist nur ein Vorschlag, sonst füllt sich sein Verlauf mit geratenen Werten.
  const bekannt = new Set([...Object.keys(wissen.geraete), ...tage.flatMap((t) => t.uebungen.map((u) => u.geraet))]);
  // Die Vorlagen für freie Übungen (frei) rechnen erst mit, wenn sie benutzt wurden, sonst verwässern sie die Vorschläge.
  // Auch gelöschte Geräte behalten ihre bestätigten Sätze, neu vorgeschlagen werden sie nicht.
  const benutzt = new Set(liste.map((s) => s.geraet).filter(Boolean));
  const geraete = Object.entries(nutzer.geraete).filter(([id, g]) => (g.weg || (g.frei && !bekannt.has(id)) ? benutzt.has(id) : true)).map(([id, g]) => ({ id, ...g }));
  for (const s of liste) if (s.geraet && !nutzer.geraete[s.geraet]) s.geraet = null;
  const angetippt = nachTipps(training, liste, nutzer, wissen, tipps);
  for (const t of angetippt ? tipps : []) bekannt.add(t.geraet);
  const beste = angetippt ?? [null, ...tage].map((t) => rechne(liste, geraete, wissen, t)).sort((a, b) => b.gesamt - a.gesamt)[0];
  const gruppen = [];
  liste.forEach((s, t) => {
    const rang = Object.entries(beste.chancen[t]).filter(([id]) => id).sort((a, b) => b[1] - a[1]);
    const ohne = beste.chancen[t][""] ?? 0;
    const id = s.geraet ?? (rang.length && rang[0][1] >= ohne ? rang[0][0] : null);
    const p = s.geraet ? 1 : id ? rang[0][1] : ohne;
    const satz = { ...s, bestaetigt: !!s.geraet, geraet: id, p };
    const letzte = gruppen.at(-1);
    if (letzte && letzte.geraet === id) letzte.saetze.push(satz);
    else gruppen.push({ geraet: id, saetze: [satz], rang: {} });
    for (const [r, w] of rang) gruppen.at(-1).rang[r] = (gruppen.at(-1).rang[r] ?? 0) + w;
  });
  for (const g of gruppen) {
    if (g.geraet && !bekannt.has(g.geraet)) {
      g.geraet = null;
      for (const s of g.saetze) s.geraet = null;
    }
    g.sicher = g.geraet != null && g.saetze.every((s) => s.bestaetigt || s.p >= SICHER_AB);
    g.rang = Object.entries(g.rang).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }
  return gruppen;
}

/** Aufwärmsatz: von Hand markiert oder deutlich leichter als ein späterer Satz am selben Gerät. */
export function mitAufwaermen(liste) {
  return liste.map((s, i) => ({ ...s, warm: s.warm ?? liste.slice(i + 1).some((x) => x.kg > 0 && s.kg != null && s.kg < x.kg * 0.6) }));
}

/** Nächstes Gewicht nach oben oder unten: auf dem Stapel des Geräts, sonst um den festen Schritt. */
export function naechstesGewicht(kg, schritt, stufen) {
  const jetzt = kg ?? 0;
  if (!stufen?.length) return Math.max(0, jetzt + schritt);
  return (schritt > 0 ? stufen.find((x) => x > jetzt) : stufen.findLast((x) => x < jetzt)) ?? jetzt;
}

/** Schwerster Satz: höchstes Gewicht, bei Gleichstand mehr Wiederholungen, sonst der frühere. */
export function schwerster(liste) {
  let best = null;
  liste.forEach((s, i) => {
    if (!best || (s.kg ?? 0) > (best.kg ?? 0) || ((s.kg ?? 0) === (best.kg ?? 0) && (s.wdh ?? 0) > (best.wdh ?? 0))) best = { ...s, nr: i + 1 };
  });
  return best;
}

/** Alles, was die Oberfläche braucht: je Training die Geräte mit schwerstem Satz, je Gerät der Verlauf. */
/** `ab` blendet ältere Krafttrainings aus, sie zählen dann auch beim Lernen nicht mit. */
export function auswerten(garmin, nutzer, ab = "") {
  const kraft = (garmin?.aktivitaeten ?? []).filter((a) => a.art === "kraft" && a.start >= ab).sort((a, b) => (a.start < b.start ? 1 : -1));
  let wissen = lernen(kraft, nutzer);
  const fertig = new Map();
  const gelernt = { ...nutzer, korrekturen: { ...nutzer.korrekturen } };
  // Angetippte Trainings zuerst und der Reihe nach: Was dort sicher ist, hilft beim nächsten.
  for (const [i, t] of [...kraft.entries()].reverse()) {
    const tipps = tippsZu(t, kraft[i - 1]?.start, nutzer.ablauf).filter((x) => nutzer.geraete[x.geraet]);
    if (!tipps.length) continue;
    const gruppen = zuordnen(t, nutzer, wissen, tipps);
    fertig.set(t.id, gruppen);
    for (const g of gruppen) if (g.sicher) for (const s of g.saetze) gelernt.korrekturen[satzId(t.id, s.i)] = { ...gelernt.korrekturen[satzId(t.id, s.i)], geraet: g.geraet };
    wissen = lernen(kraft, gelernt);
  }
  const verlauf = {};
  const trainings = kraft.map((t) => {
    const gruppen = fertig.get(t.id) ?? zuordnen(t, nutzer, wissen);
    const je = new Map();
    for (const g of gruppen) {
      const k = g.geraet ?? `offen-${g.saetze[0].i}`;
      const e = je.get(k) ?? { geraet: g.geraet, saetze: [], sicher: true, rang: g.rang };
      e.saetze.push(...g.saetze);
      e.sicher &&= g.sicher;
      je.set(k, e);
    }
    const zeilen = [...je.values()].map((e) => {
      const alle = mitAufwaermen(e.saetze);
      const arbeit = alle.filter((s) => !s.warm);
      return { ...e, saetze: alle, anzahl: arbeit.length, best: schwerster(arbeit.length ? arbeit : alle) };
    });
    for (const z of zeilen) if (z.geraet) (verlauf[z.geraet] ??= []).push({ training: t.id, start: t.start, ...z });
    return { ...t, zeilen };
  });
  for (const liste of Object.values(verlauf)) {
    // Unsichere Zuordnungen verfälschen den Schnitt, solange es sichere gibt.
    const zaehlt = liste.some((v) => v.sicher) ? liste.filter((v) => v.sicher) : liste;
    const schnitt = Math.round(summe(zaehlt.map((v) => v.anzahl)) / zaehlt.length);
    for (const v of liste) v.schnitt = schnitt;
  }
  for (const t of trainings) for (const z of t.zeilen) z.von = Math.max(z.geraet ? verlauf[z.geraet][0].schnitt : z.anzahl, z.best.nr);
  for (const liste of Object.values(verlauf)) for (const v of liste) v.von = Math.max(v.schnitt, v.best.nr);
  return { trainings, verlauf };
}
