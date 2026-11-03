import type { Engine } from './engine';

/** The single live engine (set by the viewport), for imperative actions from the UI. */
export const engineRef: { current: Engine | null } = { current: null };
