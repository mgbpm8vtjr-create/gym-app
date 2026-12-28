import KOERPER from "./koerper.json";
import { naechstesGewicht, GRUPPEN, MUSKELN, aktiv, auswerten, leer, satzId, zusammenfuehren } from "./logik.js";
import { Fehler, abgleichen, foto, fotoAblegen, lies, schreib, verbinden, allesVergessen } from "./speicher.js";
import { VERGLEICH, hatPuls, pulsSatz, pulsVergleich, pulsVerlauf } from "./puls.js";
import { STELLEN, TEILE, stellenVon, teilVon } from "./stellen.js";

const $ = (s, w = document) => w.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const zahl = (x, stellen = 2) => (x == null ? "–" : x.toLocaleString("de-DE", { maximumFractionDigits: stellen }));
const lesen = (s) => {
  const x = parseFloat(String(s).replace(",", "."));
  return Number.isFinite(x) && x >= 0 ? x : null;
};
const datum = (s) => new Date(s.replace(" ", "T"));
const lang = (s) => datum(s).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
const mittel = (s) => datum(s).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short", year: datum(s).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
const kurz = (s) => datum(s).toLocaleDateString("de-DE", { day: "numeric", month: "numeric" });
const minuten = (s) => `${Math.round((s ?? 0) / 60)} min`;
const satzText = (n) => (n === 1 ? "1 Satz" : `${n} Sätze`);
const kennung = () => crypto.randomUUID().slice(0, 8);

const svg = (d) => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true">${d}</svg>`;
const I = {
  neu: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20.5 2.500v5h-5"/></svg>`,
  links: svg('<path d="M15 4l-8 8 8 8"/>'),
  rechts: svg('<path d="M9 4l8 8-8 8"/>'),
  zu: svg('<path d="M5 5l14 14M19 5L5 19"/>'),
  hoch: svg('<path d="M4 15l8-8 8 8"/>'),
  runter: svg('<path d="M4 9l8 8 8-8"/>'),
  weg: svg('<path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13"/>'),
};

// Ältere Trainings hat niemand zugeordnet, sie bleiben in garmin.json, erscheinen aber nicht.
const AB = "2026-12-22";
const Z = { garmin: null, nutzer: leer(), stand: null, zugang: null, a: { trainings: [], verlauf: {} }, seite: "uebersicht", t: 0, planTag: null, bearbeiten: false, laeuft: false };
let blatt = null; // Funktion, die das offene Blatt zeichnet
const geraete = () => aktiv(Z.nutzer.geraete).sort((a, b) => !a.nummer - !b.nummer || (a.nummer ?? "").localeCompare(b.nummer ?? "", "de", { numeric: true }) || a.name.localeCompare(b.name, "de"));
const vollName = (g) => [g.nummer, g.name].filter(Boolean).join(" ");
const mitNummer = (g) => esc(vollName(g));
const geraet = (id) => (Z.nutzer.geraete[id] ? { id, ...Z.nutzer.geraete[id] } : null);
const gruppeVon = (g) => MUSKELN[g?.muskel]?.gruppe;
const farbe = (g) => (gruppeVon(g) ? `--c:${GRUPPEN[gruppeVon(g)].farbe}` : "");

// ---------- Daten ändern ----------

let warten;
async function aendern(teil, id, neu) {
  const alt = Z.nutzer[teil][id];
  Z.nutzer[teil][id] = { ...alt, ...neu, upd: Math.max(Date.now(), (alt?.upd ?? 0) + 1) };
  await sichern();
}
async function sichern() {
  Z.a = auswerten(Z.garmin, Z.nutzer, AB);
  zeichnen();
  await schreib("nutzer", Z.nutzer);
  clearTimeout(warten);
  warten = setTimeout(() => holen(false), 1200);
}

let nochmal = null; // wartender Abgleich, mit seinem Wunsch nach einer Meldung
async function holen(sagen) {
  if (Z.laeuft) return void (nochmal = { sagen: sagen || nochmal?.sagen });
  if (!Z.zugang) return;
  Z.laeuft = true;
  kopfStand();
  const vorher = Z.a.trainings[0]?.id;
  try {
    await abgleichen();
    await laden();
    if (sagen) melden(Z.a.trainings[0]?.id !== vorher ? "Neues Training geladen" : "Kein neues Training");
    if (Z.a.trainings[0]?.id !== vorher) Z.t = 0;
  } catch (e) {
    if (!(e instanceof Fehler)) console.error(e);
    if (sagen || e.status === 401) melden(e.status === 0 ? "Kein Netz. Du siehst den gespeicherten Stand." : e.message);
  }
  Z.laeuft = false;
  zeichnen();
  if (nochmal) {
    const { sagen: auch } = nochmal;
    nochmal = null;
    holen(auch);
  }
}

async function laden() {
  const [garmin, nutzer, stand, zugang] = await Promise.all(["garmin", "nutzer", "stand", "zugang"].map(lies));
  // Was währenddessen getippt wurde, steht schon in Z.nutzer und darf nicht verloren gehen.
  Object.assign(Z, { garmin, stand, zugang, nutzer: zusammenfuehren(Z.nutzer, nutzer ?? leer()) });
  Z.a = auswerten(garmin, Z.nutzer, AB);
}

let meldungsZeit;
function melden(text) {
  $("#meldung").textContent = text;
  clearTimeout(meldungsZeit);
  meldungsZeit = setTimeout(() => ($("#meldung").textContent = ""), 3500);
}

// ---------- Bausteine ----------

function punkte(z, bis = 6) {
  const text = `Satz ${z.best.nr} von ${z.von}`;
  if (z.von > bis) return `<span class="punkte text" aria-label="${text}">${z.best.nr} von ${z.von}</span>`;
  return `<span class="punkte" role="img" aria-label="${text}">${Array.from({ length: z.von }, (_, i) => `<i class="${i + 1 === z.best.nr ? "bolzen" : ""}"></i>`).join("")}</span>`;
}

function standText() {
  if (Z.laeuft) return "Lädt";
  if (!Z.stand?.zeit) return "Laden";
  const d = new Date(Z.stand.zeit);
  return `Stand ${d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("de-DE", { day: "numeric", month: "numeric" })}`;
}
const standKnopf = () => `<button class="stand ${Z.laeuft ? "laeuft" : ""}" data-a="holen" aria-label="${standText()}, jetzt aktualisieren">${standText()}${I.neu}</button>`;
function kopfStand() {
  const k = $(".stand");
  if (k) k.outerHTML = standKnopf();
}

