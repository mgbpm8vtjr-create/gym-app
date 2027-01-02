// Holt neue Trainings über Garmins offizielle Personal API und schreibt sie in die Datendateien.
// Läuft auf dem Mac. Gegenüber Garmin nur lesend. Schlüssel und Zugangscode liegen im macOS-Schlüsselbund.
// garmin.json gehört allein diesem Skript, nutzer.json (Plan, Geräte, Korrekturen) fasst es nicht an.
import { Decoder, Stream } from "@garmin/fitsdk";
import { unzipSync } from "fflate";
import { execFileSync } from "node:child_process";

const BASIS = process.env.GARMIN_BASE ?? "https://personal.connectapi.garmin.com";
const GITHUB = process.env.GITHUB_BASE ?? "https://api.github.com";
const REPO = "gym-daten";
const SEITE = 100;
const MAX_SEITEN = 10;

/** Welche Garmin-Typen die App zeigt. Alles andere bleibt draußen. */
export function art(typ = "") {
  if (typ === "strength_training") return "kraft";
  if (typ === "elliptical") return "crosstrainer";
  if (/kite/.test(typ)) return "kiten";
  if (/ski|snowboard/.test(typ) && !/water|jet/.test(typ)) return "ski";
  if (/cycling|biking|bmx|cyclocross/.test(typ)) return "rad";
  return null;
}

async function anfrage(pfad, optionen) {
  const res = await fetch(new URL(pfad, BASIS), { ...optionen, signal: AbortSignal.timeout(30_000) });
  if (res.ok) return res;
  const grund =
    res.status === 401 || res.status === 403
      ? "Garmin hat den Schlüssel abgelehnt. Vermutlich ist er abgelaufen oder gelöscht."
      : res.status === 429
        ? "Garmin bremst gerade. Der nächste Lauf versucht es wieder."
        : "Garmin antwortet nicht wie erwartet.";
  throw new Error(`${grund} (HTTP ${res.status})`);
}

async function anmelden(schluessel) {
  const res = await anfrage("/personalapitoken-service/personal-api/personal-api-key/token", {
    method: "POST",
    headers: { Authorization: `ApiKey ${schluessel}`, Accept: "*/*" },
  });
  const text = (await res.text()).trim();
  if (!text.startsWith("{")) return text.replace(/^"|"$/g, "");
  const json = JSON.parse(text);
  return json.access_token ?? json.accessToken ?? json.token;
}

const rund = (x) => (x == null ? null : Math.round(x));

/** Ab hier zeigt die App Trainings. Fehlt bei ihnen der Puls noch, wird die Datei einmal nachgeladen. */
const PULS_AB = "2026-12-22";
// Beim Crosstrainer reicht der Vergleich weiter zurück. Nachgeladen wird in kleinen Portionen, damit Garmin nicht bremst.
const PULS_AB_CROSSTRAINER = "2026-09-01";
const NACHLADEN = 8;
const SCHRITT = 5;

/** Puls je Sekunde seit Beginn der Aufzeichnung, ohne die Aussetzer, in denen die Uhr viel zu wenig misst. */
function pulsLesen(records) {
  const roh = records.filter((r) => r.timestamp && r.heartRate > 0);
  if (!roh.length) return null;
  const beginn = +records.find((r) => r.timestamp).timestamp;
  const mitte = roh.map((r) => r.heartRate).sort((a, b) => a - b)[roh.length >> 1];
  const je = new Map(roh.filter((r) => r.heartRate > mitte * 0.65).map((r) => [Math.round((r.timestamp - beginn) / 1000), r.heartRate]));
  const nahe = (sek) => [0, -1, 1, -2, 2, -3, 3].map((d) => je.get(sek + d)).find((p) => p) ?? null;
  return {
    beginn,
    nahe,
    hoechster: (von, bis) => [...je].reduce((m, [k, p]) => (k >= von && k <= bis && p > m ? p : m), 0) || null,
    kurve: { schritt: SCHRITT, werte: Array.from({ length: Math.floor(Math.max(...je.keys()) / SCHRITT) + 1 }, (_, i) => nahe(i * SCHRITT) ?? "").join(",") },
  };
}

