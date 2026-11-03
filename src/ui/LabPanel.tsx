import { useEffect, useRef, useState } from 'react';
import { useLab, setConfig, startSession, choose, decide, rate, abortSession, backToSetup, isCorrect, pickRandomSeed, ORIGINAL_SEEDS, ALIGNMENT_THRESHOLD } from '../lab/session';
import { LAB_COLOR_CSS, LAB_COLOR_NAMES, correctAnswer, parseProblemList, type TaskKind } from '../lab/problems';
import { recordsToCsv, downloadText, timestamp, choiceName } from '../lab/csv';
import { CATALOG } from '../geometry/catalog';
import { useStore } from '../state/store';
import { useT, useTr } from '../i18n';
import { Section, Segmented, Slider, Toggle } from './controls';
import { Icon } from './icons';

const TASKS: { value: TaskKind; en: string; ja: string; descEn: string; descJa: string }[] = [
  { value: 'length', en: 'Length', ja: '長さ', descEn: 'One of the four axes has a different length. Which one?', descJa: '4本の軸のうち1本だけ長さが違う。どれか？' },
  { value: 'angle', en: 'Angle', ja: '角度', descEn: 'One axis is not orthogonal to the other three. Which one?', descJa: '1本の軸だけが他の3本と直交していない。どれか？' },
  { value: 'pair', en: 'Pair', ja: 'ペア', descEn: 'Exactly one pair of axes is orthogonal. Which pair?', descJa: 'ちょうど1組の軸のペアだけが直交している。どのペアか？' },
  { value: 'alignment', en: 'Align', ja: '位置合わせ', descEn: 'Rotate the object until it matches the target orientation.', descJa: 'オブジェクトを回転してターゲットと同じ向きに合わせる。' },
];

export function LabPanel() {
  const phase = useLab((s) => s.phase);
  return (
    <aside className="panel inspector lab-panel">
      <div className="panel-scroll">{phase === 'setup' ? <Setup /> : phase === 'finished' ? <Results /> : <Running />}</div>
    </aside>
  );
}

