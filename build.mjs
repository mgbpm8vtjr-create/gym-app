import { build } from "esbuild";
import { createHash } from "node:crypto";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
cpSync("public", "dist/app", { recursive: true });
const gemeinsam = { bundle: true, minify: false, legalComments: "none" };
await build({ ...gemeinsam, entryPoints: ["src/app.js"], outfile: "dist/app/app.js", format: "iife", target: "safari16", minify: true });
for (const n of ["garmin-sync", "einrichten"]) {
  await build({ ...gemeinsam, entryPoints: [`sync/${n}.mjs`], outfile: `dist/mac/${n}.mjs`, format: "esm", platform: "node", target: "node20", external: ["./garmin-sync.mjs"] });
}
const h = createHash("sha256");
for (const d of ["app.js", "stil.css", "index.html"]) h.update(readFileSync(`dist/app/${d}`));
writeFileSync("dist/app/sw.js", readFileSync("public/sw.js", "utf8").replace("__VERSION__", h.digest("hex").slice(0, 10)));
