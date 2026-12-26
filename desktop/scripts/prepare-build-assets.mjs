import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopDir, '..');
const buildDir = path.join(desktopDir, 'build');
const installerDir = path.join(desktopDir, 'installer');

const SQUIRCLE_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="512" height="512">
  <defs>
    <linearGradient id="heliumBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#222731" />
      <stop offset="100%" stop-color="#11141B" />
    </linearGradient>
    <linearGradient id="heliumMark" x1="12%" y1="20%" x2="88%" y2="80%">
      <stop offset="0%" stop-color="#3DA9FF" />
      <stop offset="48%" stop-color="#8EC7F5" />
      <stop offset="100%" stop-color="#C4CBD2" />
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="120" height="120" rx="28" fill="url(#heliumBg)" stroke="#353E4D" stroke-width="2" />
  <g transform="translate(24 24) scale(0.8)">
    <path d="M15 16 C15 9.9 19.9 5 26 5 C32.1 5 37 9.9 37 16 V44 C28 48.2 20.5 53.5 15 60 V16 Z" fill="url(#heliumMark)" />
    <path d="M63 56 C72 51.8 79.5 46.5 85 40 V84 C85 90.1 80.1 95 74 95 C67.9 95 63 90.1 63 84 V56 Z" fill="url(#heliumMark)" />
    <path d="M15 84 C15 90.1 19.9 95 26 95 C32.1 95 37 90.1 37 84 V71.5 C37 64.5 41.2 59.8 48.5 56.5 L57.5 52.3 C74.5 44.5 85 35.8 85 21 V16 C85 9.9 80.1 5 74 5 C67.9 5 63 9.9 63 16 V24.5 C63 31.5 58.8 36.2 51.5 39.5 L42.5 43.7 C25.5 51.5 15 60.2 15 75 V84 Z" fill="url(#heliumMark)" />
  </g>
</svg>`;

const RIBBON_MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="128" height="128" fill="none">
  <defs>
    <linearGradient id="hgrad" x1="12%" y1="20%" x2="88%" y2="80%">
      <stop offset="0%" stop-color="#3DA9FF" />
      <stop offset="48%" stop-color="#8EC7F5" />
      <stop offset="100%" stop-color="#C4CBD2" />
    </linearGradient>
  </defs>
  <path d="M15 16 C15 9.9 19.9 5 26 5 C32.1 5 37 9.9 37 16 V44 C28 48.2 20.5 53.5 15 60 V16 Z" fill="url(#hgrad)" />
  <path d="M63 56 C72 51.8 79.5 46.5 85 40 V84 C85 90.1 80.1 95 74 95 C67.9 95 63 90.1 63 84 V56 Z" fill="url(#hgrad)" />
  <path d="M15 84 C15 90.1 19.9 95 26 95 C32.1 95 37 90.1 37 84 V71.5 C37 64.5 41.2 59.8 48.5 56.5 L57.5 52.3 C74.5 44.5 85 35.8 85 21 V16 C85 9.9 80.1 5 74 5 C67.9 5 63 9.9 63 16 V24.5 C63 31.5 58.8 36.2 51.5 39.5 L42.5 43.7 C25.5 51.5 15 60.2 15 75 V84 Z" fill="url(#hgrad)" />
</svg>`;

const FALLBACK_KEYART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 652 832" width="652" height="832">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#071122"/>
      <stop offset="50%" stop-color="#0B1E3D"/>
      <stop offset="100%" stop-color="#080E1A"/>
    </linearGradient>
    <linearGradient id="rib1" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#79C7FF" stop-opacity="0.85"/>
      <stop offset="50%" stop-color="#1E73E8" stop-opacity="0.7"/>
      <stop offset="100%" stop-color="#0B224B" stop-opacity="0.2"/>
    </linearGradient>
  </defs>
  <rect width="652" height="832" fill="url(#bg)"/>
  <path d="M-40 620 C140 420 340 240 690 -40 L690 220 C410 420 220 600 40 860 Z" fill="url(#rib1)"/>
  <path d="M-80 780 C160 520 380 360 700 120 L700 320 C430 500 260 660 120 880 Z" fill="#8CD0FF" fill-opacity="0.22"/>