function Setup() {
  const t = useT();
  const tr = useTr();
  const config = useLab((s) => s.config);
  const message = useLab((s) => s.message);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const task = TASKS.find((x) => x.value === config.task)!;

  return (
    <>
      <div className="lab-hero">
        <Icon name="flask" size={22} />
        <div>
          <h2>{t('Perception Lab', '知覚ラボ')}</h2>
          <p className="muted small">{t('Timed tasks from the original Polyvision VR experiments. Results export as CSV in the original log format.', 'オリジナル版 Polyvision の VR 実験を再現した課題。結果は元のログ形式の CSV で保存できる。')}</p>
        </div>
      </div>
      {message === 'aborted' && <p className="note">{t('The session was aborted.', 'セッションを中断しました。')}</p>}
      <Section title={t('Task', '課題')}>
        <div className="task-grid">
          {TASKS.map((x) => (
            <button key={x.value} className={`task ${config.task === x.value ? 'active' : ''}`} onClick={() => setConfig({ task: x.value })} disabled={!!config.problemList && x.value !== config.task}>
              <strong>{t(x.en, x.ja)}</strong>
            </button>
          ))}
        </div>
        <p className="muted small">{t(task.descEn, task.descJa)}</p>
        {config.task === 'alignment' && (
          <div className="field">
            <label>{t('Object', 'オブジェクト')}</label>
            <select value={config.alignmentObject} onChange={(e) => setConfig({ alignmentObject: e.target.value })}>
              {CATALOG.filter((o) => !o.download && o.category !== 'data').map((o) => (
                <option key={o.id} value={o.id}>{tr(o.name)}</option>
              ))}
            </select>
          </div>
        )}
      </Section>
      <Section title={t('Protocol', 'プロトコル')}>
        <div className="field">
          <label>{t('Random seed', '乱数シード')}</label>
          <div className="seed-row">
            <Segmented size="sm" value={ORIGINAL_SEEDS.includes(config.seed) ? config.seed : -1} onChange={(v) => (v === -1 ? pickRandomSeed() : setConfig({ seed: v }))} options={[...ORIGINAL_SEEDS.map((s, i) => ({ value: s, label: `#${i} · ${s}` })), { value: -1, label: <Icon name="dice" size={14} />, title: t('Random seed', 'ランダムなシード') }]} />
            <input className="seed-input mono" type="number" value={config.seed} onChange={(e) => setConfig({ seed: Number(e.target.value) | 0 })} aria-label="seed" />
          </div>
        </div>
        {!config.problemList && <Slider label={t('Trials', '試行数')} min={1} max={30} step={1} value={config.trials} onChange={(v) => setConfig({ trials: v })} />}
        <Slider label={t('Time limit', '制限時間')} min={10} max={300} step={5} value={config.duration} onChange={(v) => setConfig({ duration: v })} format={(v) => `${v} s`} />
        {!config.problemList && (
          <div className="field">
            <label>{t('Projections shown', '表示する投影')}</label>
            <Segmented size="sm" value={config.projectionType} onChange={(v) => setConfig({ projectionType: v })} options={[
              { value: 4, label: t('All 4', '4つ全部') },
              { value: 3, label: t('3 (not active)', '3つ（選択以外）') },
              { value: 1, label: t('1 (active)', '1つ（選択中）') },
            ]} />
          </div>
        )}
        <Toggle label={t('Randomize projection count', '投影数をランダム化')} checked={config.randomizeProjectionType} onChange={(v) => setConfig({ randomizeProjectionType: v })} />
        {config.task !== 'alignment' && <Toggle label={t('Answer after stopping the clock', '時計を止めてから回答')} checked={config.answerLater} onChange={(v) => setConfig({ answerLater: v })} />}
        {config.task !== 'alignment' && <Toggle label={t('Skip confidence / difficulty', '確信度・難易度の質問を省略')} checked={config.skipRatings} onChange={(v) => setConfig({ skipRatings: v })} />}
        <Toggle label={t('Show correct / wrong', '正誤を表示')} checked={config.showFeedback} onChange={(v) => setConfig({ showFeedback: v })} />
      </Section>
      {config.task === 'length' && (
        <Section title={t('Generator', '生成パラメータ')} defaultOpen={false}>
          <Slider label={t('Min ratio', '最小の比')} min={1.05} max={2} step={0.05} value={config.randomizer.lengthRange[0]} onChange={(v) => setConfig({ randomizer: { ...config.randomizer, lengthRange: [v, Math.max(v, config.randomizer.lengthRange[1])] } })} format={(v) => v.toFixed(2)} />
          <Slider label={t('Max ratio', '最大の比')} min={1.05} max={2} step={0.05} value={config.randomizer.lengthRange[1]} onChange={(v) => setConfig({ randomizer: { ...config.randomizer, lengthRange: [Math.min(v, config.randomizer.lengthRange[0]), v] } })} format={(v) => v.toFixed(2)} />
          <Toggle label={t('Allow shorter axis', '短い軸も許可')} checked={config.randomizer.allowShorter} onChange={(v) => setConfig({ randomizer: { ...config.randomizer, allowShorter: v } })} />
        </Section>
      )}
      {(config.task === 'angle' || config.task === 'pair') && (
        <Section title={t('Generator', '生成パラメータ')} defaultOpen={false}>
          <Slider label={t('Max angle', '最大角')} min={50} max={89} step={1} value={config.randomizer.maxAngle} onChange={(v) => setConfig({ randomizer: { ...config.randomizer, maxAngle: v } })} format={(v) => `${v}°`} />
          <Slider label={t('Max angle with subspace', '部分空間との最大角')} min={50} max={89} step={1} value={config.randomizer.maxAngleWithSubspace} onChange={(v) => setConfig({ randomizer: { ...config.randomizer, maxAngleWithSubspace: v } })} format={(v) => `${v}°`} />
        </Section>
      )}
      <Section title={t('Problem list', '問題リスト')} defaultOpen={!!config.problemList}>
        <p className="muted small">{t('Load a problem list CSV in the original Polyvision format to present fixed problems in random order.', 'オリジナル版 Polyvision 形式の問題リスト CSV を読み込むと、決まった問題をランダムな順で出題する。')}</p>
        {config.problemList ? (
          <div className="file-chip">
            <Icon name="file" size={16} />
            <span>{config.problemListName} · {config.problemList.length} {t('problems', '問')}</span>
            <button className="icon-only" onClick={() => setConfig({ problemList: null, problemListName: null })} aria-label={t('Remove', '削除')}><Icon name="x" size={14} /></button>
          </div>
        ) : (
          <div className="row-buttons">
            <button className="btn ghost" onClick={() => file.current?.click()}><Icon name="upload" /> {t('Load CSV', 'CSV を読む')}</button>
            <button className="btn ghost" onClick={async () => {
              const res = await fetch(new URL('data/problems-test.csv', document.baseURI));
              const list = parseProblemList(await res.text());
              setConfig({ problemList: list, problemListName: 'problems-test.csv', task: methodTask(list[0]?.method) });
            }}>{t('Sample', 'サンプル')}</button>
          </div>
        )}
        <input ref={file} type="file" accept=".csv,.txt" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const list = parseProblemList(await f.text());
          if (list.length) setConfig({ problemList: list, problemListName: f.name, task: methodTask(list[0].method) });
        }} />
      </Section>
      <button className="btn primary big" disabled={busy} onClick={async () => {
        setBusy(true);
        try {
          await startSession();
        } finally {
          setBusy(false);
        }
      }}>
        <Icon name="play" /> {t('Start session', 'セッション開始')}
      </button>
    </>
  );
}

