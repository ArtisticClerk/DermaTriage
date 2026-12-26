// Generates PWA icons from inline SVG. Run: npm run icons
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const glyph = (scale) => `
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <path d="M256 104c-70 84-104 140-104 190a104 104 0 0 0 208 0c0-50-34-106-104-190Z" fill="#F8F9FA"/>
    <path d="M256 388c-44 0-78-34-78-78" fill="none" stroke="#496A56" stroke-width="18" stroke-linecap="round"/>
  </g>`;

const icon = (radius, scale) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="#496A56"/>${glyph(scale)}</svg>`);

await mkdir("public/icons", { recursive: true });
await sharp(icon(112, 1)).resize(192).png().toFile("public/icons/icon-192.png");
await sharp(icon(112, 1)).resize(512).png().toFile("public/icons/icon-512.png");
await sharp(icon(0, 0.78)).resize(512).png().toFile("public/icons/maskable-512.png");
await sharp(icon(0, 0.9)).resize(180).png().toFile("public/icons/apple-touch-icon.png");
await sharp(icon(112, 1)).resize(48).png().toFile("src/app/icon.png");
console.log("icons written");
