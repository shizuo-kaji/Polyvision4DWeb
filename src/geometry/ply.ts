import { computeRadius, type PointCloud4D } from './cloud';
import { createRng } from '../math/random';

type PlyType = 'int8' | 'uint8' | 'int16' | 'uint16' | 'int32' | 'uint32' | 'float32' | 'float64';

const TYPE_ALIASES: Record<string, PlyType> = {
  char: 'int8', int8: 'int8', uchar: 'uint8', uint8: 'uint8',
  short: 'int16', int16: 'int16', ushort: 'uint16', uint16: 'uint16',
  int: 'int32', int32: 'int32', uint: 'uint32', uint32: 'uint32',
  float: 'float32', float32: 'float32', double: 'float64', float64: 'float64',
};
const TYPE_SIZE: Record<PlyType, number> = { int8: 1, uint8: 1, int16: 2, uint16: 2, int32: 4, uint32: 4, float32: 4, float64: 8 };

interface Property { name: string; type: PlyType; list?: { count: PlyType; item: PlyType } }
interface Element { name: string; count: number; props: Property[] }

export interface PlyHeader {
  format: 'ascii' | 'binary_little_endian' | 'binary_big_endian';
  elements: Element[];
  headerLength: number;
  comments: string[];
}

export function parsePlyHeader(bytes: Uint8Array): PlyHeader {
  const limit = Math.min(bytes.length, 64 * 1024);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, limit));
  const end = head.search(/end_header\r?\n/);
  if (!head.startsWith('ply') || end < 0) throw new Error('Not a PLY file (missing "ply" magic or end_header).');
  const endLine = head.slice(end).match(/end_header\r?\n/)![0];
  const headerLength = end + endLine.length;
  const lines = head.slice(0, end).split(/\r?\n/);
  let format: PlyHeader['format'] | null = null;
  const elements: Element[] = [];
  const comments: string[] = [];
  for (const raw of lines) {
    const parts = raw.trim().split(/\s+/);
    switch (parts[0]) {
      case 'format':
        if (parts[1] !== 'ascii' && parts[1] !== 'binary_little_endian' && parts[1] !== 'binary_big_endian') {
          throw new Error(`Unsupported PLY format: ${parts[1]}`);
        }
        format = parts[1];
        break;
      case 'element':
        elements.push({ name: parts[1], count: Number(parts[2]), props: [] });
        break;
      case 'property': {
        const el = elements[elements.length - 1];
        if (!el) throw new Error('PLY property before element');
        if (parts[1] === 'list') {
          el.props.push({ name: parts[4], type: 'uint8', list: { count: toType(parts[2]), item: toType(parts[3]) } });
        } else {
          el.props.push({ name: parts[2], type: toType(parts[1]) });
        }
        break;
      }
      case 'comment':
        comments.push(raw.trim().slice(8));
        break;
    }
  }
  if (!format) throw new Error('PLY header has no format line');
  return { format, elements, headerLength, comments };
}

function toType(t: string): PlyType {
  const r = TYPE_ALIASES[t];
  if (!r) throw new Error(`Unknown PLY type: ${t}`);
  return r;
}

const COLOR_NAMES: Record<string, number> = { red: 0, r: 0, diffuse_red: 0, green: 1, g: 1, diffuse_green: 1, blue: 2, b: 2, diffuse_blue: 2 };
const POS_NAMES: Record<string, number> = { x: 0, y: 1, z: 2, w: 3 };

/**
 * Parse a (3D or 4D) PLY point cloud. Missing `w` → 0, missing colours → light grey.
 * Colour properties are matched by name, so files with "red blue green" order work too.
 */
