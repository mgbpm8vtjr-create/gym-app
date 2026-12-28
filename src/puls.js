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
