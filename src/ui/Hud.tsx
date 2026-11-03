import { useStore, type Layout, type ManipMode } from '../state/store';
import { scene } from '../state/scene';
import { useT } from '../i18n';
import { IconButton, Segmented } from './controls';
import { Icon } from './icons';

/** Floating dock at the bottom of the viewport with the most used view controls. */
export function Hud() {
  const t = useT();
  const set = useStore((s) => s.set);
  const layout = useStore((s) => s.layout);
  const manip = useStore((s) => s.manip);
  const spinning = useStore((s) => s.spinning);
  const perspective = useStore((s) => s.perspective);
  const mirror = useStore((s) => s.mirror);
  const lab = useStore((s) => s.mode === 'lab');

  return (
    <div className="hud" role="toolbar" aria-label={t('View controls', '表示の操作')}>
      <Segmented<Layout>
        size="sm"
        label="layout"
        value={layout}
        onChange={(v) => set({ layout: v })}
        options={[
          { value: 'grid', label: <Icon name="grid" size={16} />, title: t('Grid  (L)', 'グリッド (L)') },
          { value: 'focus', label: <Icon name="focus" size={16} />, title: t('Focus  (L)', 'フォーカス (L)') },
          { value: 'diamond', label: <Icon name="diamond" size={16} />, title: t('Stage — the original VR arrangement  (L)', 'ステージ — オリジナルの VR 配置 (L)') },
        ]}
      />
      <span className="sep" />
      <Segmented<ManipMode>
        size="sm"
        label="manipulation"
        value={manip}
        onChange={(v) => set({ manip: v })}
        options={[
          { value: 'rotate3d', label: '3D', title: t('3D rotation  (T)', '3D 回転 (T)') },
          { value: 'rotate4d', label: '4D', title: t('4D rotation toward the hidden axis  (T)', '隠れた軸への 4D 回転 (T)') },
          { value: 'isoLeft', label: 'qx', title: t('Left isoclinic  (T)', '左等傾回転 (T)') },
          { value: 'isoRight', label: 'xq̄', title: t('Right isoclinic  (T)', '右等傾回転 (T)') },
          ...(lab ? [] : [{ value: 'pvp' as ManipMode, label: <Icon name="hand" size={16} />, title: t('Drag the 4D axes  (T)', '4次元の軸をドラッグ (T)') }]),
        ]}
      />
      <span className="sep" />
      {!lab && <IconButton icon={spinning ? 'pause' : 'play'} label={spinning ? t('Pause rotation', '回転を止める') : t('Auto-rotate', '自動回転')} kbd="P" active={spinning} onClick={() => set({ spinning: !spinning })} />}
      <button className={`text-btn ${perspective ? 'active' : ''}`} onClick={() => set({ perspective: !perspective })} data-tip={t('4D perspective  V', '4次元透視  V')} aria-pressed={perspective}>
        {perspective ? t('Persp', '透視') : t('Ortho', '平行')}
      </button>
      {!lab && <IconButton icon="mirror" label={t('Mirror image', '鏡像')} kbd="M" active={mirror} onClick={() => set({ mirror: !mirror })} />}
      {!lab && <IconButton icon="dice" label={t('Random orientation', 'ランダムな向き')} kbd="N" onClick={() => scene.randomize()} />}
      {!lab && <IconButton icon="reset" label={t('Reset orientation', '向きをリセット')} kbd="0" onClick={() => { scene.reset(); set({ zoom: 1 }); }} />}
    </div>
  );
}