function methodTask(m?: string): TaskKind {
  if (m === 'NonOrthogonalAxis') return 'angle';
  if (m === 'OrthogonalPair') return 'pair';
  if (m === 'None') return 'alignment';
  return 'length';
}

function useCountdown(): number {
  const startedAt = useLab((s) => s.startedAt);
  const duration = useLab((s) => s.config.duration);
  const phase = useLab((s) => s.phase);
  const [left, setLeft] = useState(duration);
  useEffect(() => {
    if (phase !== 'solving') return;
    const id = setInterval(() => setLeft(Math.max(0, duration - (performance.now() / 1000 - startedAt))), 200);
    return () => clearInterval(id);
  }, [phase, startedAt, duration]);
  return phase === 'solving' ? left : 0;
}

function Running() {
  const t = useT();
  const s = useLab();
  const left = useCountdown();
  const total = s.config.problemList ? s.config.problemList.length : s.config.trials;
  const task = TASKS.find((x) => x.value === s.config.task)!;
  const pct = Math.max(0, Math.min(100, (left / s.config.duration) * 100));
  return (
    <div className="lab-run">
      <div className="lab-progress">
        <span className="mono">{t('Trial', '試行')} {s.trial + 1} / {total}</span>
        <button className="btn ghost sm" onClick={abortSession}><Icon name="x" size={14} /> {t('Quit', '中断')}</button>
      </div>
      <div className="dots">
        {Array.from({ length: total }, (_, i) => {
          const r = s.records[i];
          return <span key={i} className={`dot ${i === s.trial ? 'cur' : ''} ${r ? (s.config.showFeedback ? (r.correct ? 'ok' : 'ng') : 'done') : ''}`} />;
        })}
      </div>
      <h2 className="lab-question">{t(task.descEn, task.descJa)}</h2>
      {(s.phase === 'solving' || s.phase === 'answer') && (
        <div className="timer">
          <Icon name="timer" size={16} />
          <div className="bar"><div style={{ width: `${pct}%` }} /></div>
          <span className="mono">{s.phase === 'solving' ? `${Math.ceil(left)} s` : t('stopped', '停止')}</span>
        </div>
      )}
      {s.config.task === 'alignment' && s.phase === 'solving' && (
        <div className="align-meter">
          <div className="field-row">
            <span className="muted small">‖Bᵀ A − I‖²</span>
            <span className={`mono ${s.sqrDist < ALIGNMENT_THRESHOLD ? 'good' : ''}`}>{s.sqrDist.toFixed(3)}</span>
          </div>
          <div className="bar"><div style={{ width: `${Math.max(2, 100 - Math.min(100, (Math.sqrt(s.sqrDist) / Math.sqrt(8)) * 100))}%` }} /></div>
          <p className="muted small">{t(`Hold within ${ALIGNMENT_THRESHOLD} for a moment to finish.`, `${ALIGNMENT_THRESHOLD} 未満を少し保つと完了。`)}</p>
        </div>
      )}
      {s.config.task !== 'alignment' && <AnswerButtons />}
      {s.phase === 'solving' && s.config.answerLater && s.config.task !== 'alignment' && (
        <button className="btn primary" onClick={decide}><Icon name="check" /> {t('I know — stop the clock', 'わかった — 時計を止める')}</button>
      )}
      {(s.phase === 'confidence' || s.phase === 'difficulty') && <Ratings />}
    </div>
  );
}

