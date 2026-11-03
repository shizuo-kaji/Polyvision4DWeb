import { create } from 'zustand';
import { identity, type Mat4 } from '../math/mat4';
import { alignmentDistance } from '../math/rotation4d';
import { createRng, randomSeed, type Rng } from '../math/random';
import { scene } from '../state/scene';
import { useStore, type Visibility } from '../state/store';
import { CATALOG } from '../geometry/catalog';
import { correctAnswer, problemCloud, randomProblem, TASK_METHOD, type Problem, type TaskKind, DEFAULT_RANDOMIZER, type RandomizerOptions, alignmentTarget } from './problems';
import { playSound } from './sound';
import { engineRef } from '../render/engineRef';

/** Mirrors `ExperimentTimekeeper.Status`. */
export type Phase = 'setup' | 'solving' | 'answer' | 'confidence' | 'difficulty' | 'finished';

export interface TrialRecord {
  time: number;
  seed: number;
  seqNum: number;
  number: number;
  problem: Problem;
  projectionType: number;
  manipulationType: string;
  answer: number;
  correct: boolean;
  endTime: number;
  confidence: number;
  difficulty: number;
  fixedRotation: Mat4 | null;
  sqrDist: number;
  zoom: number;
  orbit: [number, number];
}

export interface LabConfig {
  task: TaskKind;
  /** Seed for the problem generator; one of the original {42, 57, 91} or any value. */
  seed: number;
  trials: number;
  duration: number;
  answerLater: boolean;
  skipRatings: boolean;
  randomizeProjectionType: boolean;
  projectionType: number;
  showFeedback: boolean;
  /** Object used for the alignment task. */
  alignmentObject: string;
  randomizer: RandomizerOptions;
  /** Imported problem list (overrides random generation). */
  problemList: Problem[] | null;
  problemListName: string | null;
}

interface LabState {
  config: LabConfig;
  phase: Phase;
  trial: number;
  problem: Problem | null;
  order: number[];
  choice: number;
  confidence: number;
  startedAt: number;
  endTime: number;
  sqrDist: number;
  alignmentSolved: boolean;
  records: TrialRecord[];
  sessionStart: number;
  message: string | null;
}

export const ORIGINAL_SEEDS = [42, 57, 91];
export const ALIGNMENT_THRESHOLD = 0.1;

export const useLab = create<LabState>(() => ({
  config: {
    task: 'length',
    seed: 42,
    trials: 10,
    duration: 120,
    answerLater: false,
    skipRatings: false,
    randomizeProjectionType: false,
    projectionType: 4,
    showFeedback: true,
    alignmentObject: 'tesseract',
    randomizer: { ...DEFAULT_RANDOMIZER },
    problemList: null,
    problemListName: null,
  },
  phase: 'setup',
  trial: 0,
  problem: null,
  order: [],
  choice: 0,
  confidence: 0,
  startedAt: 0,
  endTime: 0,
  sqrDist: 0,
  alignmentSolved: false,
  records: [],
  sessionStart: 0,
  message: null,
}));

let rng: Rng = createRng(42);
let alignTimer = 0;
let lastCheck = 0;
let matchedOnce = false;

const now = () => performance.now() / 1000;
const isAlignment = () => useLab.getState().config.task === 'alignment';

function visibilityFor(projectionType: number): Visibility {
  return projectionType === 1 ? 'selected' : projectionType === 3 ? 'others' : 'all';
}

export function setConfig(patch: Partial<LabConfig>) {
  useLab.setState((s) => ({ config: { ...s.config, ...patch } }));
}

function totalTrials(): number {
  const { config } = useLab.getState();
  return config.problemList ? config.problemList.length : config.trials;
}

async function prepareAlignmentObject() {
  const { config } = useLab.getState();
  const def = CATALOG.find((o) => o.id === config.alignmentObject) ?? CATALOG[0];
  const params: Record<string, number | boolean | string | number[]> = {};
  for (const p of def.params) params[p.key] = Array.isArray(p.default) ? p.default.slice() : p.default;
  const cloud = await def.generate(params, { baseUrl: document.baseURI, seed: 42 });
  scene.setCloud(cloud);
  useStore.getState().set({ customName: null, objectId: def.id, params, load: { status: 'ready', count: cloud.count } });
}