</svg>`;

function encodeBmp24(width, height, rgbBuffer) {
  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelBytes = rowStride * height;
  const fileSize = 54 + pixelBytes;
  const buf = Buffer.alloc(fileSize);

  buf.write('BM', 0, 'ascii');
  buf.writeUInt32LE(fileSize, 2);
  buf.writeUInt32LE(54, 10);

  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(0, 30);
  buf.writeUInt32LE(pixelBytes, 34);
  buf.writeInt32LE(2835, 38);
  buf.writeInt32LE(2835, 42);

  for (let y = 0; y < height; y++) {
    const srcY = height - 1 - y;
    const dstOffset = 54 + y * rowStride;
    for (let x = 0; x < width; x++) {
      const s = (srcY * width + x) * 3;
      const d = dstOffset + x * 3;
      buf[d] = rgbBuffer[s + 2];
      buf[d + 1] = rgbBuffer[s + 1];
      buf[d + 2] = rgbBuffer[s];
    }
  }
  return buf;
}

function encodeIcoBmpEntry(size, rgbaBuffer) {
  const xorSize = size * size * 4;
  const andStride = Math.ceil(size / 32) * 4;
  const andSize = andStride * size;
  const total = 40 + xorSize + andSize;
  const buf = Buffer.alloc(total);

  buf.writeUInt32LE(40, 0);
  buf.writeInt32LE(size, 4);
  buf.writeInt32LE(size * 2, 8);
  buf.writeUInt16LE(1, 12);
  buf.writeUInt16LE(32, 14);
  buf.writeUInt32LE(0, 16);
  buf.writeUInt32LE(xorSize + andSize, 20);

  for (let y = 0; y < size; y++) {
    const srcY = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const s = (srcY * size + x) * 4;
      const d = 40 + (y * size + x) * 4;
      buf[d] = rgbaBuffer[s + 2];
      buf[d + 1] = rgbaBuffer[s + 1];
      buf[d + 2] = rgbaBuffer[s];
      buf[d + 3] = rgbaBuffer[s + 3];
    }
  }

  for (let y = 0; y < size; y++) {
    const srcY = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const alpha = rgbaBuffer[(srcY * size + x) * 4 + 3];
      if (alpha < 16) {
        const byteIdx = 40 + xorSize + y * andStride + (x >> 3);
        buf[byteIdx] |= 0x80 >> (x & 7);
      }
    }
  }
  return buf;
}

function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const dir = Buffer.alloc(entries.length * 16);
  let offset = 6 + dir.length;

  for (let i = 0; i < entries.length; i++) {
    const { size, data } = entries[i];
    const base = i * 16;
    dir[base] = size >= 256 ? 0 : size;
    dir[base + 1] = size >= 256 ? 0 : size;
    dir[base + 2] = 0;
    dir[base + 3] = 0;
    dir.writeUInt16LE(1, base + 4);
    dir.writeUInt16LE(32, base + 6);
    dir.writeUInt32LE(data.length, base + 8);
    dir.writeUInt32LE(offset, base + 12);
    offset += data.length;
  }

  return Buffer.concat([header, dir, ...entries.map((e) => e.data)]);
}

async function main() {
  fs.mkdirSync(buildDir, { recursive: true });
  fs.mkdirSync(installerDir, { recursive: true });

  const svgPath = path.join(repoRoot, 'public', 'helium-icon.svg');
  const iconSvgBuf = fs.existsSync(svgPath) ? fs.readFileSync(svgPath) : Buffer.from(SQUIRCLE_ICON_SVG, 'utf8');

  // 1. icon.png (1024x1024 crisp squircle for macOS .icns, Linux, and WPF Window.Icon)
  const icon1024Png = await sharp(iconSvgBuf, { density: 512 })
    .resize(1024, 1024)
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(buildDir, 'icon.png'), icon1024Png);

  // 2. icon.ico (16, 32, 48, 64, 128 BGRA BMP entries + 256 PNG entry for electron-builder/NSIS)
  //    setup-icon.ico (16, 32, 48, 64, 128 BGRA BMP entries only — .NET 4.0 csc.exe rejects PNG ICO entries with CS1567)
  const bmpIcoEntries = [];
  for (const size of [16, 32, 48, 64, 128]) {
    const { data } = await sharp(iconSvgBuf, { density: 384 })
      .resize(size, size)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    bmpIcoEntries.push({ size, data: encodeIcoBmpEntry(size, data) });
  }
  fs.writeFileSync(path.join(buildDir, 'setup-icon.ico'), buildIco(bmpIcoEntries));

  const png256 = await sharp(iconSvgBuf, { density: 384 }).resize(256, 256).png().toBuffer();
  fs.writeFileSync(path.join(buildDir, 'icon.ico'), buildIco([...bmpIcoEntries, { size: 256, data: png256 }]));

  // 3. installer/logo.png (128x128 transparent H ribbon)
  const logoOut = path.join(installerDir, 'logo.png');
  if (!fs.existsSync(logoOut)) {
    const logoPng = await sharp(Buffer.from(RIBBON_MARK_SVG, 'utf8'), { density: 288 })
      .resize(128, 128)
      .png()
      .toBuffer();
    fs.writeFileSync(logoOut, logoPng);
  }

  // 4. keyart & splash-keyart.png
  const installerKeyArt = path.join(installerDir, 'keyart.png');
  if (!fs.existsSync(installerKeyArt)) {
    const fallbackArt = await sharp(Buffer.from(FALLBACK_KEYART_SVG, 'utf8'))
      .resize(652, 832)
      .png()
      .toBuffer();
    fs.writeFileSync(installerKeyArt, fallbackArt);
  }
  fs.copyFileSync(installerKeyArt, path.join(buildDir, 'splash-keyart.png'));

  // 5. NSIS installerSidebar.bmp (164x314)
  const sidebarRaw = await sharp(installerKeyArt)
    .resize(164, 314, { fit: 'cover', position: 'center' })
    .removeAlpha()
    .raw()
    .toBuffer();
  fs.writeFileSync(path.join(buildDir, 'installerSidebar.bmp'), encodeBmp24(164, 314, sidebarRaw));

  // 6. NSIS installerHeader.bmp (150x57)
  const logo32 = await sharp(logoOut).resize(32, 32).png().toBuffer();
  const headerRaw = await sharp({
    create: { width: 150, height: 57, channels: 3, background: { r: 13, g: 16, b: 23 } },
  })
    .composite([{ input: logo32, left: 104, top: 12 }])
    .removeAlpha()
    .raw()
    .toBuffer();
  fs.writeFileSync(path.join(buildDir, 'installerHeader.bmp'), encodeBmp24(150, 57, headerRaw));

  console.log('Prepared desktop/build assets:', fs.readdirSync(buildDir).join(', '));
}

main().catch((err) => {
  console.error('Failed to prepare desktop build assets:', err);
  process.exit(1);
});