function AnswerButtons() {
  const t = useT();
  const tr = useTr();
  const s = useLab();
  const active = (s.phase === 'solving' && !s.config.answerLater) || s.phase === 'answer';
  const show = s.phase === 'solving' || s.phase === 'answer';
  if (!show) return null;
  if (s.config.task === 'pair') {
    const pairs: [number, number][] = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
    return (
      <div className="answers pairs">
        <p className="muted small">{t('Choose the orthogonal pair (keys 1–6)', '直交するペアを選ぶ（キー 1–6）')}</p>
        {pairs.map(([a, b], i) => (
          <button key={i} className="answer" disabled={!active} onClick={() => choose((1 << a) | (1 << b))}>
            <span className="swatch" style={{ background: LAB_COLOR_CSS[a] }} />
            <span className="swatch" style={{ background: LAB_COLOR_CSS[b] }} />
            <kbd className="kbd">{i + 1}</kbd>
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="answers">
      <p className="muted small">{t('Choose by colour (keys 1–4)', '色で選ぶ（キー 1–4）')}</p>
      {[0, 1, 2, 3].map((i) => (
        <button key={i} className="answer" disabled={!active} onClick={() => choose(1 << i)}>
          <span className="swatch" style={{ background: LAB_COLOR_CSS[i] }} />
          <span>{tr(LAB_COLOR_NAMES[i])}</span>
          <kbd className="kbd">{i + 1}</kbd>
        </button>
      ))}
    </div>
  );
}

function Ratings() {
  const t = useT();
  const tr = useTr();
  const s = useLab();
  const conf = s.phase === 'confidence';
  const correct = isCorrect();
  const showResult = s.phase === 'difficulty' && s.config.showFeedback;
  const answer = s.problem ? correctAnswer(s.problem) : 0;
  return (
    <div className="ratings">
      {showResult && (
        <div className={`result ${correct ? 'ok' : 'ng'}`}>
          {s.config.task === 'alignment'
            ? correct ? t('Aligned!', '一致しました！') : t('Time is up', '時間切れ')
            : s.choice === 0 ? t('No answer', '無回答') : correct ? t('Correct', '正解') : t('Wrong', '不正解')}
          {s.config.task !== 'alignment' && !correct && answer !== 0 && (
            <span className="answer-was">
              {t('Answer', '正解')}:
              {[0, 1, 2, 3].filter((i) => answer & (1 << i)).map((i) => <span key={i} className="swatch" style={{ background: LAB_COLOR_CSS[i] }} title={tr(LAB_COLOR_NAMES[i])} />)}
            </span>
          )}
        </div>
      )}
      <p>{conf ? t('How confident are you in your answer?', '回答にどのくらい自信がありますか？') : t('How difficult was this task?', 'この課題はどのくらい難しかったですか？')}</p>
      <div className="rate-row">
        {[1, 2, 3].map((v) => (
          <button key={v} className="rate" onClick={() => rate(v)}>
            <strong>{v}</strong>
            <small>{v === 1 ? (conf ? t('not confident', '自信なし') : t('easy', '易しい')) : v === 3 ? (conf ? t('confident', '自信あり') : t('difficult', '難しい')) : ''}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

function Results() {
  const t = useT();
  const s = useLab();
  const n = s.records.length;
  const correct = s.records.filter((r) => r.correct).length;
  const meanTime = n ? s.records.reduce((a, r) => a + r.endTime, 0) / n : 0;
  const csv = () => recordsToCsv(s.records, s.config.randomizer, false);
  return (
    <div className="lab-results">
      <h2>{t('Session complete', 'セッション終了')}</h2>
      <div className="stats">
        <div><strong>{n ? Math.round((correct / n) * 100) : 0}%</strong><span>{t('accuracy', '正答率')}</span></div>
        <div><strong>{correct}/{n}</strong><span>{t('correct', '正解')}</span></div>
        <div><strong>{meanTime.toFixed(1)} s</strong><span>{t('mean time', '平均時間')}</span></div>
      </div>
      <table className="results-table">
        <thead>
          <tr><th>#</th><th>{t('answer', '回答')}</th><th>{t('result', '結果')}</th><th>{t('time', '時間')}</th><th>C</th><th>D</th></tr>
        </thead>
        <tbody>
          {s.records.map((r, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td className="mono">{s.config.task === 'alignment' ? r.sqrDist.toFixed(3) : choiceName(r.answer)}</td>
              <td className={r.correct ? 'good' : 'bad'}>{r.correct ? '✓' : '✗'}</td>
              <td className="mono">{r.endTime.toFixed(1)}</td>
              <td>{r.confidence || '–'}</td>
              <td>{r.difficulty || '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row-buttons">
        <button className="btn primary" disabled={!n} onClick={() => downloadText(`polyvision_${s.config.task}_${timestamp()}.csv`, csv())}><Icon name="download" /> {t('Download CSV', 'CSV を保存')}</button>
        <button className="btn ghost" onClick={backToSetup}><Icon name="reset" /> {t('New session', '新しいセッション')}</button>
      </div>
      <p className="muted small">{t('Columns follow the original ExperimentResultLogger header.', '列はオリジナルの ExperimentResultLogger と同じ。')}</p>
    </div>
  );
}

/** Keyboard answers in lab mode: 1–4 colours (or 1–6 pairs), 1–3 ratings, Enter to stop the clock. */
export function useLabKeys() {
  const mode = useStore((s) => s.mode);
  useEffect(() => {
    if (mode !== 'lab') return;
    const onKey = (e: KeyboardEvent) => {
      const s = useLab.getState();
      const n = Number(e.key);
      if (s.phase === 'confidence' || s.phase === 'difficulty') {
        if (n >= 1 && n <= 3) {
          e.stopImmediatePropagation();
          rate(n);
        }
        return;
      }
      const canAnswer = (s.phase === 'solving' && !s.config.answerLater) || s.phase === 'answer';
      if (s.phase === 'solving' && s.config.answerLater && e.key === 'Enter') decide();
      if (!canAnswer || !n) return;
      if (s.config.task === 'pair' && n >= 1 && n <= 6) {
        const pairs: [number, number][] = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
        e.stopImmediatePropagation();
        choose((1 << pairs[n - 1][0]) | (1 << pairs[n - 1][1]));
      } else if (s.config.task !== 'alignment' && s.config.task !== 'pair' && n >= 1 && n <= 4) {
        e.stopImmediatePropagation();
        choose(1 << (n - 1));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [mode]);
}