const kopf = (titel, unter = "", rechts = "") => `<header class="kopf"><div class="wechsel"><h1>${titel}</h1>${rechts}</div><div class="zeile"><span>${unter}</span>${standKnopf()}</div></header>`;

function figur(seite, y, hell) {
  const k = KOERPER[seite ? "Back" : "Front"];
  const grob = { head: "hell", hands: "hell", feet: "hell", hair: "haar" };
  return `<g transform="translate(-12 ${y - 16}) scale(.262) translate(${seite ? -724 : 0} 0)">${k.outline.map((d) => `<path class="haut" d="${d}"/>`).join("")}${k.parts
    .flatMap((p) => p.p.map((d) => `<path class="m ${grob[p.s] ?? ""}" d="${d}" ${hell[p.s] ? `data-m="${seite}-${p.s}" style="fill:${hell[p.s]}"` : ""}/>`))
    .join("")}</g>`;
}

// ---------- Puls ----------

const wert = (zahlText, text) => `<span><b>${zahlText ?? "–"}</b>${text}</span>`;
function pulsStreifen(t, davor) {
  if (!hatPuls(t)) return "";
  const vorher = davor?.belastung ? `, ${kurz(davor.start)}: ${davor.belastung}` : "";
  return `<section class="puls">${pulsVerlauf(t, (z) => GRUPPEN[gruppeVon(geraet(z.geraet))]?.farbe ?? "#fff")}<div class="werte">${wert(t.puls, "Puls im Schnitt")}${wert(t.pulsMax, "höchster Puls")}${t.belastung ? wert(t.belastung, `Belastung${vorher}`) : ""}</div></section>`;
}

/** Vergleicht Satz 1, 2, 3 … über die letzten fünf Trainings mit diesem Gerät. */
function vergleich(v) {
  const mit = v
    .filter((e) => e.sicher)
    .map((e) => ({ e, t: Z.a.trainings.find((x) => x.id === e.training) }))
    .filter(({ t }) => hatPuls(t))
    // Die Farbe hängt am Training, nicht am Platz in der Liste. So bleibt sie, wenn ein neues dazukommt.
    .map((m, i, alle) => ({ ...m, farbe: VERGLEICH[(alle.length - 1 - i) % VERGLEICH.length] }))
    .slice(0, VERGLEICH.length);
  if (mit.length < 2) return "";
  const anzahl = Math.max(...mit.map(({ e }) => e.saetze.length));
  const nr = Math.min(Z.vergleichSatz ?? 0, anzahl - 1);
  const liste = mit.map(({ e, t, farbe }, i) => ({ t, s: e.saetze[nr], farbe, neu: i === 0 })).filter(({ s }) => s?.puls && s.dauer);
  return `<section class="abstand"><h2>Puls im Vergleich</h2>
<div class="satzwahl">${Array.from({ length: anzahl }, (_, i) => `<button data-a="vergleichSatz" data-x="${i}" aria-pressed="${i === nr}">Satz ${i + 1}</button>`).join("")}</div>
<div class="feld">${pulsVergleich([...liste].reverse())}</div><p class="hinweis">Im hellen Feld arbeitest du am Satz. Es ist bei jedem Training gleich breit, damit du die Kurven vergleichen kannst. Wie lange der Satz wirklich gedauert hat, steht unter „Dauer“.</p>
<table class="legende"><thead><tr><th>Training</th><th>Satz ${nr + 1}</th><th>Dauer</th><th>höchster Puls</th></tr></thead><tbody>${liste.map(({ t, s, farbe }) => `<tr><td><i style="background:${farbe}"></i>${mittel(t.start).replace(/ \d{4}$/, "")}</td><td>${zahl(s.kg)} × ${s.wdh}</td><td>${s.dauer} s</td><td>${s.puls.max}</td></tr>`).join("")}</tbody></table></section>`;
}

function satzAnsicht(training, i) {
  return () => {
    const t = Z.a.trainings.find((x) => x.id === training);
    const z = t?.zeilen.find((x) => x.saetze.some((s) => s.i === i));
    const nr = z?.saetze.findIndex((s) => s.i === i);
    const s = z?.saetze[nr];
    if (!s?.puls) return null;
    const g = geraet(z.geraet);
    return `<div style="${farbe(g)}">${titel(g ? mitNummer(g) : "Satz")}
<div class="gross">${zahl(s.kg)}<i>kg</i><u>× ${s.wdh}</u></div><p class="satztext">Satz ${nr + 1} von ${z.saetze.length}, ${mittel(t.start)}</p>
<h3 class="pulstitel">Puls</h3>${pulsSatz(t, s, true)}
<div class="werte drei">${wert(s.puls.start, "beim Start")}${wert(s.puls.max, "höchster")}${wert(s.puls.danach, "nach 1 min Pause")}</div>
<button class="knopf weit abstand" data-a="satz" data-x="${training}" data-i="${i}">Satz korrigieren</button></div>`;
  };
}

// ---------- Übersicht ----------

