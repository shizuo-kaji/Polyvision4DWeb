const cache = new Map<string, HTMLAudioElement>();
let muted = false;

export function setMuted(m: boolean) {
  muted = m;
}

/** Feedback sounds (bundled in `public/audio`). */
export function playSound(name: 'start' | 'tap') {
  if (muted || typeof Audio === 'undefined') return;
  try {
    let a = cache.get(name);
    if (!a) {
      a = new Audio(new URL(`audio/${name}.mp3`, document.baseURI).href);
      a.volume = 0.45;
      cache.set(name, a);
    }
    a.currentTime = 0;
    void a.play().catch(() => undefined);
  } catch {
    /* ignore */
  }
}
