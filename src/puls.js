// Zeichnet den Puls aus der Uhr. `kurve` hat alle `schritt` Sekunden einen Wert, Aussetzer der Uhr sind leer.
const punkte = (t) => t.kurve.werte.split(",").map((w, i) => [i * t.kurve.schritt, w === "" ? null : +w]).filter(([, p]) => p != null);

/** Weiche Linie: Die Messpunkte sind Stützpunkte, die Kurve läuft durch die Mitten dazwischen. */
const linie = (p) => p.map(([x, y], i) => (i ? `Q${p[i - 1].join(" ")} ${rund((p[i - 1][0] + x) / 2)} ${rund((p[i - 1][1] + y) / 2)}` : `M${x} ${y}`)).join("") + `L${p.at(-1).join(" ")}`;
const rund = (x) => Math.round(x * 10) / 10;
const hoehe = (p, werte, oben, unten) => {
  const lo = Math.min(...werte);
  const hi = Math.max(...werte, lo + 20);
  return rund(unten - ((p - lo) / (hi - lo)) * (unten - oben));
};

export const hatPuls = (t) => !!t?.kurve && punkte(t).length > 1;

/** Ganzes Training. Jeder Satz ist ein Streifen in der Farbe seines Muskels. */
export function pulsVerlauf(t, farbeVon) {
  const B = 362;
  const H = 78;
  const p = punkte(t);
  const ende = Math.max(t.dauer ?? 0, p.at(-1)[0]);
  const x = (sek) => rund((sek / ende) * B);
  const werte = p.map(([, w]) => w);
  const saetze = t.zeilen.flatMap((z) => z.saetze.filter((s) => s.ab != null).map((s) => [s, farbeVon(z)]));
  return `<svg viewBox="0 0 ${B} ${H}" role="img" aria-label="Puls im Training, höchstens ${t.pulsMax}">${saetze
    .map(([s, f]) => {
      const b = Math.max(3, x(s.dauer));
      const x0 = Math.min(x(s.ab), B - b);
      return `<rect x="${x0}" width="${b}" height="${H - 9}" fill="${f}" opacity=".22"/><rect x="${x0}" y="${H - 7}" width="${b}" height="7" rx="1.500" fill="${f}"/>`;
    })
    .join("")}<path d="${linie(p.map(([k, w]) => [x(k), hoehe(w, werte, 6, H - 14)]))}" stroke-width="1.6"/></svg>`;
}

/** Ein Satz mit 30 Sekunden davor und 90 danach. Alle Sätze eines Trainings haben denselben Maßstab. */
export function pulsSatz(t, s, gross) {
  const B = gross ? 362 : 170;
  const H = gross ? 150 : 44;
  const x = (sek) => rund(((sek - s.ab + 30) / (Math.max(s.dauer, gross ? 0 : 45) + 120)) * B);
  const alle = punkte(t);
  const werte = alle.map(([, w]) => w);
  const p = alle.filter(([k]) => k >= s.ab - 30 && k <= s.ab + s.dauer + 90);
  if (p.length < 2) return "";
  const [a, b] = [x(s.ab), x(s.ab + s.dauer)];
  const text = gross ? `<text x="${(a + b) / 2}" y="${H - 4}" text-anchor="middle">Satz, ${s.dauer} s</text><text class="leise" x="${(b + B) / 2}" y="${H - 4}" text-anchor="middle">Pause</text>` : "";
  return `<svg class="satzpuls" viewBox="0 0 ${B} ${H}" aria-hidden="true"><rect x="${a}" width="${rund(b - a)}" height="${gross ? H - 22 : H}" rx="4" fill="var(--c)" opacity=".28"/><path d="${linie(p.map(([k, w]) => [x(k), gross ? hoehe(w, werte, 12, H - 34) : hoehe(w, werte, 4, H - 4)]))}" stroke-width="${gross ? 2.6 : 2}"/>${text}</svg>`;
}

// Fünf Farben, die auch bei Farbfehlsichtigkeit auseinanderzuhalten sind (geprüft auf --tief).
export const VERGLEICH = ["#5fe0e0", "#ff8a5c", "#3f8ff0", "#ffe08a", "#d65db1"];