const FIGUR = 346;
const REIHE = 68;
// Lange Namen stehen in zwei Zeilen und brauchen mehr Platz.
const zweizeilig = (name) => name.length > (innerWidth > 396 ? 21 : 19);
const zeilenhoehe = (name) => REIHE + (zweizeilig(name) ? 14 : 0);
function uebersicht() {
  const { trainings } = Z.a;
  if (!trainings.length) return kopf("Übersicht") + (Z.zugang ? `<p class="hinweis abstand">Noch keine Krafttrainings da. Sobald dein Mac bei Garmin nachgesehen hat, erscheinen sie hier.</p>` : willkommen());
  Z.t = Math.min(Z.t, trainings.length - 1);
  const t = trainings[Z.t];
  const cross = (Z.garmin.aktivitaeten ?? []).filter((a) => a.art === "crosstrainer" && a.start.slice(0, 10) === t.start.slice(0, 10));
  const unter = [`Kraft ${minuten(t.dauer)}`, ...(cross.length ? [`Crosstrainer ${minuten(cross.reduce((s, a) => s + (a.dauer ?? 0), 0))}`] : [])].join(", ");
  const pfeile = `<div class="pfeile"><button data-a="training" data-x="${Z.t + 1}" aria-label="Früheres Training" ${Z.t + 1 < trainings.length ? "" : "disabled"}>${I.links}</button><button data-a="training" data-x="${Z.t - 1}" aria-label="Späteres Training" ${Z.t ? "" : "disabled"}>${I.rechts}</button></div>`;

  const folge = Object.keys(MUSKELN);
  const zugeordnet = t.zeilen.map((z) => ({ ...z, g: geraet(z.geraet) })).filter((z) => MUSKELN[z.g?.muskel]);
  const rest = t.zeilen.filter((z) => !zugeordnet.some((x) => x.saetze === z.saetze));
  const hell = [{}, {}];
  for (const z of zugeordnet) for (const teil of MUSKELN[z.g.muskel].teile) hell[MUSKELN[z.g.muskel].seite][teil] = GRUPPEN[gruppeVon(z.g)].farbe;
  let y0 = 8;
  let figuren = "";
  let reihen = "";
  for (const seite of [0, 1]) {
    const hier = zugeordnet.filter((z) => MUSKELN[z.g.muskel].seite === seite).sort((a, b) => folge.indexOf(a.g.muskel) - folge.indexOf(b.g.muskel));
    const hoehe = Math.max(FIGUR, hier.reduce((h, z) => h + zeilenhoehe(vollName(z.g)), 0) + 6);
    figuren += figur(seite, y0, hell[seite]);
    reihen += hier
      .map(
        (z) => `<button class="reihe" data-seite="${seite}" data-muskel="${z.g.muskel}" data-oben="${y0}" data-hoehe="${hoehe}" data-zeile="${zeilenhoehe(vollName(z.g))}" style="${farbe(z.g)}" data-a="${z.sicher ? "geraet" : "pruefen"}" data-x="${z.sicher ? z.geraet : z.saetze[0].i}">
<span class="n ${zweizeilig(vollName(z.g)) ? "lang" : ""}">${mitNummer(z.g).replace(" (", " <br>(")}</span><span class="w">${zahl(z.best.kg)}<i>kg</i><u>× ${z.best.wdh}</u>${z.sicher ? punkte(z, 3) : `<span class="marke">Prüfen</span>`}</span></button>`,
      )
      .join("");
    y0 += hoehe + 6;
  }
  const fehler = Z.stand?.fehler ? `<p class="warnung">Der Mac konnte bei Garmin nichts holen. ${esc(Z.stand.fehler)}</p>` : "";
  return (
    kopf(lang(t.start), unter, pfeile) +
    fehler +
    pulsStreifen(t, trainings[Z.t + 1]) +
    `<div class="karte" style="height:${y0}px"><svg class="fig" aria-hidden="true">${figuren}<g class="linien"></g></svg>${reihen}</div>` +
    (rest.length
      ? `<h2 class="abstand">Noch ohne Gerät</h2><div class="liste">${rest
          .map(
            (z) =>
              `<button class="eintrag" data-a="pruefen" data-x="${z.saetze[0].i}"><span class="mitte"><b>${geraet(z.geraet) ? mitNummer(geraet(z.geraet)) : satzText(z.saetze.length)}</b><small>${z.saetze.map((s) => `${zahl(s.kg)} × ${s.wdh}`).join(", ")}</small></span><span class="marke">Prüfen</span></button>`,
          )
          .join("")}</div>`
      : "")
  );
}

/** Setzt die Zeilen neben die Figur und zieht die Linien zum Muskel. Braucht das fertige Layout. */
function linienZiehen() {
  const karte = $(".karte");
  if (!karte) return;
  const rahmen = karte.getBoundingClientRect();
  const links = 200;
  const je = {};
  for (const r of karte.querySelectorAll(".reihe")) (je[r.dataset.seite] ??= []).push(r);
  let linien = "";
  for (const reihen of Object.values(je)) {
    const oben = +reihen[0].dataset.oben;
    const hoehe = +reihen[0].dataset.hoehe;
    const zaehler = {};
    const ziele = reihen.map((r) => {
      const { seite, teile } = MUSKELN[r.dataset.muskel];
      const mitte = 362 * 0.262 - 12;
      const kaesten = teile.flatMap((m) => [...karte.querySelectorAll(`[data-m="${seite}-${m}"]`)].map((e) => e.getBoundingClientRect())).filter((b) => b.x + b.width / 2 - rahmen.x > mitte);
      const x0 = Math.min(...kaesten.map((b) => b.left)) - rahmen.x;
      const x1 = Math.max(...kaesten.map((b) => b.right)) - rahmen.x;
      const o = Math.min(...kaesten.map((b) => b.top)) - rahmen.y;
      const u = Math.max(...kaesten.map((b) => b.bottom)) - rahmen.y;
      const gleiche = reihen.filter((q) => q.dataset.muskel === r.dataset.muskel).length;
      const nr = (zaehler[r.dataset.muskel] = (zaehler[r.dataset.muskel] ?? 0) + 1);
      return { x: x0 + (x1 - x0) * (0.7 - (0.35 * (nr - 1)) / Math.max(1, gleiche)), y: o + ((u - o) * nr) / (gleiche + 1) };
    });
    const zeilen = reihen.map((r) => +r.dataset.zeile);
    const ys = [];
    ziele.forEach((z, i) => ys.push(Math.max(i ? ys[i - 1] + zeilen[i - 1] : oben + 10, z.y - 44)));
    for (let i = ys.length - 1, grenze = oben + hoehe; i >= 0; i--) ys[i] = Math.min(ys[i], (grenze -= zeilen[i]));
    reihen.forEach((r, i) => {
      r.style.top = `${ys[i]}px`;
      r.style.left = `${links}px`;
      linien += `<path class="linie" d="M${ziele[i].x} ${ziele[i].y}L178 ${ys[i] + 10}H193"/><circle class="punkt" cx="${ziele[i].x}" cy="${ziele[i].y}" r="3.2"/>`;
    });
  }
  $(".linien", karte).innerHTML = linien;
}

// ---------- Plan ----------