export function parsePly(buffer: ArrayBuffer): PointCloud4D {
  const bytes = new Uint8Array(buffer);
  const header = parsePlyHeader(bytes);
  const vertex = header.elements.find((e) => e.name === 'vertex');
  if (!vertex) throw new Error('PLY file has no vertex element');
  const n = vertex.count;
  const positions = new Float32Array(n * 4);
  const colors = new Uint8Array(n * 3).fill(200);
  const posIndex = vertex.props.map((p) => POS_NAMES[p.name] ?? -1);
  const colIndex = vertex.props.map((p) => COLOR_NAMES[p.name] ?? -1);
  const colIsFloat = vertex.props.map((p) => p.type === 'float32' || p.type === 'float64');

  const store = (i: number, k: number, v: number) => {
    if (posIndex[k] >= 0) positions[i * 4 + posIndex[k]] = v;
    else if (colIndex[k] >= 0) colors[i * 3 + colIndex[k]] = colIsFloat[k] ? Math.round(Math.max(0, Math.min(1, v)) * 255) : v;
  };

  if (header.format === 'ascii') {
    const text = new TextDecoder('latin1').decode(bytes.subarray(header.headerLength));
    // Values may be separated by spaces, tabs or newlines (all three styles occur in the Polyvision data).
    const tokens = text.split(/\s+/).filter((t) => t.length > 0);
    let t = 0;
    for (const el of header.elements) {
      if (el !== vertex) {
        for (let i = 0; i < el.count; i++) for (const p of el.props) {
          if (p.list) t += Number(tokens[t]) + 1;
          else t++;
        }
        continue;
      }
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < el.props.length; k++) {
          const p = el.props[k];
          if (p.list) {
            t += Number(tokens[t]) + 1;
            continue;
          }
          store(i, k, Number(tokens[t++]));
        }
      }
      break;
    }
  } else {
    const view = new DataView(buffer);
    const le = header.format === 'binary_little_endian';
    let o = header.headerLength;
    const read = (type: PlyType): number => {
      let v: number;
      switch (type) {
        case 'int8': v = view.getInt8(o); break;
        case 'uint8': v = view.getUint8(o); break;
        case 'int16': v = view.getInt16(o, le); break;
        case 'uint16': v = view.getUint16(o, le); break;
        case 'int32': v = view.getInt32(o, le); break;
        case 'uint32': v = view.getUint32(o, le); break;
        case 'float32': v = view.getFloat32(o, le); break;
        default: v = view.getFloat64(o, le);
      }
      o += TYPE_SIZE[type];
      return v;
    };
    for (const el of header.elements) {
      const isVertex = el === vertex;
      for (let i = 0; i < el.count; i++) {
        for (let k = 0; k < el.props.length; k++) {
          const p = el.props[k];
          if (p.list) {
            const c = read(p.list.count);
            o += c * TYPE_SIZE[p.list.item];
            continue;
          }
          const v = read(p.type);
          if (isVertex) store(i, k, v);
        }
      }
      if (isVertex) break;
    }
  }
  return { positions, colors, count: n, radius: computeRadius(positions) };
}

/**
 * Compact binary format used for large bundled clouds ("P4B1"):
 * magic(4) | count u32 | scale f32 | int16 xyzw × count | uint8 rgb × count  (little endian).
 */
export function parseP4B(buffer: ArrayBuffer): PointCloud4D {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== 'P4B1') throw new Error('Not a P4B file');
  const count = view.getUint32(4, true);
  const scale = view.getFloat32(8, true);
  const q = new Int16Array(buffer, 12, count * 4);
  const positions = new Float32Array(count * 4);
  const k = scale / 32767;
  for (let i = 0; i < q.length; i++) positions[i] = q[i] * k;
  const colors = new Uint8Array(buffer, 12 + count * 8, count * 3).slice();
  // Deterministic Fisher-Yates shuffle so strided progressive LOD subsamples uniformly.
  const rng = createRng(42);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    if (i === j) continue;
    const pi = i * 4, pj = j * 4;
    for (let k = 0; k < 4; k++) {
      const tmp = positions[pi + k];
      positions[pi + k] = positions[pj + k];
      positions[pj + k] = tmp;
    }
    const ci = i * 3, cj = j * 3;
    for (let k = 0; k < 3; k++) {
      const tmp = colors[ci + k];
      colors[ci + k] = colors[cj + k];
      colors[cj + k] = tmp;
    }
  }
  return { positions, colors, count, radius: computeRadius(positions) };
}
