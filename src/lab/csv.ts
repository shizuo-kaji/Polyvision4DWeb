import type { Mat4 } from '../math/mat4';
import type { TrialRecord } from './session';
import type { RandomizerOptions } from './problems';

/** Same columns as `ExperimentResultLogger.OutputData.Header` (VR-only columns hold web equivalents). */
export const CSV_HEADER =
  'time, isVR, seed, seqNum, number, method, projectionType, manipulationType, length, matrix, indices, initialRotation, answer, result, endTime, confidence, difficulty, cameraPos, cameraRot, grabInteractablePos, ResizeBoxScaleX, LengthRange, MaxAngle, MaxAngleWithSubspace, FixedObjectRotation, SqrDist';

const f6 = (x: number) => x.toFixed(6);
const vec = (v: ArrayLike<number>) => `(${Array.from(v, f6).join(', ')})`;
const mat = (m: Mat4 | null) => {
  if (!m) return '"[]"';
  const rows = [0, 1, 2, 3].map((r) => vec([m[r * 4], m[r * 4 + 1], m[r * 4 + 2], m[r * 4 + 3]]));
  return `"[${rows.join(',')}]"`;
};

/** Answer bitmask → `ExperimentTimekeeper.Choice` name. */
export function choiceName(mask: number): string {
  if (!mask) return 'None';
  return ['X', 'Y', 'Z', 'W'].filter((_, i) => mask & (1 << i)).join('');
}

export function recordsToCsv(records: TrialRecord[], randomizer: RandomizerOptions, isVR: boolean): string {
  const lines = [CSV_HEADER];
  for (const r of records) {
    const p = r.problem;
    lines.push([
      r.time.toFixed(3),
      isVR ? 'True' : 'False',
      r.seed,
      r.seqNum,
      r.number,
      p.method,
      r.projectionType,
      r.manipulationType,
      `"${vec(p.length)}"`,
      mat(p.matrix),
      `"(${p.indices.join(',')})"`,
      mat(p.initRotation),
      choiceName(r.answer),
      r.correct ? 'True' : 'False',
      r.endTime.toFixed(3),
      r.confidence,
      r.difficulty,
      `"(${f6(r.orbit[0])}, ${f6(r.orbit[1])}, ${f6(r.zoom)})"`,
      '"(0.000000, 0.000000, 0.000000, 1.000000)"',
      '"(0.000000, 0.000000, 0.000000)"',
      r.zoom,
      `"(${randomizer.lengthRange.join(', ')})"`,
      randomizer.maxAngle,
      randomizer.maxAngleWithSubspace,
      mat(r.fixedRotation),
      r.sqrDist.toFixed(6),
    ].join(', '));
  }
  return lines.join('\n') + '\n';
}

export function downloadText(filename: string, text: string, type = 'text/csv') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function timestamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