const letzterWert = (id) => {
  const v = Z.a.verlauf[id]?.[0];
  return v ? `${zahl(v.best.kg)} kg × ${v.best.wdh}` : "noch nie";
};
function plan() {
  const tage = aktiv(Z.nutzer.plan).sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0));
  const tag = tage.find((t) => t.id === Z.planTag);
  if (!tag) {
    return (
      kopf("Trainingsplan") +
      (tage.length
        ? `<div class="liste">${tage.map((t) => `<button class="eintrag" data-a="tag" data-x="${t.id}"><span class="mitte"><b>${esc(t.name)}</b><small>${t.uebungen.length ? t.uebungen.map((u) => esc(geraet(u.geraet)?.name ?? "Gelöschtes Gerät")).join(", ") : "Noch keine Übungen"}</small></span>${I.rechts}</button>`).join("")}</div>`
        : `<p class="hinweis abstand">Leg einen Trainingstag an, zum Beispiel „Oberkörper“. Der Plan hilft der App auch, deine Geräte richtig zu erkennen.</p>`) +
      `<button class="knopf weit abstand" data-a="tagNeu">Trainingstag anlegen</button>` +
      (Z.a.trainings[0] ? `<button class="knopf weit" data-a="tagAus">Letztes Training als Tag übernehmen</button>` : "")
    );
  }
  const zurueck = `<div class="pfeile"><button data-a="tagZu" aria-label="Zurück zu allen Tagen">${I.links}</button></div>`;
  if (!Z.bearbeiten) {
    return (
      kopf(esc(tag.name), satzText(tag.uebungen.reduce((s, u) => s + (u.saetze ?? 0), 0)), zurueck) +
      `<div class="liste">${tag.uebungen
        .map((u) => {
          const g = geraet(u.geraet);
          return `<button class="eintrag" style="${farbe(g)}" data-a="geraet" data-x="${u.geraet}"><span class="farbe"></span><span class="mitte"><b>${esc(g?.name ?? "Gelöschtes Gerät")}</b><small>${satzText(u.saetze ?? 0)}, zuletzt ${letzterWert(u.geraet)}</small></span><span class="zahl">${zahl(u.kg)}<small>× ${u.wdh ?? "–"}</small></span></button>`;
        })
        .join("")}</div><button class="knopf weit abstand" data-a="bearbeiten">Tag bearbeiten</button>`
    );
  }
  return (
    kopf("Tag bearbeiten") +
    `<label>Name<input data-w="tagName" value="${esc(tag.name)}" maxlength="40"></label>` +
    tag.uebungen
      .map(
        (u, i) => `<div class="uebung"><div class="oben"><b>${esc(geraet(u.geraet)?.name ?? "Gelöschtes Gerät")}</b>
<button data-a="uebungHoch" data-x="${i}" aria-label="Nach oben" ${i ? "" : "disabled"}>${I.hoch}</button><button data-a="uebungRunter" data-x="${i}" aria-label="Nach unten" ${i < tag.uebungen.length - 1 ? "" : "disabled"}>${I.runter}</button><button data-a="uebungWeg" data-x="${i}" aria-label="Übung entfernen">${I.weg}</button></div>
<div class="felder">${[["saetze", "Sätze", "numeric"], ["wdh", "Wiederh.", "numeric"], ["kg", "Gewicht in kg", "decimal"]].map(([f, n, m]) => `<label>${n}<input data-w="uebung" data-i="${i}" data-f="${f}" inputmode="${m}" value="${u[f] == null ? "" : zahl(u[f])}"></label>`).join("")}</div></div>`,
      )
      .join("") +
    `<button class="knopf weit" data-a="uebungNeu">Übung hinzufügen</button><button class="knopf voll weit" data-a="fertig">Fertig</button><button class="knopf weg weit" data-a="tagWeg">Trainingstag löschen</button>`
  );
}
const aktTag = () => ({ id: Z.planTag, ...Z.nutzer.plan[Z.planTag] });
const uebungen = (fn) => {
  const liste = aktTag().uebungen.map((u) => ({ ...u }));
  fn(liste);
  return aendern("plan", Z.planTag, { uebungen: liste });
};

// ---------- Geräte ----------

const bildTag = (g, klasse) => (g.foto ? `<img class="${klasse} ${g.foto.startsWith("produkt-") ? "produkt" : ""}" data-foto="${esc(g.foto)}" alt="">` : "");
function geraeteSeite() {
  const alle = geraete();
  const teile = [...Object.entries(TEILE), [null, "Ohne Muskelgruppe"]].map(([k, name]) => [k, name, alle.filter((g) => teilVon(g) === k)]);
  const zeile = (g) => {
    const alt = Z.a.verlauf[g.id];
    const v = alt?.find((e) => e.sicher) ?? alt?.[0];
    return `<button class="ueb ${v ? "" : "neu"}" style="${farbe(g)}" data-a="geraet" data-x="${g.id}"><b class="nr">${esc(g.nummer ?? "")}</b><span class="n">${esc(g.name)}</span>${v ? `<span class="w"><span>${zahl(v.best.kg)}<u>× ${v.best.wdh}</u></span>${punkte(v)}</span>` : ""}</button>`;
  };
  return (
    kopf("Alle Übungen", "kg × Wiederholungen, zuletzt") +
    teile
      .filter(([k, , l]) => k || l.length)
      .map(([k, name, l]) => {
        const mit = l.filter((g) => Z.a.verlauf[g.id]?.length);
        const ohne = l.filter((g) => !mit.includes(g));
        const auf = Z.auf === name;
        return `<section class="teil"><button class="kopfteil" data-a="aufklappen" data-x="${name}" aria-expanded="${auf}" ${ohne.length ? "" : "disabled"}><h2>${name}</h2>${ohne.length ? `<span>${auf ? "weniger" : `${ohne.length} weitere`}</span>${auf ? I.hoch : I.runter}` : ""}</button>${mit.map(zeile).join("") || (ohne.length ? "" : `<p class="nochnichts">Noch keine Übung</p>`)}${auf ? ohne.map(zeile).join("") : ""}</section>`;
      })
      .join("") +
    `<button class="knopf weit abstand" data-a="geraetNeu">Gerät hinzufügen</button>`
  );
}

