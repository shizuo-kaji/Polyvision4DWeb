import { useState } from 'react';
import { DEMO_SCENES, applyDemo, launchBifurcationMri, toggleUnknotStep, triggerChiralityFlip } from '../demos/demos';
import { useStore } from '../state/store';
import { useT, useTr } from '../i18n';
import { Icon } from './icons';

export function DemoBar() {
  const t = useT();
  const tr = useTr();
  const mode = useStore((s) => s.mode);
  const demoOpen = useStore((s) => s.demoOpen);
  const demoCollapsed = useStore((s) => s.demoCollapsed);
  const demoIndex = useStore((s) => s.demoIndex);
  const sliceMode = useStore((s) => s.sliceMode);
  const sliceFrame = useStore((s) => s.sliceFrame);
  const objectId = useStore((s) => s.objectId);
  const unknotVal = Number(useStore((s) => s.params.unknot ?? 0));
  const set = useStore((s) => s.set);
  const [revealed, setRevealed] = useState<number | null>(null);

  if (mode !== 'explore' || !demoOpen) return null;
  const demo = DEMO_SCENES[demoIndex] ?? DEMO_SCENES[0];
  const offTopic = objectId !== demo.objectId && !(demo.id === 'mandelbrot-c2' && objectId === 'bifmeasure');

  if (demoCollapsed) {
    return (
      <button className="demo-pill" onClick={() => set({ demoCollapsed: false })} aria-label={t('Expand demo card', 'デモカードを開く')}>
        <Icon name="sparkle" size={13} />
        <span className="mono">{demoIndex + 1}/{DEMO_SCENES.length}</span>
        <span>{tr(demo.title)}</span>
        <span className="demo-pill-chev">▾</span>
      </button>
    );
  }

  return (
    <section className="demo-bar" aria-label={t('Guided 4D Demos', '4次元ガイドデモ')}>
      <div className="demo-head">
        <span className="demo-tag">{tr(demo.tag)}</span>
        <span className="demo-counter mono">{demoIndex + 1} / {DEMO_SCENES.length}</span>
        <div className="demo-dots" role="tablist" aria-label={t('Demo scenes', 'デモ一覧')}>
          {DEMO_SCENES.map((d, i) => (
            <button
              key={d.id}
              role="tab"
              aria-selected={i === demoIndex}
              className={`demo-dot ${i === demoIndex ? 'active' : ''}`}
              title={`${i + 1}. ${tr(d.title)}`}
              onClick={() => { setRevealed(null); applyDemo(i); }}
            />
          ))}
        </div>
        <button className="demo-close" onClick={() => set({ demoCollapsed: true })} title={t('Collapse', '折りたたむ')} aria-label={t('Collapse demo card', 'デモカードを折りたたむ')}>
          —
        </button>
        <button className="demo-close" onClick={() => set({ demoOpen: false })} aria-label={t('Close demos', 'デモを閉じる')}>
          <Icon name="x" size={14} />
        </button>
      </div>
      <h3 className="demo-title">{tr(demo.title)}</h3>
      <p className="demo-story">{tr(demo.story)}</p>
      {demo.predict && (
        <div className="demo-predict">
          <span><strong>{t('Predict:', '予想してみよう：')}</strong> {tr(demo.predict.question)}</span>
          {revealed === demoIndex ? (
            <span className="demo-answer">→ {tr(demo.predict.answer)}</span>
          ) : (
            <button className="chip on" onClick={() => setRevealed(demoIndex)}>{t('Reveal', '答えを見る')}</button>
          )}
        </div>
      )}
      <div className="demo-foot">
        <span className="demo-try">
          <Icon name="sparkle" size={13} /> {tr(demo.tryIt)}
        </span>
        <div className="demo-actions">
          {offTopic && (
            <button className="btn sm" onClick={() => applyDemo(demoIndex)}>
              {t('Return to demo', 'デモに戻る')}
            </button>
          )}
          {demo.id === 'chirality-flip' && !offTopic && (
            <button className="btn sm" onClick={() => triggerChiralityFlip()}>
              {t('Flip 180° in XW', 'XW 180°反転')}
            </button>
          )}
          {demo.id === 'unknot-trefoil' && !offTopic && (
            <button className="btn sm" onClick={() => toggleUnknotStep()}>
              {unknotVal > 0.5 ? t('Re-knot', '結び直す') : t('Lift & Unknot', '持ち上げてほどく')}
            </button>
          )}
          {demo.sliceMode !== 'off' && !offTopic && (
            <>
              <button
                className="btn sm ghost"
                onClick={() => set({ sliceFrame: sliceFrame === 'shared' ? 'perView' : 'shared' })}
              >
                {sliceFrame === 'shared' ? t('Shared MRI', '共通MRI') : t('Per-view', '投影ごと')}
              </button>
              <button
                className="btn sm ghost"
                onClick={() => set({ sliceMode: sliceMode === 'section' ? 'ghost' : 'section' })}
              >
                {sliceMode === 'section' ? t('Ghost', 'ゴースト') : t('Section', '厳密断面')}
              </button>
            </>
          )}
          {demo.id === 'mandelbrot-c2' && objectId !== 'bifmeasure' && (
            <button className="btn sm" onClick={() => launchBifurcationMri()}>
              {t('524k Bifurcation + MRI', '52万点の分岐測度 + MRI')}
            </button>
          )}
          <button className="btn sm ghost" onClick={() => { setRevealed(null); applyDemo(demoIndex - 1); }} aria-label={t('Previous demo', '前のデモ')}>
            ← {t('Prev', '前へ')}
          </button>
          <button className="btn sm primary" onClick={() => { setRevealed(null); applyDemo(demoIndex + 1); }} aria-label={t('Next demo', '次のデモ')}>
            {t('Next', '次へ')} →
          </button>
        </div>
      </div>
    </section>
  );
}