/** Start a session (`StartExperiment` / `StartExperimentWithProblemList`). */
export async function startSession() {
  const { config } = useLab.getState();
  rng = createRng(config.seed);
  const n = config.problemList ? config.problemList.length : config.trials;
  const order = Array.from({ length: n }, (_, i) => i);
  if (config.problemList) {
    const shuffle = createRng(randomSeed());
    for (let i = n - 1; i > 0; i--) {
      const j = shuffle.int(0, i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  useLab.setState({ trial: 0, order, records: [], sessionStart: now(), message: null });
  useStore.getState().set({ spinning: false, mirror: false, selected: 0 });
  if (config.task === 'alignment') await prepareAlignmentObject();
  playSound('start');
  beginTrial();
}

function beginTrial() {
  const s = useLab.getState();
  const { config } = s;
  let problem: Problem;
  if (config.problemList) problem = config.problemList[s.order[s.trial]];
  else problem = randomProblem(TASK_METHOD[config.task], rng, config.randomizer, config.projectionType);
  let projectionType = config.problemList ? problem.projectionType : config.projectionType;
  if (config.randomizeProjectionType) projectionType = [1, 3, 4][rng.int(0, 3)];
  problem = { ...problem, projectionType };

  if (config.task === 'alignment') {
    scene.target = alignmentTarget(rng);
  } else {
    scene.target = null;
    scene.setCloud(problemCloud(problem));
    useStore.getState().set({ customName: 'lab-axes', load: { status: 'ready', count: scene.cloud?.count ?? 0 } });
  }
  scene.manipulatable = true;
  scene.setRotation(problem.initRotation);
  useStore.getState().set({ visibility: visibilityFor(projectionType), selected: 0 });
  matchedOnce = false;
  lastCheck = 0;
  useLab.setState({ phase: 'solving', problem, choice: 0, confidence: 0, startedAt: now(), endTime: 0, sqrDist: alignmentDistance(scene.target ?? identity(), scene.rotation), alignmentSolved: false });
  startTicker();
}

function startTicker() {
  cancelAnimationFrame(alignTimer);
  const loop = () => {
    const s = useLab.getState();
    if (s.phase !== 'solving') return;
    const t = now() - s.startedAt;
    if (isAlignment() && scene.target && t - lastCheck > 0.5) {
      lastCheck = t;
      const d = alignmentDistance(scene.target, scene.rotation);
      const ok = d < ALIGNMENT_THRESHOLD;
      useLab.setState({ sqrDist: d });
      if (ok && matchedOnce) {
        useLab.setState({ alignmentSolved: true });
        playSound('tap');
        toRatings();
        return;
      }
      matchedOnce = ok;
    }
    if (t > s.config.duration) {
      toRatings();
      return;
    }
    alignTimer = requestAnimationFrame(loop);
  };
  alignTimer = requestAnimationFrame(loop);
}

/** Participant picked an axis (or a pair) by colour index bitmask. */
export function choose(mask: number) {
  const s = useLab.getState();
  if (s.phase !== 'solving' && s.phase !== 'answer') return;
  useLab.setState({ choice: mask });
  playSound('tap');
  if (!s.config.answerLater) toRatings();
}

/** "Decide" — stop the clock and pick the answer afterwards (`answerLater`). */
export function decide() {
  const s = useLab.getState();
  if (s.phase !== 'solving') return;
  scene.manipulatable = false;
  useLab.setState({ phase: 'answer', endTime: now() - s.startedAt });
}

function toRatings() {
  const s = useLab.getState();
  scene.manipulatable = false;
  scene.stopInertia();
  cancelAnimationFrame(alignTimer);
  const endTime = s.phase === 'answer' ? s.endTime : now() - s.startedAt;
  useLab.setState({ phase: 'confidence', endTime, confidence: 0 });
  if (s.config.skipRatings || s.config.task === 'alignment') rate(0);
}

/** Confidence / difficulty rating 1–3 (0 = skipped). */
export function rate(value: number) {
  const s = useLab.getState();
  if (s.phase === 'confidence') {
    useLab.setState({ phase: 'difficulty', confidence: value });
    if (s.config.skipRatings) rate(0);
    return;
  }
  if (s.phase !== 'difficulty') return;
  logTrial(value);
  const next = s.trial + 1;
  if (next >= totalTrials()) {
    finish();
    return;
  }
  useLab.setState({ trial: next });
  beginTrial();
}

export function isCorrect(): boolean {
  const s = useLab.getState();
  if (!s.problem) return false;
  if (s.config.task === 'alignment') return s.alignmentSolved;
  return s.choice !== 0 && s.choice === correctAnswer(s.problem);
}

function logTrial(difficulty: number) {
  const s = useLab.getState();
  if (!s.problem) return;
  const st = useStore.getState();
  const record: TrialRecord = {
    time: now() - s.sessionStart,
    seed: s.config.seed,
    seqNum: s.config.problemList ? 0 : -1,
    number: s.config.problemList ? s.order[s.trial] : -1,
    problem: s.problem,
    projectionType: s.problem.projectionType,
    manipulationType: st.manip,
    answer: s.choice,
    correct: isCorrect(),
    endTime: s.endTime,
    confidence: s.confidence,
    difficulty,
    fixedRotation: scene.target,
    sqrDist: s.config.task === 'alignment' ? alignmentDistance(scene.target ?? identity(), scene.rotation) : 0,
    zoom: st.zoom,
    orbit: engineRef.current ? [engineRef.current.renderer.orbit.yaw, engineRef.current.renderer.orbit.pitch] : [0, 0],
  };
  useLab.setState({ records: [...s.records, record] });
}

function finish() {
  cancelAnimationFrame(alignTimer);
  scene.target = null;
  scene.manipulatable = true;
  useStore.getState().set({ visibility: 'all' });
  useLab.setState({ phase: 'finished' });
  playSound('start');
}

/** Abort (`GetQuitButton`). Records collected so far are kept. */
export function abortSession() {
  cancelAnimationFrame(alignTimer);
  scene.target = null;
  scene.manipulatable = true;
  useStore.getState().set({ visibility: 'all' });
  useLab.setState({ phase: useLab.getState().records.length ? 'finished' : 'setup', message: 'aborted' });
}

export function backToSetup() {
  cancelAnimationFrame(alignTimer);
  scene.target = null;
  scene.manipulatable = true;
  useLab.setState({ phase: 'setup', problem: null, message: null });
}


export function pickRandomSeed() {
  setConfig({ seed: randomSeed() >>> 1 });
}