/** Körper von vorn und hinten, nur die trainierten Stellen sind farbig. */
function stellenBild(g) {
  const [haupt, hilft] = stellenVon(g).map((l) => l.filter((x) => STELLEN[x]));
  if (!haupt.length) return "";
  const alle = [...hilft.map((x) => [x, "hilft"]), ...haupt.map((x) => [x, "haupt"])];
  const beine = teilVon(g) === "beine";
  const seiten = [0, 1].filter((s) => alle.some(([x]) => STELLEN[x].seite === s));
  const [y0, h] = beine ? [600, 760] : [135, 590];
  const bild = (seite) => {
    const k = KOERPER[seite ? "Back" : "Front"];
    const mitte = seite ? 1083 : 364;
    const b = beine ? 350 : 620;
    const grob = { head: "hell", hands: "hell", feet: "hell", hair: "haar" };
    const flaechen = alle
      .filter(([x]) => STELLEN[x].seite === seite)
      .map(([x, art]) => {
        const st = STELLEN[x];
        const pfade = k.parts.find((p) => p.s === st.s).p.filter((_, i) => !st.nur || st.nur.includes(i));
        const [oben, unten] = st.y ?? [0, 1500];
        const [innen, aussen] = st.x ?? [0, 500];
        // Die Grenzen verlaufen leicht gebogen wie die Muskelfasern, links und rechts gespiegelt.
        const rand = (v) => (vx) => `${mitte + vx * v} `;
        const flaeche = [-1, 1]
          .map((v) => {
            const X = rand(v);
            return st.x
              ? `<path d="M${X(innen)}${oben}L${X(aussen)}${oben}V${unten}L${X(innen)}${unten}Z" transform="rotate(${v * -14} ${mitte + v * 129} 350)"/>`
              : `<path d="M${X(0)}${oben + 8}Q${X(60)}${oben + 6} ${X(120)}${oben - 12}L${X(500)}${oben - 12}V${unten - 12}L${X(120)}${unten - 12}Q${X(60)}${unten + 6} ${X(0)}${unten + 8}Z"/>`;
          })
          .join("");
        return `<clipPath id="st-${x}">${pfade.map((d) => `<path d="${d}"/>`).join("")}</clipPath><g class="${art}" clip-path="url(#st-${x})">${flaeche}</g>`;
      })
      .join("");
    return `<svg class="fig" viewBox="${mitte - b / 2} ${y0} ${b} ${h}">${k.outline.map((d) => `<path class="haut" d="${d}"/>`).join("")}${k.parts.flatMap((p) => p.p.map((d) => `<path class="m ${grob[p.s] ?? ""}" d="${d}"/>`)).join("")}${flaechen}${k.parts.flatMap((p) => p.p.map((d) => `<path class="kante" d="${d}"/>`)).join("")}</svg>`;
  };
  const text = (l) => l.map((x) => STELLEN[x].name).join(", ").replace(/^./, (c) => c.toUpperCase());
  return `<div class="stellen"><div class="koerper ${beine ? "tief" : ""}">${seiten.map((s) => `<figure>${bild(s)}<figcaption>${s ? "hinten" : "vorn"}</figcaption></figure>`).join("")}</div>
<p><i class="haupt"></i><b>${text(haupt)}</b></p>${hilft.length ? `<p><i class="hilft"></i><span>Hilft mit: ${hilft.map((x) => STELLEN[x].name).join(", ")}</span></p>` : ""}</div>`;
}

function verlaufBild(v) {
  const liste = v.slice(0, 12).reverse();
  if (liste.length < 2) return "";
  const B = 420;
  const H = 150;
  const werte = liste.map((x) => x.best.kg ?? 0);
  const min = Math.min(...werte);
  const max = Math.max(...werte);
  const x = (i) => 14 + (i * (B - 60)) / (liste.length - 1);
  const y = (w) => (max === min ? H / 2 : 30 + ((max - w) * (H - 64)) / (max - min));
  const letzter = liste.length - 1;
  const spitze = werte.indexOf(max);
  const zeigen = new Set([letzter, spitze]);
  return `<svg class="verlauf" viewBox="0 0 ${B} ${H}" role="img" aria-label="Schwerster Satz je Training: ${liste.map((l) => `${kurz(l.start)} ${zahl(l.best.kg)} kg`).join(", ")}">
<path d="M${werte.map((w, i) => `${x(i)} ${y(w)}`).join("L")}" fill="none" stroke="var(--c)" stroke-width="2.5" stroke-linejoin="round"/>
${werte.map((w, i) => `<circle cx="${x(i)}" cy="${y(w)}" r="5" fill="var(--c)" stroke="var(--grund)" stroke-width="2"/>`).join("")}
${[...zeigen].map((i) => `<text x="${x(i)}" y="${y(werte[i]) - 12}" text-anchor="${i === 0 ? "start" : "middle"}">${zahl(werte[i])} kg</text>`).join("")}
<text class="achse" x="8" y="${H - 4}">${kurz(liste[0].start)}</text><text class="achse" x="${x(letzter)}" y="${H - 4}" text-anchor="middle">${kurz(liste[letzter].start)}</text></svg>`;
}

const titel = (t) => `<div class="titel"><h2>${t}</h2><button class="zu" data-a="zu" aria-label="Schließen">${I.zu}</button></div>`;

function geraetBlatt(id) {
  return () => {
    const g = geraet(id);
    if (!g || g.weg) return null;
    const v = Z.a.verlauf[id] ?? [];
    const v0 = v[0];
    return `<div style="${farbe(g)}">${titel(mitNummer(g))}
${v0 ? `<div class="gross">${zahl(v0.best.kg)}<i>kg</i><u>× ${v0.best.wdh}</u></div><p class="satztext">${punkte(v0)}Satz ${v0.best.nr} von ${v0.von}, ${mittel(v0.start)}</p>` : `<p class="hinweis">Mit diesem Gerät gibt es noch keinen Satz.</p>`}
${stellenBild(g)}
${g.notiz ? `<p class="hinweis" style="color:#fff;white-space:pre-line">${esc(g.notiz.replace(/^Muskeln:.*\n?/m, "").trim())}</p>` : ""}
${g.marke ? `<p class="hinweis">${esc(g.marke)}</p>` : ""}
${verlaufBild(v)}
${v
  .map((e) => {
    const t = Z.a.trainings.find((x) => x.id === e.training);
    const mitPuls = hatPuls(t);
    const knopf = (s) => {
      const text = `${zahl(s.kg)} × ${s.wdh}`;
      const klasse = `satz ${s.i === e.best.i ? "best" : ""} ${s.warm ? "warm" : ""}`;
      const sagen = `${zahl(s.kg)} Kilo, ${s.wdh} Wiederholungen${s.warm ? ", Aufwärmsatz" : ""}`;
      return mitPuls && s.puls
        ? `<button class="pulszeile" data-a="satzAnsicht" data-x="${e.training}" data-i="${s.i}" aria-label="${sagen}, höchster Puls ${s.puls.max}"><span class="${klasse}">${text}</span>${pulsSatz(t, s, false)}<span class="hoch"><b>${s.puls.max}</b>höchster Puls</span></button>`
        : `<button class="${klasse}" data-a="satz" data-x="${e.training}" data-i="${s.i}" aria-label="${sagen}, korrigieren">${text}</button>`;
    };
    return `<div class="tag"><h3>${mittel(e.start)}${e.sicher ? "" : ", Zuordnung unsicher"}</h3><div class="saetze">${e.saetze.map(knopf).join("")}</div></div>`;
  })
  .join("")}
${v.length ? `<p class="hinweis">Tippe einen Satz an, um ihn genau zu sehen oder zu korrigieren.</p>` : ""}
${bildTag(g, "gfoto")}
${vergleich(v)}
<button class="knopf weit abstand" data-a="geraetBearbeiten" data-x="${id}">Gerät bearbeiten</button></div>`;
  };
}

