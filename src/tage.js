// Welcher Trainingstag passt als Nächstes, und mit welchen Geräten? Push, Pull, dann Beine oder Core.
import { teilVon } from "./stellen.js";

// Die Folge der Muskeln je Tag. Nie zweimal derselbe hintereinander.
export const TAGE = {
  push: { name: "Push", folge: ["brust", "schulter", "brust", "trizeps", "brust", "schulter"] },
  pull: { name: "Pull", folge: ["ruecken", "bizeps", "ruecken", "hschulter", "ruecken", "nacken"] },
  beine: { name: "Beine", folge: ["quad", "beinbeuger", "gesaess", "waden", "adduktoren"] },
  bauch: { name: "Core", folge: ["bauch", "uruecken", "bauch"] },
};

/** Der Tag, zu dem die meisten Sätze eines Trainings gehören. */
export function hauptteil(training, geraete) {
  const n = {};
  for (const z of training.zeilen) {
    const teil = z.sicher && geraete[z.geraet] ? teilVon(geraete[z.geraet]) : null;
    if (teil) n[teil] = (n[teil] ?? 0) + z.saetze.length;
  }
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** `trainings` mit dem neuesten zuerst. Liefert den passenden Tag, die Alternative dazu und wie oft die Beine ausgefallen sind. */
export function naechsterTag(trainings, geraete) {
  const teile = trainings.map((t) => hauptteil(t, geraete)).filter(Boolean);
  // Ausgelassen heißt: Core statt Beine, oder nach Pull gleich wieder Push.
  const seitBeinen = teile.slice(0, teile.includes("beine") ? teile.indexOf("beine") : undefined);
  const ausgelassen = seitBeinen.filter((t, i) => t === "bauch" || (t === "push" && seitBeinen[i + 1] === "pull")).length;
  if (teile[0] === "push") return { tag: "pull", oder: null, ausgelassen };
  if (teile[0] === "pull") return { tag: "beine", oder: "bauch", ausgelassen };
  return { tag: "push", oder: null, ausgelassen };
}

/** Je Muskel der Folge das Gerät, das am längsten nicht dran war. Ohne Verlauf kommen die Geräte so, wie sie in der Liste stehen. */
export function vorschlag(tag, liste, verlauf) {
  const zuletzt = (g) => verlauf[g.id]?.find((v) => v.sicher)?.start ?? null;
  const vomTag = liste.filter((g) => TAGE[tag].folge.includes(g.muskel));
  const benutzt = vomTag.filter(zuletzt);
  const auswahl = [...(benutzt.length ? benutzt : vomTag)].sort((a, b) => ((zuletzt(a) ?? "") < (zuletzt(b) ?? "") ? -1 : (zuletzt(a) ?? "") > (zuletzt(b) ?? "") ? 1 : 0));
  const out = [];
  for (const muskel of TAGE[tag].folge) {
    const g = auswahl.find((x) => x.muskel === muskel && !out.includes(x));
    if (g) out.push(g);
  }
  return out;
}
