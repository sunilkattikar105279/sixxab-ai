// Draws the Homsaya app icons from its own mark into content/local/icons. Needs sharp; run by hand when the mark changes.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { mark } from './local-art.mjs';
const sharp = createRequire(import.meta.url)('sharp'), inner = mark('homsaya', '#0f766e', '#0b2545').replace(/^<svg[^>]*>|<\/svg>$/g, '');
const icon = (size, share) => { const k = (512 * share) / 64, at = (512 - 64 * k) / 2; return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" fill="#eaf5f3"/><g transform="translate(${at} ${at + 8}) scale(${k})">${inner}</g></svg>`)).resize(size, size).png({ compressionLevel: 9 }); };
fs.mkdirSync('content/local/icons', { recursive: true });
for (const n of [180, 192, 512]) await icon(n, 0.7).toFile(`content/local/icons/icon-${n}.png`);
await icon(512, 0.54).toFile('content/local/icons/icon-mask.png');
