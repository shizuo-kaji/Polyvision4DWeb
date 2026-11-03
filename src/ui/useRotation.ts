import { useEffect, useState } from 'react';
import { scene } from '../state/scene';
import type { Mat4 } from '../math/mat4';

/** Current rotation, sampled at most `hz` times per second (the scene changes every frame). */
export function useRotation(hz = 12): Mat4 {
  const [R, setR] = useState<Mat4>(() => scene.rotation);
  useEffect(() => {
    let dirty = false;
    const off = scene.onChange(() => {
      dirty = true;
    });
    const id = setInterval(() => {
      if (dirty) {
        dirty = false;
        setR(scene.rotation);
      }
    }, 1000 / hz);
    return () => {
      off();
      clearInterval(id);
    };
  }, [hz]);
  return R;
}
