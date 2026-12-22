import { CATALOG, defaultParams, findObject, type Params } from '../geometry/catalog';
import { parsePly, parseP4B } from '../geometry/ply';
import { CloudBuilder, positionColor, type PointCloud4D } from '../geometry/cloud';
import { scene } from './scene';
import { useStore } from './store';

let requestId = 0;
const MAX_CACHE = 14;
const MAX_CACHE_BYTES = 128 * 1024 * 1024;
const cache = new Map<string, { cloud: PointCloud4D; pinned: boolean; bytes: number }>();

function cloudBytes(cloud: PointCloud4D): number {
  let b = cloud.positions.byteLength + cloud.colors.byteLength;
  if (cloud.surface) {
    if (cloud.surface.positions !== cloud.positions) b += cloud.surface.positions.byteLength;
    if (cloud.surface.colors !== cloud.colors) b += cloud.surface.colors.byteLength;
    b += cloud.surface.triangles.byteLength + cloud.surface.edges.byteLength;
    if (cloud.surface.cells) {
      b += cloud.surface.cells.positions.byteLength + cloud.surface.cells.tets.byteLength + cloud.surface.cells.cellColors.byteLength;
    }
  }
  return b;
}

function cacheTotalBytes(): number {
  let total = 0;
  for (const v of cache.values()) total += v.bytes;
  return total;
}

function cacheGet(key: string): PointCloud4D | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  cache.delete(key);
  cache.set(key, entry);
  return entry.cloud;
}

function cacheSet(key: string, cloud: PointCloud4D, pinned: boolean) {
  const bytes = cloudBytes(cloud);
  if (!pinned && bytes > MAX_CACHE_BYTES * 0.6) return;
  if (cache.has(key)) cache.delete(key);
  cache.set(key, { cloud, pinned, bytes });
  while (cache.size > MAX_CACHE || cacheTotalBytes() > MAX_CACHE_BYTES) {
    const oldest = [...cache.entries()].find(([, v]) => !v.pinned);
    if (!oldest) break;
    cache.delete(oldest[0]);
  }
}

export function clearObjectCache() {
  cache.clear();
}

export function cacheStats(): { entries: number; bytes: number } {
  return { entries: cache.size, bytes: cacheTotalBytes() };
}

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
    let cloud = cacheGet(key);
    if (!cloud) {
      // let the UI paint the loading state before heavy work
      await new Promise((r) => setTimeout(r, 0));
      cloud = await def.generate(p, { baseUrl: document.baseURI, seed: st.seed });
      cacheSet(key, cloud, def.category === 'data' || def.id === 'bifmeasure');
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
  const data: Record<string, unknown> = {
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
  if (st.sliceMode !== 'off') {
    data.sm = st.sliceMode;
    data.sp2 = Math.round(scene.slicePos * 1e3) / 1e3;
    data.sw = Math.round(st.sliceWidth * 1e3) / 1e3;
    if (st.sliceAuto) data.sa = 1;
    if (st.sliceFrame !== 'perView') data.sf = st.sliceFrame;
  }
  if (st.projMode !== 'ortho') data.pm = st.projMode;
  if (st.isoContours) data.ic = 1;
  if (st.colorMode !== 'original') data.cm = st.colorMode;
  if (st.glow) data.gl = 1;
  if (st.cameraW !== 3) data.cw = Math.round(st.cameraW * 1e2) / 1e2;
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
    const sliceMode = ['off', 'ghost', 'clip', 'section'].includes(data.sm) ? data.sm : 'off';
    const slicePos = Number.isFinite(data.sp2) ? Math.max(-1, Math.min(1, data.sp2)) : 0;
    const sliceWidth = Number.isFinite(data.sw) ? Math.max(0.03, Math.min(0.45, data.sw)) : 0.14;
    const projMode = ['ortho', 'persp', 'stereo'].includes(data.pm) ? data.pm : (data.q ? 'persp' : 'ortho');
    st.set({
      projectionSet: data.s ? 'substitution' : 'cyclic',
      visibility: ['all', 'selected', 'others'].includes(data.v) ? data.v : 'all',
      layout: ['grid', 'focus', 'diamond'].includes(data.l) ? data.l : st.layout,
      projMode,
      perspective: projMode === 'persp',
      cameraW: Number.isFinite(data.cw) ? Math.max(1.2, Math.min(8, data.cw)) : 3,
      mirror: !!data.m,
      omega: Array.isArray(data.w) && data.w.length === 6 ? data.w.map(Number) : st.omega,
      spinning: !!data.sp,
      selected: Number(data.sel) % 4 || 0,
      renderMode: ['points', 'surface', 'surfaceEdges'].includes(data.rm) ? data.rm : 'points',
      surfaceOpacity: Number.isFinite(data.so) ? Math.max(0.1, Math.min(1, data.so)) : 0.45,
      sliceMode,
      sliceFrame: data.sf === 'shared' ? 'shared' : 'perView',
      slicePos,
      sliceWidth,
      sliceAuto: !!data.sa,
      isoContours: !!data.ic,
      colorMode: data.cm === 'hidden' ? 'hidden' : 'original',
      glow: !!data.gl,
    });
    scene.setSlicePos(slicePos);
    if (Array.isArray(data.r) && data.r.length === 16) scene.setRotation(Float64Array.from(data.r.map(Number)));
    void loadObject(def.id, { ...defaultParams(def), ...(data.p ?? {}) }, { keepRotation: true });
    return true;
  } catch {
    return false;
  }
}
