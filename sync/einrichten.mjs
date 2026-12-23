// Einmalige Einrichtung auf dem Mac: fragt Garmin-Schlüssel und GitHub-Zugangscode unsichtbar ab, legt
// beides im macOS-Schlüsselbund ab und lässt den Sync bei der Anmeldung und danach alle 30 Minuten laufen.
// `--entfernen` macht alles rückgängig.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lauf } from "./garmin-sync.mjs";

const NAME = "de.gymapp.sync";
// Bewusst nicht in „Dokumente“: Dort darf ein Hintergrunddienst auf dem Mac nicht ohne Weiteres lesen.
const ORDNER = join(homedir(), "Library", "Application Support", "Gym-App");
const PLIST = join(homedir(), "Library", "LaunchAgents", `${NAME}.plist`);
const DIENST = `gui/${process.getuid()}`;

function fragen(text) {
  return new Promise((ok, nein) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) return nein(new Error("Bitte direkt im Terminal starten."));
    stdout.write(text);
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    let wert = "";
    const ende = (fn) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", daten);
      stdout.write("\n");
      fn();
    };
    const daten = (stueck) => {
      for (const z of stueck.replace(/\x1b\[20[01]~/g, "")) {
        if (z === "\r" || z === "\n") return ende(() => ok(wert.trim()));
        if (z === "\u0003") return ende(() => nein(new Error("Abgebrochen.")));
        if (z === "\u007f") wert = wert.slice(0, -1);
        else if (z > " ") wert += z;
      }
    };
    stdin.on("data", daten);
  });
}

function merken(name, wert) {
  if (!/^[\w.~+/=:-]+$/.test(wert)) throw new Error("Das sieht nicht nach einem vollständigen Schlüssel aus.");
  // Über die Standardeingabe, damit der Wert nicht in der Prozessliste auftaucht.
  const r = spawnSync("/usr/bin/security", ["-i"], { input: `add-generic-password -U -s Gym-App -a ${name} -w "${wert}"\n`, encoding: "utf8" });
  if (r.status !== 0 || /error|failed/i.test(r.stderr)) throw new Error("Der Schlüsselbund hat den Eintrag nicht angenommen.");
}

const abmelden = () => spawnSync("/bin/launchctl", ["bootout", `${DIENST}/${NAME}`]);

async function einrichten() {
  console.log("\nGym-App einrichten. Beide Eingaben bleiben unsichtbar.\n");
  const garmin = await fragen("1. Garmin-Schlüssel einfügen und Enter drücken: ");
  const github = await fragen("2. GitHub-Zugangscode einfügen und Enter drücken: ");
  if (!garmin || !github) throw new Error("Es fehlt eine Eingabe.");
  console.log("\nIch hole deine Trainings. Beim ersten Mal kann das ein paar Minuten dauern ...");
  const neu = await lauf(garmin, github);
  merken("garmin", garmin);
  merken("github", github);

  mkdirSync(ORDNER, { recursive: true });
  mkdirSync(dirname(PLIST), { recursive: true });
  copyFileSync(join(dirname(fileURLToPath(import.meta.url)), "garmin-sync.mjs"), join(ORDNER, "garmin-sync.mjs"));
  const node = ["/opt/homebrew/bin/node", "/usr/local/bin/node"].find(existsSync) ?? process.execPath;
  const text = (s) => `<string>${s.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</string>`;
  writeFileSync(
    PLIST,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key>${text(NAME)}
<key>ProgramArguments</key><array>${[node, join(ORDNER, "garmin-sync.mjs"), "--lauf"].map(text).join("")}</array>
<key>RunAtLoad</key><true/>
<key>StartInterval</key><integer>1800</integer>
<key>ProcessType</key><string>Background</string>
<key>StandardOutPath</key>${text(join(ORDNER, "sync.log"))}
<key>StandardErrorPath</key>${text(join(ORDNER, "sync.log"))}
</dict></plist>
`,
  );
  abmelden();
  execFileSync("/bin/launchctl", ["bootstrap", DIENST, PLIST]);
  console.log(`\nFertig. ${neu} Aktivitäten geholt. Ab jetzt läuft der Sync von selbst, wenn dein Mac an ist.\n`);
}

function entfernen() {
  abmelden();
  for (const n of ["garmin", "github"]) spawnSync("/usr/bin/security", ["delete-generic-password", "-s", "Gym-App", "-a", n]);
  rmSync(PLIST, { force: true });
  rmSync(ORDNER, { recursive: true, force: true });
  console.log("Der Sync ist entfernt, Schlüssel und Zugangscode sind vom Mac gelöscht.");
}

try {
  if (process.argv.includes("--entfernen")) entfernen();
  else await einrichten();
} catch (e) {
  console.error(`\nFehler: ${e.message}\n`);
  process.exitCode = 1;
}
