import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SurfaceView, surfaceGeometry } from './SurfaceView';
import { SectionView, sectionGeometry } from './SectionView';
import { cliffordTorus } from '../geometry/surfaces';
import { tesseract } from '../geometry/polytopes';
import { createRng } from '../math/random';
import { identity } from '../math/mat4';

describe('surface projection', () => {
  it('shares geometry between views and switches faces and structural edges without rebuilding buffers', () => {
    const geometry = surfaceGeometry(cliffordTorus(16, 0).surface!);
    const a = new SurfaceView(), b = new SurfaceView();
    a.setGeometry(geometry); b.setGeometry(geometry);
    const settings = { perspective: true, cameraW: 1.4, mirror: true, hiddenColor: true, fog: 0.3, surfaceOpacity: 0.6 };
    a.update(identity(), 1, settings, 'surfaceEdges', 3, 2);
    b.update(identity(), 1, settings, 'surface', 3, 2);
    expect(a.visible && b.visible).toBe(true);
    expect(a.children[1].visible).toBe(true);
    expect(b.children[1].visible).toBe(false);
    const face = a.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>;
    const edge = a.children[1] as THREE.LineSegments<THREE.BufferGeometry, THREE.RawShaderMaterial>;
    expect(face.geometry).toBe((b.children[0] as THREE.Mesh).geometry);
    expect(face.material.uniforms.uOpacity.value).toBe(0.6);
    expect(face.material.uniforms.uMirror.value).toBe(-1);
    expect(face.material.side).toBe(THREE.DoubleSide);
    expect(face.material.depthWrite).toBe(false);
    expect(face.material.transparent).toBe(true);
    expect(face.material.forceSinglePass).toBe(false);
    // F2 fix: edges remain opaque with depthWrite in non-ghost/non-section modes
    expect(edge.material.transparent).toBe(false);
    expect(edge.material.depthWrite).toBe(true);
    // F6 fix: ghost & section modes make edges transparent without depthWrite
    a.update(identity(), 1, { ...settings, sliceMode: 'ghost', isoContours: true, projMode: 'stereo' }, 'surfaceEdges', 3, 2);
    expect(edge.material.transparent).toBe(true);
    expect(edge.material.depthWrite).toBe(false);
    expect(face.material.uniforms.uIso.value).toBe(1);
    expect(face.material.uniforms.uProjMode.value).toBe(2);
    a.update(identity(), 1, { ...settings, surfaceOpacity: 1 }, 'surface', 3, 2);
    expect(face.material.depthWrite).toBe(true);
    expect(face.material.transparent).toBe(false);
    a.update(identity(), 1, settings, 'points', 3, 2);
    expect(a.visible).toBe(false);
    b.setGeometry(null);
    b.update(identity(), 1, settings, 'surfaceEdges', 3, 2);
    expect(b.visible).toBe(false);
    a.dispose(); b.dispose();
    geometry.faces.dispose(); geometry.edges.dispose();
  });

  it('builds instanced marching-tetrahedra geometry for polytope cells and curves for surfaces', () => {
    const tess = tesseract([1], 4, 'direction', createRng(1)).surface!;
    const tg = sectionGeometry(tess);
    expect(tg.kind).toBe('tets');
    expect(tg.geometry.instanceCount).toBe(40);
    const sv = new SectionView();
    sv.setGeometry(tg);
    sv.update(identity(), 2, true, { projMode: 'ortho', cameraW: 3, mirror: false, slicePos: 0, sliceNormal: [0, 0, 0, 1] });
    expect(sv.visible).toBe(true);
    sv.update(identity(), 2, false, { projMode: 'ortho', cameraW: 3, mirror: false, slicePos: 0, sliceNormal: [0, 0, 0, 1] });
    expect(sv.visible).toBe(false);
    sv.dispose();
    tg.geometry.dispose();

    const cg = sectionGeometry(cliffordTorus(12, 0).surface!);
    expect(cg.kind).toBe('curves');
    expect(cg.geometry.instanceCount).toBe(2 * 12 * 12);
    cg.geometry.dispose();
  });
});
