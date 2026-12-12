// Build with esbuild on PATH, e.g.
// npx --package=esbuild -c 'node tools/build-portable.mjs ~/Downloads/Zoeys-Sparkle-Studio.html'
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(process.argv[2] || "Zoeys-Sparkle-Studio.html");
if (output === resolve(root, "index.html")) throw Error("Choose a separate file for the portable game.");
const read = (path) => readFileSync(resolve(root, path));
const dataURL = (path, type) => `data:${type};base64,${read(path).toString("base64")}`;
const assets = { "vendor/zoey_wasm.wasm": dataURL("vendor/zoey_wasm.wasm", "application/wasm") };
for (const [folder, ext, mime] of [
  ["doll_opt", ".png", "image/png"],
  ["audio/vo", ".mp3", "audio/mpeg"]
]) {
  for (const name of readdirSync(resolve(root, folder)).sort()) {
    const path = folder + "/" + name;
    if (name.endsWith(ext)) assets[path] = dataURL(path, mime);
  }
}

const bundle = execFileSync(
  "esbuild",
  ["js/app.js", "--bundle", "--format=iife", "--target=es2020", "--minify", "--legal-comments=inline"],
  { cwd: root, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }
);
const html = read("index.html")
  .toString()
  // File copies and the phone tester cannot resolve external app assets.
  .replace(/<link rel="manifest" href="manifest.webmanifest">\s*/, "")
  .replace(/(src|href)="(assets\/[^"]+\.(jpg|svg|png))"/g, (_, attr, path, ext) => {
    const mime = {jpg:"image/jpeg", svg:"image/svg+xml", png:"image/png"}[ext];
    return `${attr}="${dataURL(path, mime)}"`;
  })
  .replace(/<link rel="stylesheet" href="styles\.css[^"]*">/, () => `<style>${read("styles.css")}</style>`)
  .replace(
    /<script type="module" src="js\/app\.js[^"]*"><\/script>/,
    () =>
      `<script>globalThis.ZOEY_MEDIA=${JSON.stringify(assets)};\n${bundle.replace(/<\/script/gi, "<\\/script")}</script>`
  );
if (!html.includes("globalThis.ZOEY_MEDIA=") || /<link rel="stylesheet"/.test(html)) {
  throw Error("Check the entry points in index.html.");
}
writeFileSync(output, html);
console.log(`Wrote ${output} (${(Buffer.byteLength(html) / 1e6).toFixed(1)} MB)`);
