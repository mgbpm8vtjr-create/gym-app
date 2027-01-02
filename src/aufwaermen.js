/** Der übliche Puls beim Aufwärmen: der mittlere Wert und der Bereich, in dem vier von fünf Einheiten liegen. Ab fünf anderen Einheiten. */
export function ueblicherPuls(alle, ohne) {
  const p = alle.filter((a) => a !== ohne).map((a) => a.puls).sort((a, b) => a - b);
  if (p.length < 5) return null;
  const bei = (teil) => {
    const i = (p.length - 1) * teil;
    return Math.round(p[Math.floor(i)] + (p[Math.ceil(i)] - p[Math.floor(i)]) * (i % 1));
  };
  return { mitte: bei(0.5), von: bei(0.1), bis: bei(0.9) };
}
