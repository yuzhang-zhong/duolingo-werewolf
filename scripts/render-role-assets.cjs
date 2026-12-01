// Rasterize each standalone SVG with the same CJK font shaping as the game in Edge.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function playwright() {
  try { return require("playwright-core"); }
  catch (error) { if (error.code !== "MODULE_NOT_FOUND") throw error; }
  const bundled = path.join(os.homedir(), ".cache", "codex-runtimes", "codex-primary-runtime", "dependencies", "node", "node_modules", "playwright-core");
  return require(bundled);
}

async function main() {
  const [staging] = process.argv.slice(2);
  if (!staging) throw new Error("Provide a staging directory for rendered PNGs.");
  const assets = path.resolve(__dirname, "../assets");
  const browser = await playwright().chromium.launch({ channel: "msedge", headless: true });
  try {
    for (const [folder, width, height, scale] of [["role-cards", 320, 448, 3], ["role-icons", 64, 64, 4]]) {
      const ctx = await browser.newContext({viewport: {width, height}, deviceScaleFactor: scale});
      const page = await ctx.newPage();
      const dst = path.join(staging, folder, "png");
      fs.mkdirSync(dst, {recursive: true});
      for (const file of fs.readdirSync(path.join(assets, folder)).filter(file => file.endsWith(".svg"))) {
        const svg = fs.readFileSync(path.join(assets, folder, file), "utf8");
        await page.setContent('<style>html,body{margin:0;background:transparent}body>svg{display:block}</style>' + svg);
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all(Array.from(document.querySelectorAll("svg image"), async element => {
            const image = new Image();
            image.src = element.href.baseVal;
            await image.decode();
          }));
          await new Promise(requestAnimationFrame);
        });
        const bounds = await page.locator("body > svg").boundingBox();
        if (bounds.width !== width || bounds.height !== height) throw new Error("Unexpected canvas size: " + file);
        await page.screenshot({path: path.join(dst, file.slice(0,-4) + ".png"), omitBackground: true});
      }
      await ctx.close();
    }
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
