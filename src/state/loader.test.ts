import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeShareState, encodeShareState } from './loader';
import { DEFAULT_SETTINGS, useStore } from './store';
import { scene } from './scene';

describe('surface display in share links', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { baseURI: 'http://localhost/' });
    useStore.setState({ ...DEFAULT_SETTINGS });
  });
  afterEach(() => {
    scene.setCloud(null);
    useStore.setState({ ...DEFAULT_SETTINGS });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const hash = (data: object) => '#v1=' + btoa(JSON.stringify({ o: 'tesseract', ...data }));

  it('restores surface mode and opacity along with the object geometry', async () => {
    useStore.getState().set({ renderMode: 'surfaceEdges', surfaceOpacity: 0.35 });
    const link = encodeShareState();
    useStore.getState().set({ renderMode: 'points', surfaceOpacity: 1 });
    expect(decodeShareState(link)).toBe(true);
    await vi.runAllTimersAsync();
    expect(useStore.getState()).toMatchObject({ renderMode: 'surfaceEdges', surfaceOpacity: 0.35, load: { status: 'ready' } });
    expect(scene.cloud?.surface?.triangles.length).toBe(144);
  });

  it('keeps old links as point clouds and validates new settings', async () => {
    useStore.getState().set({ renderMode: 'surface' });
    expect(decodeShareState(hash({}))).toBe(true);
    await vi.runAllTimersAsync();
    expect(useStore.getState().renderMode).toBe('points');
    expect(decodeShareState(hash({ rm: 'unknown', so: 99 }))).toBe(true);
    await vi.runAllTimersAsync();
    expect(useStore.getState()).toMatchObject({ renderMode: 'points', surfaceOpacity: 1 });
    expect(decodeShareState(hash({ rm: 'surface', so: '0.5' }))).toBe(true);
    await vi.runAllTimersAsync();
    expect(useStore.getState()).toMatchObject({ renderMode: 'surface', surfaceOpacity: 0.45 });
  });

  it('round-trips slice, frame, projMode, isoContours, color, glow and cameraW settings in share links', async () => {
    useStore.getState().set({ sliceMode: 'section', sliceFrame: 'shared', sliceAuto: true, projMode: 'stereo', isoContours: true, sliceWidth: 0.22, colorMode: 'hidden', glow: true, cameraW: 2.1 });
    scene.setSlicePos(0.35);
    const link = encodeShareState();
    useStore.getState().set({ sliceMode: 'off', sliceFrame: 'perView', sliceAuto: false, projMode: 'ortho', isoContours: false, sliceWidth: 0.14, colorMode: 'original', glow: false, cameraW: 3 });
    scene.setSlicePos(0);
    expect(decodeShareState(link)).toBe(true);
    await vi.runAllTimersAsync();
    expect(useStore.getState()).toMatchObject({ sliceMode: 'section', sliceFrame: 'shared', sliceAuto: true, projMode: 'stereo', isoContours: true, sliceWidth: 0.22, colorMode: 'hidden', glow: true, cameraW: 2.1 });
    expect(scene.slicePos).toBeCloseTo(0.35, 3);
  });
});