/** Puls zur Sekunde k, zwischen zwei Messpunkten gemittelt. */
function zwischen(p, k) {
  const b = p.find(([q]) => q >= k) ?? p.at(-1);
  const a = p.findLast(([q]) => q <= k) ?? b;
  return a[0] === b[0] ? a[1] : a[1] + ((b[1] - a[1]) * (k - a[0])) / (b[0] - a[0]);
}

/**
 * Derselbe Satz aus mehreren Trainings übereinander. `liste`: [{ t, s, farbe, neu }], die älteste zuerst.
 * Der Satz füllt bei allen denselben Abschnitt, egal wie lange er gedauert hat. Davor und danach läuft die Zeit normal.
 */
export function pulsVergleich(liste) {
  const [B, H, links, unten, davor, pause] = [350, 212, 30, 24, 15, 60];
  const [beginn, ende] = [links + 38, links + 208];
  const x = (sek, dauer) => rund(sek < 0 ? beginn + (sek / davor) * (beginn - links) : sek <= dauer ? beginn + (sek / dauer) * (ende - beginn) : ende + ((sek - dauer) / pause) * (B - 4 - ende));
  const reihen = liste.map((e) => ({ ...e, p: punkte(e.t).map(([k, w]) => [k - e.s.ab, w]).filter(([k]) => k >= -davor && k <= e.s.dauer + pause) })).filter((r) => r.p.length > 1);
  if (!reihen.length) return "";
  const werte = reihen.flatMap((r) => r.p.map(([, w]) => w));
  const lo = Math.floor(Math.min(...werte) / 20) * 20;
  const hi = Math.max(lo + 20, Math.ceil(Math.max(...werte) / 20) * 20);
  const y = (w) => rund(H - unten - ((w - lo) / (hi - lo)) * (H - unten - 10));
  const stufen = Array.from({ length: (hi - lo) / 20 + 1 }, (_, i) => lo + i * 20);
  const text = (px, inhalt, klasse = "") => `<text class="${klasse}" x="${px}" y="${H - 5}" text-anchor="middle">${inhalt}</text>`;
  return `<svg class="vergleich" viewBox="0 0 ${B} ${H}" role="img" aria-label="Puls im Satz und in der Pause danach, ${liste.length} Trainings übereinander"><rect class="arbeit" x="${beginn}" y="10" width="${ende - beginn}" height="${H - unten - 10}"/>
${stufen.map((w) => `<path class="gitter" d="M${links} ${y(w)}H${B}"/><text x="${links - 6}" y="${y(w) + 4}" text-anchor="end">${w}</text>`).join("")}
${text((beginn + ende) / 2, "Satz", "stark")}${text((ende + B) / 2, "1 min Pause")}
${reihen
  .map((r) => {
    // Während des Satzes kräftig, davor und danach blass. Die Grenzwerte gehören zu beiden Stücken.
    const d = r.s.dauer;
    const [a, e] = [0, d].map((k) => [k, zwischen(r.p, k)]);
    const stueck = (p, klasse, dicke) => (p.length > 1 ? `<path class="kurve ${klasse}" d="${linie(p.map(([k, w]) => [x(k, d), y(w)]))}" stroke="${r.farbe}" stroke-width="${dicke}"/>` : "");
    return `${stueck([...r.p.filter(([k]) => k < 0), a], "ruhe", 1.6)}${stueck([e, ...r.p.filter(([k]) => k > d)], "ruhe", 1.6)}${stueck([a, ...r.p.filter(([k]) => k > 0 && k < d), e], "", r.neu ? 4.6 : 3.2)}`;
  })
  .join("")}</svg>`;
}

