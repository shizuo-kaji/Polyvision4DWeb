import { CATALOG, defaultParams, findObject, type Params } from '../geometry/catalog';
import { parsePly, parseP4B } from '../geometry/ply';
import { CloudBuilder, positionColor, type PointCloud4D } from '../geometry/cloud';
import { scene } from './scene';
import { useStore } from './store';

let requestId = 0;
const cache = new Map<string, PointCloud4D>();

function cacheKey(id: string, params: Params, seed: number) {
  return `${id}|${seed}|${JSON.stringify(params)}`;
}

/** Generate (or fetch) a catalog object and make it current. */
export async function loadObject(id: string, params?: Params, opts: { keepRotation?: boolean } = {}) {
  const def = findObject(id) ?? CATALOG[0];
  const st = useStore.getState();
  const p = params ?? defaultParams(def);
  const my = ++requestId;
  st.set({ objectId: def.id, params: p, customName: null, load: { status: 'loading', count: st.load.count } });
  try {
    const key = cacheKey(def.id, p, st.seed);
    let cloud = cache.get(key);
    if (!cloud) {
      // let the UI paint the loading state before heavy work
      await new Promise((r) => setTimeout(r, 0));
      cloud = await def.generate(p, { baseUrl: document.baseURI, seed: st.seed });
      if (def.category === 'data') cache.set(key, cloud);
    }
    if (my !== requestId) return;
    scene.setCloud(cloud);
    if (!opts.keepRotation) scene.stopInertia();
    useStore.getState().set({ load: { status: 'ready', count: cloud.count } });
  } catch (e) {
    if (my !== requestId) return;
    useStore.getState().set({ load: { status: 'error', count: 0, error: e instanceof Error ? e.message : String(e) } });
  }
}

let paramTimer: ReturnType<typeof setTimeout> | undefined;

/** Regenerate the current object after a parameter change (debounced). */
export function updateParam(key: string, value: Params[string]) {
  const st = useStore.getState();
  st.setParam(key, value);
  clearTimeout(paramTimer);
  paramTimer = setTimeout(() => {
    const s = useStore.getState();
    void loadObject(s.objectId, s.params, { keepRotation: true });
  }, 120);
}

/**
 * Import a user file: PLY (ascii/binary, with x y z w or x y z + uv/w column), P4B, or CSV/TXT with
 * 4 (+3 colour) numeric columns.
 */
export async function importFile(file: File) {
  const st = useStore.getState();
  const my = ++requestId;
  st.set({ load: { status: 'loading', count: 0 } });
  try {
    const buf = await file.arrayBuffer();
    const head = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(4, buf.byteLength)));
    let cloud: PointCloud4D;
    if (head === 'P4B1') cloud = parseP4B(buf);
    else if (head.startsWith('ply')) cloud = parsePly(buf);
    else cloud = parseTable(new TextDecoder().decode(buf));
    if (cloud.count === 0) throw new Error('No points found');
    if (my !== requestId) return;
    scene.setCloud(cloud);
    useStore.getState().set({ customName: file.name, load: { status: 'ready', count: cloud.count } });
  } catch (e) {
    useStore.getState().set({ load: { status: 'error', count: 0, error: e instanceof Error ? e.message : String(e) } });
  }
}

function parseTable(text: string): PointCloud4D {
  const b = new CloudBuilder();
  for (const line of text.split(/\r?\n/)) {
    const v = line.trim().split(/[\s,;]+/).map(Number);
    if (v.length < 4 || v.slice(0, 4).some((x) => !Number.isFinite(x))) continue;
    let c: number[];
    if (v.length >= 7 && v.slice(4, 7).every(Number.isFinite)) {
      c = v.slice(4, 7);
      if (c.some((x) => x > 1)) c = c.map((x) => x / 255);
    } else c = positionColor(v[0], v[1], v[2], v[3]);
    b.add(v[0], v[1], v[2], v[3], c[0], c[1], c[2]);
  }
  return b.build();
}

// --------------------------------------------------------------------------------------------
// Shareable URL state (hash): object, params, rotation, view options.

export function encodeShareState(): string {
  const st = useStore.getState();
  const R = Array.from(scene.rotation, (x) => Math.round(x * 1e4) / 1e4);
  const data = {
    o: st.objectId,
    p: st.params,
    r: R,
    s: st.projectionSet === 'substitution' ? 1 : 0,
    v: st.visibility,
    l: st.layout,
    q: st.perspective ? 1 : 0,
    m: st.mirror ? 1 : 0,
    w: st.omega,
    sp: st.spinning ? 1 : 0,
    sel: st.selected,
    rm: st.renderMode,
    so: st.surfaceOpacity,
  };
  return '#v1=' + btoa(unescape(encodeURIComponent(JSON.stringify(data))));
}

export function decodeShareState(hash: string): boolean {
  const m = hash.match(/#v1=([A-Za-z0-9+/=]+)/);
  if (!m) return false;
  try {
    const data = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
    const def = findObject(data.o);
    if (!def) return false;
    const st = useStore.getState();
    st.set({
      projectionSet: data.s ? 'substitution' : 'cyclic',
      visibility: ['all', 'selected', 'others'].includes(data.v) ? data.v : 'all',
      layout: ['grid', 'focus', 'diamond'].includes(data.l) ? data.l : st.layout,
      perspective: !!data.q,
      mirror: !!data.m,
      omega: Array.isArray(data.w) && data.w.length === 6 ? data.w.map(Number) : st.omega,
      spinning: !!data.sp,
      selected: Number(data.sel) % 4 || 0,
      renderMode: ['points', 'surface', 'surfaceEdges'].includes(data.rm) ? data.rm : 'points',
      surfaceOpacity: Number.isFinite(data.so) ? Math.max(0.1, Math.min(1, data.so)) : 0.45,
    });
    if (Array.isArray(data.r) && data.r.length === 16) scene.setRotation(Float64Array.from(data.r.map(Number)));
    void loadObject(def.id, { ...defaultParams(def), ...(data.p ?? {}) }, { keepRotation: true });
    return true;
  } catch {
    return false;
  }
}