const MARKEN = ["Dr. Wolff", "gym80", "Hammer Strength", "Hoist", "Life Fitness", "Milon", "Nautilus", "Schnell", "Technogym"];
let entwurf = null;
function geraetFormular() {
  const g = entwurf;
  return `${titel(g.id ? "Gerät bearbeiten" : "Neues Gerät")}
${bildTag(g, "gfoto")}
<label class="knopf weit">${g.foto ? "Anderes Foto" : "Foto aufnehmen"}<input type="file" accept="image/*" data-w="foto" hidden></label>
<label>Name<input data-w="g" data-f="name" value="${esc(g.name)}" maxlength="60" placeholder="Brustpresse"></label>
<label>Muskelgruppe<select data-w="g" data-f="muskel"><option value="">Bitte wählen</option>${Object.entries(MUSKELN).map(([k, m]) => `<option value="${k}" ${g.muskel === k ? "selected" : ""}>${m.name}</option>`).join("")}</select></label>
<label>Nummer am Gerät<input data-w="g" data-f="nummer" value="${esc(g.nummer)}" maxlength="12"></label>
<label>Marke<input data-w="g" data-f="marke" value="${esc(g.marke)}" maxlength="40" list="marken"></label><datalist id="marken">${MARKEN.map((m) => `<option value="${m}">`).join("")}</datalist>
<label>Notiz<textarea data-w="g" data-f="notiz" maxlength="400" placeholder="Sitz auf 4, Lehne auf 2">${esc(g.notiz)}</textarea></label>
<button class="knopf voll weit abstand" data-a="geraetSpeichern">Gerät speichern</button>
${g.id ? `<button class="knopf weg weit" data-a="geraetWeg">Gerät löschen</button>` : ""}`;
}

// ---------- Zuordnung und Korrektur ----------

function wahlKnoepfe(rang, aktion, gewaehlt) {
  const alle = geraete();
  const vorn = rang.filter((id) => alle.some((g) => g.id === id)).slice(0, 3);
  const knopf = (g) => `<button class="knopf" style="${farbe(g)}" data-a="${aktion}" data-x="${g.id}"><span class="farbe" style="height:28px"></span><span>${mitNummer(g)}</span>${g.id === gewaehlt ? "<small>Vorschlag</small>" : ""}</button>`;
  const rest = alle.filter((g) => !vorn.includes(g.id));
  return `<div class="wahl">${vorn.map((id) => knopf(geraet(id))).join("")}</div>${rest.length ? `<h2 class="abstand">Andere Geräte</h2><div class="wahl">${rest.map(knopf).join("")}</div>` : ""}<button class="knopf weit" data-a="geraetNeu">Neues Gerät anlegen</button>`;
}

let gewaehlt = null; // { training, i: [Satznummern] }
function pruefBlatt(training, erster) {
  return () => {
    const t = Z.a.trainings.find((x) => x.id === training);
    const z = t?.zeilen.find((x) => x.saetze.some((s) => s.i === erster));
    if (!z) return null;
    gewaehlt = { training, i: z.saetze.map((s) => s.i) };
    return `${titel("Welches Gerät war das?")}<div class="saetze">${z.saetze.map((s) => `<span class="satz">${zahl(s.kg)} × ${s.wdh}</span>`).join("")}</div>${wahlKnoepfe(z.rang, "zuordnen", z.geraet)}`;
  };
}

let satzEntwurf = null;
function satzOeffnen(training, i) {
  const t = Z.a.trainings.find((x) => x.id === training);
  const z = t?.zeilen.find((x) => x.saetze.some((s) => s.i === i));
  const s = z?.saetze.find((x) => x.i === i);
  if (!s) return;
  satzEntwurf = { training, i, kg: s.kg, wdh: s.wdh, warm: !!s.warm, warmVorher: !!s.warm, geraet: z.geraet, roh: t.saetze.find((x) => x.i === i) };
  oeffnen(satzBlatt);
}
function satzBlatt() {
  const s = satzEntwurf;
  const feld = (f, name, schritt) => `<label>${name}<span class="zaehler"><button type="button" data-a="schritt" data-f="${f}" data-x="${-schritt}" aria-label="${name} verringern">−</button><input data-w="satz" data-f="${f}" inputmode="decimal" value="${s[f] == null ? "" : zahl(s[f])}" aria-label="${name}"><button type="button" data-a="schritt" data-f="${f}" data-x="${schritt}" aria-label="${name} erhöhen">+</button></span></label>`;
  return `${titel("Satz korrigieren")}
${feld("kg", "Gewicht in kg", 2.5)}${feld("wdh", "Wiederholungen", 1)}
<p class="hinweis">Garmin sagt: ${zahl(s.roh.kg)} kg × ${s.roh.wdh}</p>
<label>Gerät<select data-w="satz" data-f="geraet"><option value="">Kein Gerät</option>${geraete().map((g) => `<option value="${g.id}" ${g.id === s.geraet ? "selected" : ""}>${mitNummer(g)}</option>`).join("")}</select></label>
<label class="schalter">Aufwärmsatz<input type="checkbox" data-w="satz" data-f="warm" ${s.warm ? "checked" : ""}></label>
<button class="knopf voll weit" data-a="satzSpeichern">Satz speichern</button>
<button class="knopf weg weit" data-a="satzWeg">Satz ausblenden</button>`;
}

// ---------- Andere Aktivitäten und Verbindung ----------

