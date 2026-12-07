// Packs the city into one self-contained HTML file: node city/build.mjs [output folder]
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const here = new URL('.', import.meta.url).pathname;
const bundle = async (entry, define = {}) => (await build({ entryPoints: [here + entry], bundle: true, minify: true, format: 'iife', write: false, define, legalComments: 'none' })).outputFiles[0].text;
const worker = await bundle('worker.js');
const main = await bundle('main.js', { __WORKER__: JSON.stringify(worker) });
const out = resolve(process.argv[2] || here + '../dist-city');
mkdirSync(out, { recursive: true });
const html = readFileSync(here + 'page.html', 'utf8').replace('<!--SCRIPT-->', () => `<script>${main.replace(/<\/script/gi, '<\\/script')}</script>`);
writeFileSync(join(out, 'index.html'), html);
console.log(`${join(out, 'index.html')} ${(html.length / 1024).toFixed(0)} KB`);
