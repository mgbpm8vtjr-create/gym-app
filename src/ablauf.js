// Verteilt die Sätze eines Trainings auf die Geräte, die im Gym angetippt wurden.
// Fest steht nur die Reihenfolge. Die Uhrzeit eines Tipps ist ein Hinweis, denn er kommt oft erst nach dem Satz.

const MIN = 60_000;
// So viele Sätze macht man an einem Gerät: meistens zwei.
const ANZAHL = [-Infinity, -1.8, 0, -1.6, -2.8, -4, -5, -6, -7];
const FREMD = -3; // Sätze an einem Gerät, das niemand angetippt hat
const AUSGELASSEN = -6; // angetippt, aber keinen Satz gemacht
const SPAET = -1.2; // Tipp erst nach dem ersten Satz
const ZU_FRUEH = -5; // Tipp, bevor am Gerät davor der letzte Satz begonnen hat

const plus = (a, b) => {
  const m = Math.max(a, b);
  return m === -Infinity ? m : m + Math.log(Math.exp(a - m) + Math.exp(b - m));
};

/** Beginn und Ende jedes Satzes als Uhrzeit. Ohne Aufzeichnung der Uhr aus Dauer und Pause gerechnet. */
export function satzZeiten(training) {
  const start = +new Date(training.start.replace(" ", "T"));
  let sek = 0;
  return new Map(
    (training.saetze ?? []).map((s) => {
      const von = s.ab ?? sek;
      sek = von + (s.dauer ?? 0) + (s.pause ?? 0);
      return [s.i, { von: start + von * 1000, bis: start + (von + (s.dauer ?? 0)) * 1000 }];
    }),
  );
}

/** Die angetippten Geräte zu einem Training, in ihrer Reihenfolge: [{ geraet, zeit }]. Nachgetragene haben keine Zeit. */
export function tippsZu(training, naechsterStart, ablauf) {
  const start = +new Date(training.start.replace(" ", "T"));
  const ende = start + (training.dauer ?? 0) * 1000;
  const bis = Math.min(ende + 6 * 60 * MIN, naechsterStart ? +new Date(naechsterStart.replace(" ", "T")) - 45 * MIN : Infinity);
  const alle = Object.values(ablauf ?? {}).filter((a) => !a.weg && a.geraete?.length);
  // Ein nachgetragener Ablauf gilt allein, er enthält schon, was im Gym angetippt wurde.
  const eigener = alle.filter((a) => a.training === training.id);
  return (eigener.length ? eigener : alle.filter((a) => a.training == null && a.beginn >= start - 45 * MIN && a.beginn <= bis))
    .sort((a, b) => a.beginn - b.beginn)
    .flatMap((a) => a.geraete)
    .map((g) => ({ geraet: g.geraet, zeit: g.zeit && g.zeit <= ende ? g.zeit : null }));
}

/**
 * Wie wahrscheinlich gehört welcher Satz zu welchem Tipp? `saetze`: [{ von, bis }], `passt(satzNr, tippNr)` ist der
 * Logarithmus, wie gut Gewicht und Bewegung zum Gerät passen (tippNr null: zu keinem). Liefert je Satz die Chancen aller Tipps,
 * an letzter Stelle „keines davon“.
 */
export function verteilen(saetze, tipps, passt) {
  const [n, m] = [saetze.length, tipps.length];
  const summen = Array.from({ length: m + 1 }, (_, k) => {
    const s = [0];
    for (let i = 0; i < n; i++) s.push(s[i] + passt(i, k < m ? k : null));
    return s;
  });
  const stueck = (k, a, e) => (summen[k][e] === -Infinity ? -Infinity : summen[k][e] - summen[k][a]);
  const zeit = (k, a) => {
    const t = tipps[k].zeit;
    if (t == null) return 0;
    if (a && t < saetze[a - 1].von) return ZU_FRUEH;
    return t > saetze[a].bis ? SPAET : 0;
  };
  // Knoten: k Tipps erledigt, e Sätze verteilt, z = gerade kam ein Stück ohne Gerät.
  const nr = (k, e, z) => (k * (n + 1) + e) * 2 + z;
  const kanten = [];
  for (let k = 0; k <= m; k++)
    for (let a = 0; a <= n; a++) {
      for (let e = a + 1; e <= n; e++) kanten.push([nr(k, a, 0), nr(k, e, 1), FREMD + stueck(m, a, e), m, a, e]);
      if (k === m) continue;
      for (const z of [0, 1]) {
        kanten.push([nr(k, a, z), nr(k + 1, a, 0), AUSGELASSEN, null, a, a]);
        for (let e = a + 1; e <= Math.min(n, a + ANZAHL.length - 1); e++) kanten.push([nr(k, a, z), nr(k + 1, e, 0), ANZAHL[e - a] + stueck(k, a, e) + zeit(k, a), k, a, e]);
      }
    }
  // Jede Kante führt zu einem höheren Knoten, also reicht je ein Durchlauf in beide Richtungen.
  kanten.sort((x, y) => x[0] - y[0]);
  const vor = Array(nr(m, n, 1) + 1).fill(-Infinity);
  const rueck = [...vor];
  vor[0] = 0;
  for (const [von, zu, p] of kanten) vor[zu] = plus(vor[zu], vor[von] + p);
  rueck[nr(m, n, 0)] = rueck[nr(m, n, 1)] = 0;
  for (const [von, zu, p] of [...kanten].reverse()) rueck[von] = plus(rueck[von], rueck[zu] + p);
  const chancen = saetze.map(() => Array(m + 1).fill(0));
  if (rueck[0] === -Infinity) return null;
  for (const [von, zu, p, k, a, e] of kanten) {
    if (k == null) continue;
    const w = Math.exp(vor[von] + p + rueck[zu] - rueck[0]);
    if (w > 0) for (let i = a; i < e; i++) chancen[i][k] += w;
  }
  return chancen;
}
