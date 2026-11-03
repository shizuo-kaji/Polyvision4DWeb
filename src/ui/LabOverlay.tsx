import { useEffect, useState } from 'react';
import { useLab } from '../lab/session';
import { useT } from '../i18n';
import { Icon } from './icons';

/** Compact status pill over the viewport during a lab session (the original "answer board"). */
export function LabOverlay() {
  const t = useT();
  const phase = useLab((s) => s.phase);
  const startedAt = useLab((s) => s.startedAt);
  const duration = useLab((s) => s.config.duration);
  const task = useLab((s) => s.config.task);
  const [left, setLeft] = useState(duration);

  useEffect(() => {
    if (phase !== 'solving') return;
    const id = setInterval(() => setLeft(Math.max(0, duration - (performance.now() / 1000 - startedAt))), 250);
    return () => clearInterval(id);
  }, [phase, startedAt, duration]);

  if (phase === 'setup') {
    return (
      <div className="lab-overlay idle">
        <Icon name="flask" size={16} />
        {t('Configure a session in the panel and press Start.', '右のパネルでセッションを設定し、開始を押してください。')}
      </div>
    );
  }
  if (phase === 'finished') return null;
  const text =
    phase === 'solving'
      ? task === 'alignment'
        ? t('Align the object with the target', 'ターゲットと同じ向きに合わせる')
        : t('Find the axis — then answer in the panel', '軸を見つけてパネルで回答')
      : phase === 'answer'
        ? t('Choose your answer', '回答を選んでください')
        : t('Rate the trial', '試行を評価してください');
  return (
    <div className={`lab-overlay ${phase === 'solving' && left < 10 ? 'urgent' : ''}`}>
      {phase === 'solving' && <span className="mono big">{Math.ceil(left)}</span>}
      <span>{text}</span>
    </div>
  );
}
