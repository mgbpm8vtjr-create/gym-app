// Lokaler Speicher (IndexedDB) und Abgleich mit dem privaten GitHub-Bereich.
import { leer, zusammenfuehren } from "./logik.js";

const REPO = "gym-daten";
const API = "https://api.github.com";

let dbVersprechen;
const db = () =>
  (dbVersprechen ??= new Promise((ok, nein) => {
    const r = indexedDB.open("gym", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => nein(r.error);
  }));
const kv = async (modus, fn) => {
  const s = (await db()).transaction("kv", modus).objectStore("kv");
  return new Promise((ok, nein) => {
    const r = fn(s);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => nein(r.error);
  });
};
export const lies = (k) => kv("readonly", (s) => s.get(k));
export const schreib = (k, v) => kv("readwrite", (s) => s.put(v, k));
export const allesVergessen = () => kv("readwrite", (s) => s.clear());

const zuBase64 = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

export class Fehler extends Error {
  constructor(text, status) {
    super(text);
    this.status = status;
  }
}

async function ruf(code, pfad, o = {}) {
  let res;
  try {
    res = await fetch(API + pfad, {
      ...o,
      cache: "no-store",
      headers: { Authorization: `Bearer ${code}`, "X-GitHub-Api-Version": "2022-11-28", Accept: "application/vnd.github+json", ...o.headers },
    });
  } catch {
    throw new Fehler("Kein Netz", 0);
  }
  if (res.ok) return res;
  if (res.status === 401) throw new Fehler("Der Zugangscode gilt nicht mehr. Hinterlege unter „Andere“ einen neuen.", 401);
  throw new Fehler(`GitHub antwortet nicht wie erwartet (${res.status}).`, res.status);
}

/** Prüft einen neuen Zugangscode und merkt ihn sich erst, wenn er funktioniert. */
export async function verbinden(code) {
  const { login } = await (await ruf(code, "/user")).json();
  try {
    await ruf(code, `/repos/${login}/${REPO}/contents/`);
  } catch (e) {
    if (e.status === 404 || e.status === 403) throw new Fehler(`Der Zugangscode darf „${REPO}“ nicht öffnen. Prüfe, ob du beim Anlegen dieses Repository ausgewählt hast.`, e.status);
    throw e;
  }
  await schreib("zugang", { code, login });
}

const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Holt Neues, führt Korrekturen zusammen und lädt eigene Änderungen hoch. Liefert den aktuellen Stand. */
export async function abgleichen() {
  const zugang = await lies("zugang");
  if (!zugang) return null;
  const basis = `/repos/${zugang.login}/${REPO}/contents/`;
  const roh = (datei) => ruf(zugang.code, basis + datei, { headers: { Accept: "application/vnd.github.raw+json" } });

  for (let versuch = 0; ; versuch++) {
    const dateien = Object.fromEntries((await (await ruf(zugang.code, basis)).json()).map((f) => [f.name, f.sha]));
    const shas = (await lies("shas")) ?? {};

    for (const name of ["garmin", "stand"]) {
      const sha = dateien[`${name}.json`];
      if (sha && sha !== shas[name]) {
        await schreib(name, await (await roh(`${name}.json`)).json());
        shas[name] = sha;
      }
    }

    const fotos = (await lies("fotosOffen")) ?? [];
    for (const name of [...fotos]) {
      const blob = await lies(`foto:${name}`);
      if (blob) {
        try {
          await ruf(zugang.code, `${basis}fotos/${name}`, { method: "PUT", body: JSON.stringify({ message: "Foto", content: await zuBase64(blob) }) });
        } catch (e) {
          if (e.status !== 422) throw e; // 422: liegt schon dort
        }
      }
      await schreib("fotosOffen", ((await lies("fotosOffen")) ?? []).filter((f) => f !== name));
    }
    // Ein Foto-Upload ist selbst ein Commit. nutzer.json bleibt davon unberührt, ihre sha gilt weiter.

    const shaNutzer = dateien["nutzer.json"];
    let fern = await lies("nutzerFern");
    if (shaNutzer && (shaNutzer !== shas.nutzer || !fern)) {
      fern = await (await roh("nutzer.json")).json();
      shas.nutzer = shaNutzer;
      await schreib("nutzerFern", fern);
    }
    await schreib("shas", shas);

    // Erst hier den lokalen Stand lesen: In der Zwischenzeit kann jemand weitergetippt haben.
    const vereint = zusammenfuehren(fern ?? leer(), (await lies("nutzer")) ?? leer());
    await schreib("nutzer", vereint);
    if (fern && gleich(sortiert(vereint), sortiert(fern))) break;
    try {
      const inhalt = new Blob([JSON.stringify(vereint, null, 1) + "\n"]);
      const res = await ruf(zugang.code, `${basis}nutzer.json`, {
        method: "PUT",
        body: JSON.stringify({ message: "Änderung in der App", content: await zuBase64(inhalt), sha: shaNutzer }),
      });
      shas.nutzer = (await res.json()).content.sha;
      await schreib("nutzerFern", vereint);
      await schreib("shas", shas);
      break;
    } catch (e) {
      // Das andere Gerät war schneller: neu laden, neu zusammenführen, noch einmal.
      if ((e.status === 409 || e.status === 422) && versuch < 4) continue;
      throw e;
    }
  }
  await schreib("geprueft", Date.now());
}

function sortiert(x) {
  if (Array.isArray(x)) return x.map(sortiert);
  if (x && typeof x === "object") return Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortiert(x[k])]));
  return x;
}

export async function foto(name) {
  const da = await lies(`foto:${name}`);
  if (da) return da;
  const zugang = await lies("zugang");
  if (!zugang) return null;
  const res = await ruf(zugang.code, `/repos/${zugang.login}/${REPO}/contents/fotos/${name}`, { headers: { Accept: "application/vnd.github.raw+json" } });
  const blob = new Blob([await res.arrayBuffer()], { type: "image/jpeg" });
  await schreib(`foto:${name}`, blob);
  return blob;
}

/** Verkleinert ein Foto und legt es lokal ab. Hochgeladen wird es beim nächsten Abgleich. */
export async function fotoAblegen(datei, geraetId) {
  const bild = await createImageBitmap(datei, { imageOrientation: "from-image" });
  const f = Math.min(1, 1000 / Math.max(bild.width, bild.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bild.width * f);
  c.height = Math.round(bild.height * f);
  c.getContext("2d").drawImage(bild, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.82));
  const name = `${geraetId}-${Date.now().toString(36)}.jpg`;
  await schreib(`foto:${name}`, blob);
  await schreib("fotosOffen", [...((await lies("fotosOffen")) ?? []), name]);
  return name;
}