const zeile = (a) => `<div class="eintrag"><span class="mitte"><b>${mittel(a.start)}</b><small>${[a.puls && `Puls ${a.puls}, höchstens ${a.pulsMax ?? "–"}`, a.distanz && `${zahl(a.distanz / 1000, 1)} km`].filter(Boolean).join(", ")}</small></span><span class="zahl">${Math.round((a.dauer ?? 0) / 60)}<small>min</small></span></div>`;
function andere() {
  const alle = Z.garmin?.aktivitaeten ?? [];
  const ausgeblendet = Object.entries(Z.nutzer.korrekturen).filter(([, k]) => k.aus);
  return (
    kopf("Andere") +
    [["crosstrainer", "Crosstrainer"], ["kiten", "Kiten"], ["ski", "Ski"], ["rad", "Rad"]]
      .map(([art, name]) => [name, alle.filter((a) => a.art === art)])
      .filter(([, l]) => l.length)
      .map(([name, l]) => `<h2 class="abstand">${name}</h2><div class="liste" style="margin-top:4px">${l.slice(0, Z.mehr === name ? 200 : 4).map(zeile).join("")}</div>${l.length > 4 && Z.mehr !== name ? `<button class="knopf weit" data-a="mehr" data-x="${name}">Alle ${l.length} zeigen</button>` : ""}`)
      .join("") +
    (ausgeblendet.length ? `<button class="knopf weit abstand" data-a="einblenden">${ausgeblendet.length === 1 ? "1 ausgeblendeten Satz" : `${ausgeblendet.length} ausgeblendete Sätze`} zurückholen</button>` : "") +
    `<h2 class="abstand">Verbindung</h2>` +
    (Z.zugang ? `<p class="hinweis">${Z.stand?.zeit ? `Dein Mac hat zuletzt am ${new Date(Z.stand.zeit).toLocaleString("de-DE", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} Uhr bei Garmin nachgesehen.` : "Dein Mac hat noch nicht bei Garmin nachgesehen."}</p>${Z.stand?.fehler ? `<p class="warnung">${esc(Z.stand.fehler)}</p>` : ""}<div class="nebenbei"><button class="knopf" data-a="zugangNeu">Zugangscode ändern</button><button class="knopf weg" data-a="abmelden">Abmelden</button></div>` : willkommen())
  );
}

const willkommen = () => `<p class="hinweis abstand">Füge den Zugangscode ein, den du bei GitHub angelegt hast. Er bleibt auf diesem Gerät.</p>
<label>Zugangscode<input type="password" id="code" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
<button class="knopf voll weit" data-a="verbinden">Verbinden</button>`;

// ---------- Zeichnen ----------

const SEITEN = { uebersicht: ["Übersicht", uebersicht], geraete: ["Übungen", geraeteSeite], plan: ["Plan", plan], andere: ["Andere", andere] };
const bilder = new Map();

async function fotosEinsetzen(wo) {
  for (const img of wo.querySelectorAll("[data-foto]")) {
    const name = img.dataset.foto;
    try {
      if (!bilder.has(name)) {
        const b = await foto(name);
        if (b) bilder.set(name, URL.createObjectURL(b));
      }
      if (bilder.has(name)) img.src = bilder.get(name);
    } catch {
      img.style.visibility = "hidden"; // ohne Netz noch nicht geladen
    }
  }
}

function zeichnen() {
  const tippt = document.activeElement;
  // Während jemand in ein Feld schreibt, nicht darunter neu aufbauen.
  if (!(tippt?.matches?.("#seite input, #seite textarea, #seite select") && !zeichnen.zwang)) {
    $("#seite").innerHTML = SEITEN[Z.seite][1]();
    linienZiehen();
    fotosEinsetzen($("#seite"));
  }
  $("#nav").innerHTML = Object.entries(SEITEN).map(([k, [n]]) => `<button data-a="seite" data-x="${k}" ${k === Z.seite ? 'aria-current="page"' : ""}>${n}</button>`).join("");
  if (blatt && !tippt?.matches?.("#blatt input, #blatt textarea, #blatt select")) blattZeichnen();
}
function neuZeichnen() {
  zeichnen.zwang = true;
  zeichnen();
  zeichnen.zwang = false;
}
function blattZeichnen() {
  const inhalt = blatt?.();
  if (!inhalt) return schliessen();
  const alt = $(".blatt");
  const oben = alt?.scrollTop ?? 0;
  if (alt) alt.innerHTML = inhalt;
  else {
    $("#blatt").innerHTML = `<div class="schleier" data-a="zu"></div><div class="blatt" role="dialog" aria-modal="true" tabindex="-1">${inhalt}</div>`;
    $(".blatt").focus({ preventScroll: true });
  }
  $(".blatt").scrollTop = oben;
  document.body.style.overflow = "hidden";
  fotosEinsetzen($("#blatt"));
}
function oeffnen(fn) {
  blatt = fn;
  $("#blatt").innerHTML = "";
  blattZeichnen();
}
function schliessen() {
  blatt = null;
  $("#blatt").innerHTML = "";
  document.body.style.overflow = "";
}

// ---------- Aktionen ----------

const A = {
  seite: (x) => {
    Object.assign(Z, { seite: x, planTag: null, bearbeiten: false });
    neuZeichnen();
    scrollTo(0, 0);
  },
  holen: () => holen(true),
  training: (x) => {
    Z.t = +x;
    zeichnen();
  },
  geraet: (x) => geraet(x) && !geraet(x).weg && oeffnen(geraetBlatt(x)),
  pruefen: (x) => oeffnen(pruefBlatt(Z.a.trainings[Z.t].id, +x)),
  zu: schliessen,
  zuordnen: async (x) => {
    const { training, i } = gewaehlt;
    schliessen();
    for (const n of i) Z.nutzer.korrekturen[satzId(training, n)] = { ...Z.nutzer.korrekturen[satzId(training, n)], geraet: x, upd: Date.now() };
    await sichern();
    melden(`Gemerkt: ${geraet(x).name}`);
  },
  satz: (x, d) => satzOeffnen(+x, +d.i),
  schritt: (x, d) => {
    satzEntwurf[d.f] = naechstesGewicht(satzEntwurf[d.f], +x, d.f === "kg" ? geraet(satzEntwurf.geraet)?.stufen : null);
    blattZeichnen();
  },
  satzSpeichern: async () => {
    const s = satzEntwurf;
    const id = satzId(s.training, s.i);
    const neu = { ...Z.nutzer.korrekturen[id] };
    // Nur echte Abweichungen von Garmin merken.
    neu.kg = s.kg !== s.roh.kg ? (s.kg ?? undefined) : undefined;
    neu.wdh = s.wdh !== s.roh.wdh ? (s.wdh ?? undefined) : undefined;
    neu.geraet = s.geraet || undefined;
    if (s.warm !== s.warmVorher) neu.warm = s.warm;
    schliessen();
    await aendern("korrekturen", id, neu);
    melden("Satz gespeichert");
  },
  satzWeg: async () => {
    const s = satzEntwurf;
    schliessen();
    await aendern("korrekturen", satzId(s.training, s.i), { aus: true });
    melden("Satz ausgeblendet. Zurückholen kannst du ihn unter „Andere“.");
  },
  einblenden: async () => {
    for (const [id, k] of Object.entries(Z.nutzer.korrekturen)) if (k.aus) Z.nutzer.korrekturen[id] = { ...k, aus: false, upd: Date.now() };
    await sichern();
  },
  geraetNeu: () => {
    entwurf = { name: "", muskel: "", nummer: "", marke: "", notiz: "", fuer: blatt ? gewaehlt : null };
    oeffnen(geraetFormular);
  },
  geraetBearbeiten: (x) => {
    entwurf = { ...geraet(x) };
    oeffnen(geraetFormular);
  },
  geraetSpeichern: async () => {
    const { id: alt, fuer, upd, ...g } = entwurf;
    g.name = g.name.trim();
    if (!g.name) return melden("Gib dem Gerät einen Namen.");
    if (!g.muskel) return melden("Wähle eine Muskelgruppe.");
    const id = alt ?? kennung();
    schliessen();
    if (fuer) for (const n of fuer.i) Z.nutzer.korrekturen[satzId(fuer.training, n)] = { ...Z.nutzer.korrekturen[satzId(fuer.training, n)], geraet: id, upd: Date.now() };
    // Eine andere Muskelgruppe macht die genaue Stelle hinfällig.
    if (alt && Z.nutzer.geraete[alt].muskel !== g.muskel) g.haupt = g.hilft = null;
    if (!Z.a.verlauf[id]?.length) Z.auf = TEILE[teilVon(g)];
    await aendern("geraete", id, g);
    melden("Gerät gespeichert");
  },
  geraetWeg: async (x, d, knopf) => {
    if (!sicher(knopf, "Wirklich löschen? Noch einmal tippen")) return;
    const id = entwurf.id;
    schliessen();
    await aendern("geraete", id, { weg: true });
    melden("Gerät gelöscht");
  },
  tag: (x) => {
    Z.planTag = x;
    neuZeichnen();
    scrollTo(0, 0);
  },
  tagZu: () => {
    Z.planTag = null;
    neuZeichnen();
  },
  tagNeu: async () => {
    Object.assign(Z, { planTag: kennung(), bearbeiten: true });
    await aendern("plan", Z.planTag, { name: "Neuer Tag", uebungen: [], pos: Date.now() });
  },
  tagAus: async () => {
    const t = Z.a.trainings[0];
    Object.assign(Z, { planTag: kennung(), bearbeiten: true });
    await aendern("plan", Z.planTag, {
      name: datum(t.start).toLocaleDateString("de-DE", { weekday: "long" }),
      pos: Date.now(),
      uebungen: t.zeilen.filter((z) => z.geraet).map((z) => ({ geraet: z.geraet, saetze: z.von, wdh: z.best.wdh, kg: z.best.kg })),
    });
  },
  tagWeg: async (x, d, knopf) => {
    if (!sicher(knopf, "Wirklich löschen? Noch einmal tippen")) return;
    const id = Z.planTag;
    Object.assign(Z, { planTag: null, bearbeiten: false });
    await aendern("plan", id, { weg: true });
  },
  bearbeiten: () => {
    Z.bearbeiten = true;
    neuZeichnen();
  },
  fertig: () => {
    Z.bearbeiten = false;
    neuZeichnen();
    scrollTo(0, 0);
  },
  uebungNeu: () => {
    gewaehlt = null;
    oeffnen(() => `${titel("Welche Übung?")}${wahlKnoepfe([], "uebungDazu")}`);
  },
  uebungDazu: (x) => {
    schliessen();
    const v = Z.a.verlauf[x]?.[0];
    return uebungen((l) => l.push({ geraet: x, saetze: v?.schnitt ?? 3, wdh: v?.best.wdh ?? 10, kg: v?.best.kg ?? null }));
  },
  uebungHoch: (x) => uebungen((l) => l.splice(+x - 1, 0, ...l.splice(+x, 1))),
  uebungRunter: (x) => uebungen((l) => l.splice(+x + 1, 0, ...l.splice(+x, 1))),
  uebungWeg: (x) => uebungen((l) => l.splice(+x, 1)),
  vergleichSatz: (x) => {
    Z.vergleichSatz = +x;
    zeichnen();
  },
  satzAnsicht: (x, d) => oeffnen(satzAnsicht(+x, +d.i)),
  aufklappen: (x) => {
    Z.auf = Z.auf === x ? null : x;
    zeichnen();
  },
  mehr: (x) => {
    Z.mehr = x;
    zeichnen();
  },
  verbinden: async (x, d, knopf) => {
    const feld = knopf.parentElement.querySelector("#code");
    const code = feld.value.trim();
    if (!code) return melden("Füge zuerst den Zugangscode ein.");
    knopf.textContent = "Verbinde";
    try {
      await verbinden(code);
      feld.blur();
      schliessen();
      navigator.storage?.persist?.();
      await laden();
      Z.seite = "uebersicht";
      neuZeichnen();
      await holen(true);
    } catch (e) {
      knopf.textContent = "Verbinden";
      melden(e.message);
    }
  },
  zugangNeu: () => oeffnen(() => `${titel("Zugangscode ändern")}${willkommen()}`),
  abmelden: async (x, d, knopf) => {
    if (!sicher(knopf, "Noch einmal tippen")) return;
    await allesVergessen();
    location.reload();
  },
};

function sicher(knopf, text) {
  if (knopf.dataset.sicher) return true;
  knopf.dataset.sicher = 1;
  knopf.textContent = text;
  return false;
}

document.addEventListener("click", (e) => {
  const k = e.target.closest("[data-a]");
  if (k && !k.disabled) A[k.dataset.a]?.(k.dataset.x, k.dataset, k);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && blatt) schliessen();
  if (e.key === "Enter" && e.target.id === "code") e.target.closest("main,.blatt").querySelector('[data-a="verbinden"]').click();
});
document.addEventListener("input", (e) => {
  const { w, f } = e.target.dataset;
  if (w === "g") entwurf[f] = e.target.value;
  if (w === "satz") satzEntwurf[f] = f === "warm" ? e.target.checked : f === "geraet" ? e.target.value : lesen(e.target.value);
});
document.addEventListener("change", async (e) => {
  const { w, f, i } = e.target.dataset;
  const wert = e.target.value;
  if (w === "tagName") aendern("plan", Z.planTag, { name: wert.trim() || "Ohne Namen" });
  if (w === "uebung") uebungen((l) => (l[+i][f] = lesen(wert)));
  if (w === "foto" && e.target.files[0]) {
    try {
      entwurf.foto = await fotoAblegen(e.target.files[0], entwurf.id ?? kennung());
      e.target.blur();
      blattZeichnen();
    } catch {
      melden("Dieses Foto lässt sich nicht öffnen.");
    }
  }
});
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && holen(false));
addEventListener("online", () => holen(false));
addEventListener("resize", linienZiehen);

(async () => {
  await laden();
  await document.fonts?.ready;
  zeichnen();
  document.fonts?.ready.then(linienZiehen);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  holen(false);
})();
