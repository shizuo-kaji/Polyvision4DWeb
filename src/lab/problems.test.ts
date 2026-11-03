import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRng } from '../math/random';
import { isRotation } from '../math/rotation4d';
import { correctAnswer, parseProblemList, problemCloud, randomProblem, serializeProblem, DEFAULT_RANDOMIZER } from './problems';

const row = (m: Float64Array, r: number) => [m[r * 4], m[r * 4 + 1], m[r * 4 + 2], m[r * 4 + 3]];
const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

describe('lab problems', () => {
  it('OneDifferentLength changes only axis 0, within the range or its inverse', () => {
    const rng = createRng(42);
    for (let k = 0; k < 50; k++) {
      const p = randomProblem('OneDifferentLength', rng);
      const l = p.length[0];
      const [a, b] = DEFAULT_RANDOMIZER.lengthRange;
      expect((l >= a && l <= b) || (l >= 1 / b && l <= 1 / a)).toBe(true);
      expect(p.length.slice(1)).toEqual([1, 1, 1]);
      expect(isRotation(p.initRotation)).toBe(true);
      expect([...p.indices].sort()).toEqual([0, 1, 2, 3]);
      expect(correctAnswer(p)).toBe(1 << p.indices[0]);
    }
  });

  it('NonOrthogonalAxis: axis 0 is unit and makes angles < maxAngle with each other axis', () => {
    const rng = createRng(57);
    const h = Math.cos((75 * Math.PI) / 180);
    for (let k = 0; k < 30; k++) {
      const p = randomProblem('NonOrthogonalAxis', rng);
      const v = row(p.matrix, 0);
      expect(Math.hypot(...v)).toBeCloseTo(1, 6);
      for (let i = 1; i < 4; i++) expect(Math.abs(dot(v, row(p.matrix, i)))).toBeGreaterThan(h);
    }
  });

  it('OrthogonalPair: axes 0 and 1 are the only orthogonal pair', () => {
    const rng = createRng(91);
    for (let k = 0; k < 20; k++) {
      const p = randomProblem('OrthogonalPair', rng);
      const rows = [0, 1, 2, 3].map((r) => row(p.matrix, r));
      expect(dot(rows[0], rows[1])).toBeCloseTo(0, 9);
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
        if (i === 0 && j === 1) continue;
        expect(Math.abs(dot(rows[i], rows[j]))).toBeGreaterThan(0.05);
      }
      expect(correctAnswer(p)).toBe((1 << p.indices[0]) | (1 << p.indices[1]));
    }
  });

  it('is reproducible for a seed', () => {
    const a = randomProblem('NonOrthogonalAxis', createRng(42));
    const b = randomProblem('NonOrthogonalAxis', createRng(42));
    expect(serializeProblem(a)).toBe(serializeProblem(b));
  });

  it('parses the original problems-test.csv and round-trips', () => {
    const text = readFileSync(resolve(__dirname, '../../public/data/problems-test.csv'), 'utf8');
    const list = parseProblemList(text);
    expect(list.length).toBe(2);
    expect(list[0].method).toBe('NonOrthogonalAxis');
    expect(list[0].projectionType).toBe(4);
    expect(list[0].indices).toEqual([3, 2, 0, 1]);
    expect(row(list[0].matrix, 0)[0]).toBeCloseTo(-0.472672, 6);
    expect(isRotation(list[0].initRotation, 1e-4)).toBe(true);
    expect(correctAnswer(list[0])).toBe(8); // W in the original's trailing column
    const again = parseProblemList(list.map(serializeProblem).join('\n'));
    expect(serializeProblem(again[1])).toBe(serializeProblem(list[1]));
  });

  it('builds an axes cloud whose radius ignores the length change', () => {
    const p = randomProblem('OneDifferentLength', createRng(1));
    const c = problemCloud(p);
    expect(c.radius).toBe(1.25);
    expect(c.count).toBeGreaterThan(400);
  });
});
