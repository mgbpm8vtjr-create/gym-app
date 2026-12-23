import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const html = (s) => `<body style="margin:0"><svg width=${s} height=${s} viewBox="0 0 180 180"><rect width=180 height=180 fill="#2b3d49"/>${[["#e6c67c",1],["#e59c8b",0],["#8fc0dc",1]].map(([c,l],i)=>{const y=42+i*36;return l?`<rect x=32 y=${y} width=78 height=24 rx=12 fill="${c}"/><circle cx=136 cy=${y+12} r=12 fill="#647986"/>`:`<circle cx=44 cy=${y+12} r=12 fill="#647986"/><rect x=70 y=${y} width=78 height=24 rx=12 fill="${c}"/>`}).join("")}</svg>`;
for (const s of [180, 192, 512]) { const p = await b.newPage({ viewport: { width: s, height: s } }); await p.setContent(html(s)); await p.screenshot({ path: `public/icon-${s}.png` }); }
await b.close();