export function trainingLesen(bytes) {
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const dateien = zip ? Object.values(unzipSync(bytes)) : [bytes];
  const fit = dateien.find((d) => Decoder.isFIT(Stream.fromByteArray(d)));
  if (!fit) return { saetze: [], kurve: null, belastung: null };
  const { messages } = new Decoder(Stream.fromByteArray(fit)).read();
  const puls = pulsLesen(messages.recordMesgs ?? []);
  const out = [];
  let i = -1;
  for (const s of messages.setMesgs ?? []) {
    if (s.setType === "rest") {
      if (out.length && out.at(-1).i === i) out.at(-1).pause = Math.round(s.duration ?? 0);
      continue;
    }
    // Die Nummer zählt auch leere Sätze mit. So zeigen Korrekturen immer auf denselben Satz.
    i++;
    if (!s.repetitions) continue;
    const satz = {
      i,
      kg: s.weight ?? null,
      wdh: s.repetitions,
      dauer: Math.round(s.duration ?? 0),
      vorschlaege: (s.category ?? []).filter((k) => typeof k === "string" && k !== "unknown"),
    };
    if (puls && s.startTime) {
      const ab = Math.round((s.startTime - puls.beginn) / 1000);
      const ende = ab + satz.dauer;
      // Der Puls steigt nach dem letzten Zug noch kurz weiter, deshalb zählen 20 Sekunden danach mit.
      const max = puls.hoechster(ab, ende + 20);
      satz.ab = ab;
      if (max) satz.puls = { start: puls.nahe(ab), max, danach: puls.nahe(ende + 60) };
    }
    out.push(satz);
  }
  return { saetze: out, kurve: puls?.kurve ?? null, belastung: rund(messages.sessionMesgs?.[0]?.trainingLoadPeak) };
}

/** Ergänzt den bisherigen Stand um neue Aktivitäten. Liefert null, wenn es nichts Neues gibt. */
export async function abholen(schluessel, alt) {
  const bekannt = new Map(alt.aktivitaeten.map((a) => [a.id, a]));
  const kopf = { Authorization: `Bearer ${await anmelden(schluessel)}`, Accept: "*/*" };
  let neu = 0;
  let nachgeladen = 0;

  for (let seite = 0; seite < MAX_SEITEN; seite++) {
    const res = await anfrage(`/activitylist-service/activities/search/activities?start=${seite * SEITE}&limit=${SEITE}`, { headers: kopf });
    const json = await res.json();
    const liste = Array.isArray(json) ? json : (json?.activities ?? json?.activityList ?? []);
    let unbekannt = 0;
    for (const a of liste) {
      const welche = art(a.activityType?.typeKey);
      const da = bekannt.get(a.activityId);
      const pulsFehlt = da?.kurve === undefined && ((da?.art === "kraft" && da.start >= PULS_AB) || (da?.art === "crosstrainer" && da.start >= PULS_AB_CROSSTRAINER && nachgeladen < NACHLADEN));
      if (pulsFehlt) nachgeladen++;
      if (!welche || (da && !pulsFehlt)) continue;
      const eintrag = {
        id: a.activityId,
        art: welche,
        name: a.activityName ?? "",
        start: a.startTimeLocal,
        dauer: rund(a.duration),
        puls: rund(a.averageHR),
        pulsMax: rund(a.maxHR),
        distanz: a.distance > 0 ? rund(a.distance) : null,
      };
      if (welche === "kraft" || (welche === "crosstrainer" && eintrag.start >= PULS_AB_CROSSTRAINER)) {
        const datei = await anfrage(`/download-service/files/activity/${a.activityId}`, { headers: kopf });
        const { saetze, ...puls } = trainingLesen(new Uint8Array(await datei.arrayBuffer()));
        Object.assign(eintrag, welche === "kraft" ? { saetze } : {}, puls);
      }
      bekannt.set(eintrag.id, eintrag);
      unbekannt++;
    }
    neu += unbekannt;
    // Beim ersten Lauf alles holen, danach reicht es, bis zu einer Seite ohne Neues zu blättern.
    if (liste.length < SEITE || (alt.aktivitaeten.length && !unbekannt)) break;
  }

  if (!neu) return null;
  return { neu, aktivitaeten: [...bekannt.values()].sort((a, b) => (a.start < b.start ? 1 : -1)) };
}