/** Der Durchschnittspuls aller Einheiten über die Zeit. `liste` mit der neuesten zuerst, `ueblich` ist das helle Feld. */
export function aufwaermVerlauf(liste, gewaehlt, ueblich) {
  const [B, H, links, unten] = [350, 212, 30, 24];
  const zeit = (a) => +new Date(a.start.replace(" ", "T"));
  const [erste, letzte] = [zeit(liste.at(-1)), zeit(liste[0])];
  const x = (ms) => rund(links + 10 + ((ms - erste) / Math.max(1, letzte - erste)) * (B - links - 24));
  const werte = [...liste.map((a) => a.puls), ...(ueblich ? [ueblich.von, ueblich.bis] : [])];
  const lo = Math.floor((Math.min(...werte) - 2) / 10) * 10;
  const hi = Math.ceil((Math.max(...werte) + 2) / 10) * 10;
  const schritt = hi - lo > 50 ? 20 : 10;
  const y = (w) => rund(H - unten - ((w - lo) / (hi - lo)) * (H - unten - 10));
  const stufen = Array.from({ length: Math.floor((hi - lo) / schritt) + 1 }, (_, i) => lo + i * schritt);
  const monate = [];
  const m = new Date(erste);
  for (m.setDate(1), m.setHours(0, 0, 0, 0); +m <= letzte; m.setMonth(m.getMonth() + 1)) monate.push([x(Math.max(erste, +m)), m.toLocaleDateString("de-DE", { month: "short" })]);
  // Bei vielen Monaten nur so viele beschriften, wie nebeneinander passen.
  const jeder = Math.ceil(monate.length / 6);
  const punkt = (a) => `<circle cx="${x(zeit(a))}" cy="${y(a.puls)}" r="${a === gewaehlt ? 7 : 5}" fill="${a === gewaehlt ? "#ff8a5c" : "#5fe0e0"}"/>`;
  return `<svg class="vergleich" viewBox="0 0 ${B} ${H}" role="img" aria-label="Puls im Schnitt bei ${liste.length} Einheiten">${ueblich ? `<rect class="arbeit" x="${links}" y="${y(ueblich.bis)}" width="${B - links}" height="${rund(y(ueblich.von) - y(ueblich.bis))}"/>` : ""}
${stufen.map((w) => `<path class="gitter" d="M${links} ${y(w)}H${B}"/><text x="${links - 6}" y="${y(w) + 4}" text-anchor="end">${w}</text>`).join("")}
${monate.filter((_, i) => i % jeder === 0).filter(([px], i, l) => !i || px - l[i - 1][0] > 30).map(([px, n]) => `<text x="${Math.min(px, B - 30)}" y="${H - 5}">${n}</text>`).join("")}
${liste.filter((a) => a !== gewaehlt).map(punkt).join("")}${punkt(gewaehlt)}</svg>`;
}

/** Mehrere Einheiten auf dem Crosstrainer vom Start an übereinander. `liste`: [{ t, farbe }], die wichtigste zuerst. */
export function aufwaermKurven(liste) {
  const [B, H, links, unten] = [350, 212, 30, 24];
  const reihen = liste.map((e) => ({ ...e, p: punkte(e.t) }));
  const werte = reihen.flatMap((r) => r.p.map(([, w]) => w));
  const lo = Math.floor(Math.min(...werte) / 20) * 20;
  const hi = Math.max(lo + 20, Math.ceil(Math.max(...werte) / 20) * 20);
  const ende = Math.ceil(Math.max(...reihen.map((r) => r.p.at(-1)[0])) / 300 - 0.1) * 300;
  const x = (sek) => rund(links + (Math.min(sek, ende) / ende) * (B - links - 6));
  const y = (w) => rund(H - unten - ((w - lo) / (hi - lo)) * (H - unten - 10));
  const stufen = Array.from({ length: (hi - lo) / 20 + 1 }, (_, i) => lo + i * 20);
  const marken = Array.from({ length: ende / 300 + 1 }, (_, i) => i * 300).filter((_, i, l) => i % Math.ceil(l.length / 6) === 0);
  return `<svg class="vergleich" viewBox="0 0 ${B} ${H}" role="img" aria-label="Pulskurven von ${liste.length} Einheiten übereinander">${stufen.map((w) => `<path class="gitter" d="M${links} ${y(w)}H${B}"/><text x="${links - 6}" y="${y(w) + 4}" text-anchor="end">${w}</text>`).join("")}
${marken.map((m) => `<text x="${x(m)}" y="${H - 5}" text-anchor="${m === 0 ? "start" : m === ende ? "end" : "middle"}">${m / 60}${m === ende ? " min" : ""}</text>`).join("")}
${[...reihen].reverse().map((r) => `<path class="kurve" d="${linie(r.p.map(([k, w]) => [x(k), y(w)]))}" stroke="${r.farbe}" stroke-width="${r === reihen[0] ? 3.4 : 2}"/>`).join("")}</svg>`;
}
