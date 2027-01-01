#!/usr/bin/env node
/**
 * One-off: download the favicons /appearances shows next to press coverage
 * into src/assets/favicons/<hostname>.png, so visitors' browsers no longer
 * call Google's favicon service on every visit.
 *
 * Run it after adding coverage from a new site (Node 24+ for the .ts import):
 *   node scripts/fetch-press-favicons.mjs
 *
 * Only missing files are fetched; pass --force to refresh them all. Hosts
 * without a real favicon (Google answers 404 with a generic globe) are skipped
 * and fall back to /assets/document-icon.svg (src/utils/pressUtils.ts).
 */
import { mkdir, access, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { pressCoverage } from "../src/data/press-coverage.ts";

const OUT = fileURLToPath(new URL("../src/assets/favicons/", import.meta.url));
const SIZE = 64; // shown at 32 CSS px
const force = process.argv.includes("--force");

const hosts = [
  ...new Set(
    pressCoverage
      .map((item) => item.articleUrl)
      .filter((url) => /^https?:\/\//.test(url ?? ""))
      .map((url) => new URL(url).hostname),
  ),
].sort();

await mkdir(OUT, { recursive: true });

let saved = 0;
const missing = [];
for (const host of hosts) {
  const file = `${OUT}${host}.png`;
  if (!force) {
    try {
      await access(file);
      continue;
    } catch {
      /* not there yet */
    }
  }
  const res = await fetch(
    `https://www.google.com/s2/favicons?domain=${host}&sz=${SIZE}`,
    { signal: AbortSignal.timeout(10_000) },
  ).catch(() => null);
  if (!res?.ok) {
    missing.push(host);
    continue;
  }
  // Google sends PNG or JPEG at 16-64px; store a 64px PNG either way.
  const png = await sharp(Buffer.from(await res.arrayBuffer()))
    .resize(SIZE, SIZE, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ palette: true })
    .toBuffer();
  await writeFile(file, png);
  saved++;
}

console.log(`${hosts.length} hosts, ${saved} favicons saved to ${OUT}`);
if (missing.length) {
  console.log(`No favicon (document icon fallback): ${missing.join(", ")}`);
}
