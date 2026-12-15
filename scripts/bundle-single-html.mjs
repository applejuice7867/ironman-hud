#!/usr/bin/env node
/**
 * Bundles the modular AETHER HUD web/ directory into a self-contained single HTML file.
 * Used to populate:
 *  1. android/app/src/main/assets/hud/index.html (offline native Android overlay)
 *  2. Interactive standalone artifact HTML
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const webDir = path.join(root, 'web');

const html = fs.readFileSync(path.join(webDir, 'index.html'), 'utf8');
const cssStudio = fs.readFileSync(path.join(webDir, 'src/styles/studio.css'), 'utf8');
const cssThemes = fs.readFileSync(path.join(webDir, 'src/styles/hud-themes.css'), 'utf8');

// Concatenate ES modules in dependency order, stripping local import/export syntax
const moduleOrder = [
  'src/core/presets.js',
  'src/core/store.js',
  'src/core/vision-gestures.js',
  'src/core/ai-engine.js',
  'src/vr/passthrough.js',
  'src/widgets/renderer.js',
  'src/main.js'
];

function stripModuleSyntax(src) {
  return src
    // Remove multi-line or single-line local imports
    .replace(/import\s+[\s\S]*?from\s+['"]\.[^'"]+['"];?\s*/g, '')
    // Convert `export class/function/const` to plain declarations
    .replace(/^export\s+(?=(?:async\s+)?(?:class|function|const|let|var)\b)/gm, '');
}

const combinedJs = `(() => {\n'use strict';\n${moduleOrder
  .map((rel) => {
    const raw = fs.readFileSync(path.join(webDir, rel), 'utf8');
    return `// === ${rel} ===\n${stripModuleSyntax(raw)}`;
  })
  .join('\n\n')}\n})();`;

let bundled = html
  .replace(/<link rel="manifest"[^>]*>\s*/g, '')
  .replace('<link rel="stylesheet" href="./src/styles/studio.css" />', `<style>\n${cssStudio}\n</style>`)
  .replace('<link rel="stylesheet" href="./src/styles/hud-themes.css" />', `<style>\n${cssThemes}\n</style>`)
  .replace('<script type="module" src="./src/main.js"></script>', () => `<script>\n${combinedJs}\n</script>`);

// 1. Write into Android assets for zero-network offline HUD overlay
const androidAssetDir = path.join(root, 'android/app/src/main/assets/hud');
fs.mkdirSync(androidAssetDir, { recursive: true });
fs.writeFileSync(path.join(androidAssetDir, 'index.html'), bundled, 'utf8');

// 2. Write optional target path passed via CLI arg
const extraOut = process.argv[2];
if (extraOut) {
  fs.mkdirSync(path.dirname(extraOut), { recursive: true });
  fs.writeFileSync(extraOut, bundled, 'utf8');
}

console.log(`Bundled single-file HUD (${Math.round(bundled.length / 1024)} KB)`);
