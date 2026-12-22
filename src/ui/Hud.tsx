import { useStore, type Layout, type ManipMode, type ProjMode, type RenderMode, type SliceMode } from '../state/store';
import { scene } from '../state/scene';
import { findObject } from '../geometry/catalog';
import { identity } from '../math/mat4';
import { createRng } from '../math/random';
import { randomSO4 } from '../math/rotation4d';
import { useT } from '../i18n';
import { IconButton, Segmented } from './controls';
import { Icon } from './icons';

const RENDER_ORDER: RenderMode[] = ['points', 'surfaceEdges', 'surface'];
const SLICE_ORDER: SliceMode[] = ['off', 'ghost', 'clip', 'section'];
const PROJ_ORDER: ProjMode[] = ['ortho', 'persp', 'stereo'];

/** Floating dock at the bottom of the viewport with the most used view controls. */
export function Hud() {
  const t = useT();
  const set = useStore((s) => s.set);
  const layout = useStore((s) => s.layout);
  const manip = useStore((s) => s.manip);
  const spinning = useStore((s) => s.spinning);
  const projMode = useStore((s) => s.projMode);
  const mirror = useStore((s) => s.mirror);
  const renderMode = useStore((s) => s.renderMode);
  const sliceMode = useStore((s) => s.sliceMode);
  const objectId = useStore((s) => s.objectId);
  const customName = useStore((s) => s.customName);
  const lab = useStore((s) => s.mode === 'lab');
  const hasSurface = !lab && !customName && !!findObject(objectId)?.surface;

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
      <button
        className={`text-btn ${projMode !== 'ortho' ? 'active' : ''}`}
        onClick={() => (lab ? set({ projMode: projMode === 'persp' ? 'ortho' : 'persp' }) : set({ projMode: PROJ_ORDER[(PROJ_ORDER.indexOf(projMode) + 1) % PROJ_ORDER.length] }))}
        data-tip={t('Projection mode  V', '投影方式  V')}
        aria-pressed={projMode !== 'ortho'}
      >
        {projMode === 'stereo' ? t('Stereo', '立体') : projMode === 'persp' ? t('Persp', '透視') : t('Ortho', '平行')}
      </button>
      {hasSurface && (
        <IconButton
          icon="surface"
          label={renderMode === 'points' ? t('Surface mode (Points)', '面モード（点群）') : renderMode === 'surfaceEdges' ? t('Surface mode (Surface + edges)', '面モード（面＋辺）') : t('Surface mode (Surface)', '面モード（面）')}
          kbd="B"
          active={renderMode !== 'points'}
          onClick={() => set({ renderMode: RENDER_ORDER[(RENDER_ORDER.indexOf(renderMode) + 1) % RENDER_ORDER.length] })}
        />
      )}
      {!lab && (
        <IconButton
          icon="slice"
          label={sliceMode === 'off' ? t('4D Slice (Off)', '4次元断面（オフ）') : sliceMode === 'ghost' ? t('4D Slice (Ghost)', '4次元断面（ゴースト）') : sliceMode === 'clip' ? t('4D Slice (Clip)', '4次元断面（帯のみ）') : t('4D Slice (Exact Section)', '4次元断面（厳密断面）')}
          kbd="X"
          active={sliceMode !== 'off'}
          onClick={() => set({ sliceMode: SLICE_ORDER[(SLICE_ORDER.indexOf(sliceMode) + 1) % SLICE_ORDER.length] })}
        />
      )}
      {!lab && <IconButton icon="mirror" label={t('Mirror image', '鏡像')} kbd="M" active={mirror} onClick={() => set({ mirror: !mirror })} />}
      {!lab && <IconButton icon="dice" label={t('Random orientation', 'ランダムな向き')} kbd="N" onClick={() => scene.animateTo(randomSO4(createRng()), 0.55)} />}
      {!lab && <IconButton icon="reset" label={t('Reset orientation', '向きをリセット')} kbd="0" onClick={() => { scene.animateTo(identity(), 0.55); set({ zoom: 1 }); }} />}
    </div>
  );
}
