// Genaue Stellen am Körper. seite 0 = vorne, 1 = hinten, s = Teil in koerper.json, nur = einzelne Flächen daraus.
// y begrenzt nach Höhe, x nach Abstand von der Körpermitte (beides in Koordinaten der Figur).
export const STELLEN = {
  "brust-oben": { name: "obere Brust", seite: 0, s: "chest", y: [300, 356] },
  "brust-mitte": { name: "mittlere Brust", seite: 0, s: "chest", y: [350, 397] },
  "brust-unten": { name: "untere Brust", seite: 0, s: "chest", y: [391, 440] },
  "schulter-vorn": { name: "vordere Schulter", seite: 0, s: "deltoids", x: [0, 131] },
  "schulter-seite": { name: "seitliche Schulter", seite: 0, s: "deltoids", x: [127, 400] },
  "schulter-hinten": { name: "hintere Schulter", seite: 1, s: "deltoids" },
  rotatoren: { name: "Rotatorenmanschette", seite: 1, s: "upper-back", nur: [0, 2, 3, 4] },
  "ruecken-oben": { name: "oberer Rücken", seite: 1, s: "upper-back", nur: [0, 2, 3, 4] },
  latissimus: { name: "Latissimus", seite: 1, s: "upper-back", nur: [1, 5] },
  nacken: { name: "Nacken", seite: 1, s: "trapezius", y: [290, 350] },
  "trapez-mitte": { name: "mittlerer Trapez", seite: 1, s: "trapezius", y: [345, 480] },
  "ruecken-unten": { name: "unterer Rücken", seite: 1, s: "lower-back" },
  bizeps: { name: "Bizeps", seite: 0, s: "biceps" },
  trizeps: { name: "Trizeps", seite: 1, s: "triceps" },
  unterarm: { name: "Unterarm", seite: 0, s: "forearm" },
  bauch: { name: "gerader Bauch", seite: 0, s: "abs" },
  "bauch-seite": { name: "seitlicher Bauch", seite: 0, s: "obliques" },
  quad: { name: "Oberschenkel vorn", seite: 0, s: "quadriceps" },
  adduktoren: { name: "Oberschenkel innen", seite: 0, s: "adductors" },
  gesaess: { name: "Gesäß", seite: 1, s: "gluteal" },
  beinbeuger: { name: "Oberschenkel hinten", seite: 1, s: "hamstring" },
  waden: { name: "Waden", seite: 1, s: "calves" },
};

/** Falls am Gerät nichts Genaueres steht: [hauptsächlich, hilft mit] je Muskelgruppe. */
export const UEBLICH = {
  brust: [["brust-mitte"], ["schulter-vorn", "trizeps"]],
  schulter: [["schulter-vorn", "schulter-seite"], ["trizeps"]],
  hschulter: [["schulter-hinten"], ["ruecken-oben"]],
  ruecken: [["latissimus"], ["ruecken-oben", "bizeps"]],
  uruecken: [["ruecken-unten"], ["gesaess"]],
  nacken: [["nacken"], []],
  bizeps: [["bizeps"], ["unterarm"]],
  trizeps: [["trizeps"], []],
  unterarm: [["unterarm"], []],
  bauch: [["bauch"], []],
  quad: [["quad"], ["gesaess"]],
  adduktoren: [["adduktoren"], []],
  gesaess: [["gesaess"], ["beinbeuger"]],
  beinbeuger: [["beinbeuger"], ["gesaess"]],
  waden: [["waden"], []],
};
export const stellenVon = (g) => (g.haupt ? [g.haupt, g.hilft ?? []] : (UEBLICH[g.muskel] ?? [[], []]));

const GRUPPE = { chest: "bru", deltoids: "sch", biceps: "arm", triceps: "arm", forearm: "arm", abs: "bau", obliques: "bau", "upper-back": "rue", "lower-back": "rue", trapezius: "rue" };
/** Die Muskelgruppe (und damit die Farbe) einer Stelle. */
export const stellenGruppe = (x) => GRUPPE[STELLEN[x].s] ?? "bei";

export const TEILE = { push: "Push", pull: "Pull", beine: "Beine", bauch: "Bauch" };
const TEIL = { brust: "push", schulter: "push", trizeps: "push", bauch: "bauch", quad: "beine", adduktoren: "beine", gesaess: "beine", beinbeuger: "beine", waden: "beine" };
export const teilVon = (g) => TEIL[g.muskel] ?? (g.muskel ? "pull" : null);
