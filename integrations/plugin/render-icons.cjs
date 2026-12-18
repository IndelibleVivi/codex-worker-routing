// SPDX-License-Identifier: SUL-1.0
// Optional artwork export. Packaging reads the checked-in PNGs.
const sharp = require('sharp');
const path = require('node:path');

async function renderIcons() {
  const {catMark} = await import('../acpx/src/brand.mjs');
  const assets = path.resolve(__dirname, '../../plugins/worker-routing/assets');
  const cat = catMark();
  const seal = `
    <circle cx="64" cy="64" r="63" fill="#fffefa"/>
    <circle cx="64" cy="64" r="60.5" fill="#e5efdd"/>
    <circle cx="64" cy="64" r="55.5" fill="none" stroke="#89a37c"
      stroke-width="1.15" stroke-dasharray="2.4 3.6" stroke-linecap="round"/>
    <g transform="translate(64 64) rotate(-6) scale(.92) translate(-63 -65)">${cat}</g>`;
  // The cream keyline keeps the ears visible on a dark composer.
  const compact = `
    <g transform="translate(64 64) scale(1.13) translate(-63 -65)">
      <g stroke="#fffefa" stroke-width="68" stroke-linejoin="round">${cat}</g>
      ${cat}
    </g>`;
  for (const [name, size, drawing] of [['logo', 512, seal], ['composer-icon', 256, compact]]) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="${size}" height="${size}">${drawing}</svg>`;
    await sharp(Buffer.from(svg)).png().toFile(path.join(assets, name + '.png'));
  }
}

renderIcons().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
