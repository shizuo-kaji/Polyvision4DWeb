#!/usr/bin/env node
// Convert a (binary little-endian or ASCII) 4D PLY point cloud into the compact P4B1 format used by the web app.
// Usage: node scripts/convert-ply.mjs <input.ply> <output.p4b> [maxPoints]
import { readFileSync, writeFileSync } from 'node:fs';

const [input, output, maxArg] = process.argv.slice(2);
if (!input || !output) {
  console.error('Usage: node scripts/convert-ply.mjs <input.ply> <output.p4b> [maxPoints]');
  process.exit(1);
}

const buf = readFileSync(input);
const headEnd = buf.indexOf('end_header');
const header = buf.subarray(0, headEnd).toString('latin1').split(/\r?\n/);
const dataStart = buf.indexOf('\n', headEnd) + 1;
const format = header.find((l) => l.startsWith('format')).split(/\s+/)[1];
const props = [];
let count = 0;
let inVertex = false;
for (const line of header) {
  const p = line.trim().split(/\s+/);
  if (p[0] === 'element') {
    inVertex = p[1] === 'vertex';
    if (inVertex) count = Number(p[2]);
  } else if (p[0] === 'property' && inVertex) {
    props.push({ name: p[p.length - 1], type: p[1] });
  }
}
const SIZE = { float: 4, float32: 4, double: 8, float64: 8, uchar: 1, uint8: 1, char: 1, int8: 1 };
const stride = props.reduce((s, p) => s + SIZE[p.type], 0);

const values = (i) => {
  const out = {};
  if (format === 'binary_little_endian') {
    let o = dataStart + i * stride;
    for (const p of props) {
      const t = p.type;
      out[p.name] = t.startsWith('float') ? buf.readFloatLE(o) : t === 'double' || t === 'float64' ? buf.readDoubleLE(o) : buf.readUInt8(o);
      o += SIZE[t];
    }
  }
  return out;
};

let rows;
if (format === 'ascii') {
  const tokens = buf.subarray(dataStart).toString('latin1').split(/\s+/).filter(Boolean).map(Number);
  rows = (i) => Object.fromEntries(props.map((p, k) => [p.name, tokens[i * props.length + k]]));
} else {
  rows = values;
}

const max = maxArg ? Math.min(Number(maxArg), count) : count;
const step = count / max;
let scale = 0;
const picked = [];
for (let k = 0; k < max; k++) {
  const r = rows(Math.floor(k * step));
  const p = [r.x ?? 0, r.y ?? 0, r.z ?? 0, r.w ?? 0];
  for (const v of p) scale = Math.max(scale, Math.abs(v));
  picked.push([p, [r.red ?? 200, r.green ?? 200, r.blue ?? 200]]);
}

const out = Buffer.alloc(12 + max * 8 + max * 3);
out.write('P4B1', 0, 'latin1');
out.writeUInt32LE(max, 4);
out.writeFloatLE(scale, 8);
picked.forEach(([p, c], i) => {
  p.forEach((v, a) => out.writeInt16LE(Math.round((v / scale) * 32767), 12 + i * 8 + a * 2));
  c.forEach((v, a) => out.writeUInt8(v, 12 + max * 8 + i * 3 + a));
});
writeFileSync(output, out);
console.log(`Wrote ${max} points (scale ${scale.toFixed(4)}) → ${output} (${(out.length / 1e6).toFixed(2)} MB)`);
