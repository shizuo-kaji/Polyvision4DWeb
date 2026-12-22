import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_SCENES, applyDemo, applyDemoById } from './demos';
import { findObject } from '../geometry/catalog';
import { DEFAULT_SETTINGS, useStore } from '../state/store';
import { scene } from '../state/scene';

describe('guided 4D demos', () => {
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

  it('defines 12 valid bilingual demos referencing existing catalog objects', () => {
    expect(DEMO_SCENES.length).toBe(12);
    for (const demo of DEMO_SCENES) {
      expect(findObject(demo.objectId), demo.id).toBeDefined();
      expect(demo.title.en.length).toBeGreaterThan(0);
      expect(demo.title.ja.length).toBeGreaterThan(0);
      expect(demo.story.en.length).toBeGreaterThan(0);
      expect(demo.story.ja.length).toBeGreaterThan(0);
      expect(demo.tryIt.en.length).toBeGreaterThan(0);
      expect(demo.tryIt.ja.length).toBeGreaterThan(0);
    }
  });

  it('applies exact shared MRI demo cleanly and resolves deep links by id', async () => {
    expect(applyDemoById('tesseract-mri')).toBe(true);
    expect(applyDemoById('does-not-exist')).toBe(false);
    expect(useStore.getState()).toMatchObject({
      demoOpen: true,
      demoIndex: 1,
      sliceMode: 'section',
      sliceFrame: 'shared',
      sliceAuto: true,
      layout: 'focus',
    });
    await vi.runAllTimersAsync();
    expect(scene.cloud?.surface?.cells?.tets.length).toBe(40 * 4);

    applyDemo(-1);
    expect(useStore.getState().demoIndex).toBe(DEMO_SCENES.length - 1);
  });
});
