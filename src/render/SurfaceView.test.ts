import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SurfaceView, surfaceGeometry } from './SurfaceView';
import { cliffordTorus } from '../geometry/surfaces';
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
    expect(face.geometry).toBe((b.children[0] as THREE.Mesh).geometry);
    expect(face.material.uniforms.uOpacity.value).toBe(0.6);
    expect(face.material.uniforms.uMirror.value).toBe(-1);
    expect(face.material.side).toBe(THREE.DoubleSide);
    expect(face.material.depthWrite).toBe(false);
    expect(face.material.transparent).toBe(true);
    expect(face.material.forceSinglePass).toBe(false);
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
});