/** Kleiner Zugriff auf die Dateien im privaten GitHub-Bereich. */
export async function githubSpeicher(code) {
  const kopf = { Authorization: `Bearer ${code}`, "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "gym-app" };
  const ruf = (pfad, o = {}) => fetch(GITHUB + pfad, { ...o, headers: { ...kopf, ...o.headers }, signal: AbortSignal.timeout(30_000) });
  const ich = await ruf("/user");
  if (!ich.ok) throw new Error(`GitHub hat den Zugangscode abgelehnt. (HTTP ${ich.status})`);
  const basis = `/repos/${(await ich.json()).login}/${REPO}/contents/`;
  return {
    async lesen(datei) {
      const res = await ruf(basis + datei, { headers: { Accept: "application/vnd.github.raw+json" } });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`GitHub lässt sich nicht lesen. (HTTP ${res.status})`);
      return res.json();
    },
    async schreiben(datei, inhalt) {
      const da = await ruf(basis, { headers: { Accept: "application/vnd.github+json" } });
      if (!da.ok && da.status !== 404) throw new Error(`GitHub lässt sich nicht lesen. (HTTP ${da.status})`);
      const sha = da.ok ? (await da.json()).find((f) => f.name === datei)?.sha : undefined;
      const content = Buffer.from(JSON.stringify(inhalt, null, 1) + "\n").toString("base64");
      const res = await ruf(basis + datei, { method: "PUT", body: JSON.stringify({ message: "Garmin-Sync", content, sha }) });
      if (!res.ok) throw new Error(`GitHub lässt sich nicht beschreiben. (HTTP ${res.status})`);
    },
  };
}

/** Ein kompletter Lauf: Stand laden, bei Garmin nachsehen, Neues hochladen. */
export async function lauf(schluessel, code) {
  const speicher = await githubSpeicher(code);
  let ergebnis;
  try {
    ergebnis = await abholen(schluessel, (await speicher.lesen("garmin.json")) ?? { aktivitaeten: [] });
  } catch (e) {
    // Fehler sichtbar machen: Die App zeigt ihn an, der letzte gute Stand bleibt erhalten.
    const vorher = await speicher.lesen("stand.json").catch(() => null);
    if (vorher?.fehler !== e.message) await speicher.schreiben("stand.json", { zeit: vorher?.zeit ?? null, fehler: e.message });
    throw e;
  }
  if (ergebnis) await speicher.schreiben("garmin.json", { aktivitaeten: ergebnis.aktivitaeten });
  await speicher.schreiben("stand.json", { zeit: new Date().toISOString(), fehler: null });
  return ergebnis?.neu ?? 0;
}

const ausSchluesselbund = (name) => execFileSync("/usr/bin/security", ["find-generic-password", "-s", "Gym-App", "-a", name, "-w"], { encoding: "utf8" }).trim();

if (process.argv.includes("--lauf")) {
  try {
    const neu = await lauf(process.env.GARMIN_API_KEY ?? ausSchluesselbund("garmin"), process.env.GITHUB_CODE ?? ausSchluesselbund("github"));
    console.log(new Date().toLocaleString("de-DE"), neu ? `${neu} neue Aktivitäten.` : "Nichts Neues.");
  } catch (e) {
    console.error(new Date().toLocaleString("de-DE"), e.message);
    process.exitCode = 1;
  }
}
