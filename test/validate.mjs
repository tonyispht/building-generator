// Khronos glTF validator over every exported .glb/.gltf (run after verify_blender.py, which unzips).
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import validator from 'gltf-validator';

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
let errors = 0, warnings = 0, n = 0;
const codes = new Set();
for (const file of walk('test/out/exports').filter((f) => /\.(glb|gltf)$/.test(f))) {
  const report = await validator.validateBytes(new Uint8Array(readFileSync(file)), {
    externalResourceFunction: async (uri) => new Uint8Array(readFileSync(join(dirname(file), uri))),
  });
  n++;
  errors += report.issues.numErrors;
  warnings += report.issues.numWarnings;
  for (const m of report.issues.messages) if (m.severity < 2) codes.add(`${m.code}: ${m.message}`);
}
console.log(`${n} glTF files: ${errors} errors, ${warnings} warnings`, [...codes].slice(0, 8));
process.exit(errors ? 1 : 0);
