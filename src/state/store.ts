import { create } from 'zustand';
import type { ProjectionSet } from '../math/rotation4d';
import type { Params } from '../geometry/catalog';

export type Lang = 'en' | 'ja';
export type AppMode = 'explore' | 'lab';
export type Layout = 'grid' | 'focus' | 'diamond';
/** Which projections are drawn — mirrors the original `ProjectionType` (4 = all, 1 = only selected, 3 = all but selected). */
export type Visibility = 'all' | 'selected' | 'others';
export type ManipMode = 'rotate3d' | 'rotate4d' | 'isoLeft' | 'isoRight' | 'pvp';
export type ColorMode = 'original' | 'hidden';
export type RenderMode = 'points' | 'surface' | 'surfaceEdges';
export type SliceMode = 'off' | 'ghost' | 'clip' | 'section';
export type SliceFrame = 'perView' | 'shared';
export type ProjMode = 'ortho' | 'persp' | 'stereo';

export interface LoadState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  count: number;
  error?: string;
}

export interface ViewSettings {
  lang: Lang;
  mode: AppMode;
  objectId: string;
  params: Params;
  seed: number;
  customName: string | null;
  projectionSet: ProjectionSet;
  selected: number;
  visibility: Visibility;
  layout: Layout;
  perspective: boolean;
  projMode: ProjMode;
  /** Distance of the 4D eye from the origin along the hidden axis (object normalized to the unit ball). */
  cameraW: number;
  manip: ManipMode;
  spinning: boolean;
  /** Angular velocity weights for the planes xy, xz, xw, yz, yw, zw (as in the original `AutoRotator`). */
  omega: number[];
  /** Turns per 10 s at weight 1. */
  spinSpeed: number;
  mirror: boolean;
  pointScale: number;
  colorMode: ColorMode;
  renderMode: RenderMode;
  surfaceOpacity: number;
  sliceMode: SliceMode;
  sliceFrame: SliceFrame;
  slicePos: number;
  sliceWidth: number;
  sliceAuto: boolean;
  sliceSpeed: number;
  isoContours: boolean;
  oit: boolean;
  showSpinPlanes: boolean;
  demoOpen: boolean;
  demoCollapsed: boolean;
  demoIndex: number;
  glow: boolean;
  fog: number;
  showGizmo: boolean;
  showLabels: boolean;
  zoom: number;
  libraryOpen: boolean;
  inspectorOpen: boolean;
  helpOpen: boolean;
  load: LoadState;
}

interface Actions {
  set: (patch: Partial<ViewSettings>) => void;
  setParam: (key: string, value: Params[string]) => void;
}

export const PERSISTED_KEYS = ['lang', 'pointScale', 'colorMode', 'renderMode', 'surfaceOpacity', 'glow', 'fog', 'showGizmo', 'showLabels', 'layout', 'projectionSet'] as const;
const STORAGE_KEY = 'polyvision:prefs:v2';

function loadPrefs(): Partial<ViewSettings> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const prefs = JSON.parse(raw) as Partial<ViewSettings>;
    if (!['points', 'surface', 'surfaceEdges'].includes(prefs.renderMode ?? '')) delete prefs.renderMode;
    if (typeof prefs.surfaceOpacity === 'number' && Number.isFinite(prefs.surfaceOpacity)) prefs.surfaceOpacity = Math.max(0.1, Math.min(1, prefs.surfaceOpacity));
    else delete prefs.surfaceOpacity;
    return prefs;
  } catch {
    return {};
  }
}

export const DEFAULT_SETTINGS: ViewSettings = {
  lang: 'en',
  mode: 'explore',
  objectId: 'tesseract',
  params: {},
  seed: 42,
  customName: null,
  projectionSet: 'cyclic',
  selected: 0,
  visibility: 'all',
  layout: 'grid',
  perspective: false,
  projMode: 'ortho',
  cameraW: 3,
  manip: 'rotate3d',
  spinning: true,
  omega: [1, 0, 0, 0, 0, 1],
  spinSpeed: 0.6,
  mirror: false,
  pointScale: 1,
  colorMode: 'original',
  renderMode: 'points',
  surfaceOpacity: 0.45,
  sliceMode: 'off',
  sliceFrame: 'perView',
  slicePos: 0,
  sliceWidth: 0.14,
  sliceAuto: false,
  sliceSpeed: 0.6,
  isoContours: false,
  oit: true,
  showSpinPlanes: false,
  demoOpen: false,
  demoCollapsed: false,
  demoIndex: 0,
  glow: false,
  fog: 0.35,
  showGizmo: true,
  showLabels: true,
  zoom: 1,
  libraryOpen: true,
  inspectorOpen: true,
  helpOpen: false,
  load: { status: 'idle', count: 0 },
};

export const useStore = create<ViewSettings & Actions>((set) => ({
  ...DEFAULT_SETTINGS,
  ...loadPrefs(),
  set: (patch) =>
    set((s) => {
      if ('projMode' in patch && patch.projMode !== undefined && !('perspective' in patch)) {
        return { ...patch, perspective: patch.projMode === 'persp' };
      }
      if ('perspective' in patch && patch.perspective !== undefined && !('projMode' in patch)) {
        const projMode: ProjMode = patch.perspective ? 'persp' : s.projMode === 'stereo' ? 'stereo' : 'ortho';
        return { ...patch, projMode };
      }
      return patch;
    }),
  setParam: (key, value) => set((s) => ({ params: { ...s.params, [key]: value } })),
}));

useStore.subscribe((s, prev) => {
  if (PERSISTED_KEYS.some((k) => s[k] !== prev[k])) {
    const prefs: Record<string, unknown> = {};
    for (const k of PERSISTED_KEYS) prefs[k] = s[k];
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      /* storage may be unavailable (private mode) */
    }
  }
});

/** Indices of the projections that are drawn. */
export function visibleViews(visibility: Visibility, selected: number): number[] {
  if (visibility === 'selected') return [selected];
  if (visibility === 'others') return [0, 1, 2, 3].filter((i) => i !== selected);
  return [0, 1, 2, 3];
}
