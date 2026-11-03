import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { findObject, type ParamDef } from '../geometry/catalog';
import { useStore, type ManipMode, type Visibility } from '../state/store';
import { updateParam } from '../state/loader';
import { scene } from '../state/scene';
import { PLANE_LABELS, isoclinicDecomposition, rotationAngles, projectionInfo } from '../math/rotation4d';
import { useT, useTr } from '../i18n';
import { Section, Segmented, Slider, Toggle } from './controls';
import { useRotation } from './useRotation';
import { VIEW_AXIS_COLORS } from '../render/Renderer4D';
import { Icon } from './icons';

const deg = (r: number) => `${((r * 180) / Math.PI).toFixed(1)}°`;

export function Inspector() {
  const t = useT();
  return (
    <aside className="panel inspector" aria-label={t('Inspector', 'インスペクタ')}>
      <div className="panel-scroll">
        <ObjectSection />
        <SurfaceSection />
        <ProjectionSection />
        <ManipulationSection />
        <SpinSection />
        <AppearanceSection />
        <MathSection />
      </div>
    </aside>
  );
}

function ParamControl({ def }: { def: ParamDef }) {
  const tr = useTr();
  const value = useStore((s) => s.params[def.key]);
  switch (def.kind) {
    case 'range':
      return (
        <Slider
          label={tr(def.label)}
          min={def.min}
          max={def.max}
          step={def.step}
          value={Number(value ?? def.default)}
          onChange={(v) => updateParam(def.key, v)}
          format={(v) => (def.step < 1 ? v.toFixed(2) : String(v))}
        />
      );
    case 'toggle':
      return <Toggle label={tr(def.label)} checked={Boolean(value ?? def.default)} onChange={(v) => updateParam(def.key, v)} />;
    case 'select':
      return (
        <div className="field">
          <label>{tr(def.label)}</label>
          <Segmented size="sm" options={def.options.map((o) => ({ value: o.value, label: tr(o.label) }))} value={String(value ?? def.default)} onChange={(v) => updateParam(def.key, v)} />
        </div>
      );
    case 'multi': {
      const cur = Array.isArray(value) ? (value as number[]) : def.default;
      return (
        <div className="field">
          <label>{tr(def.label)}</label>
          <div className="chips">
            {def.options.map((o) => {
              const on = cur.includes(o.value);
              return (
                <button
                  key={o.value}
                  className={`chip ${on ? 'on' : ''}`}
                  aria-pressed={on}
                  onClick={() => {
                    const next = on ? cur.filter((x) => x !== o.value) : [...cur, o.value].sort();
                    if (next.length) updateParam(def.key, next);
                  }}
                >
                  {tr(o.label)}
                </button>
              );
            })}
          </div>
        </div>
      );
    }
  }
}

function ObjectSection() {
  const t = useT();
  const tr = useTr();
  const objectId = useStore((s) => s.objectId);
  const customName = useStore((s) => s.customName);
  const load = useStore((s) => s.load);
  const renderMode = useStore((s) => s.renderMode);
  const def = findObject(objectId);
  if (customName) {
    return (
      <Section title={t('Object', 'オブジェクト')}>
        <p className="obj-title"><Icon name="file" /> {customName}</p>
        <p className="muted small">{load.count.toLocaleString()} {t('points', '点')}</p>
      </Section>
    );
  }
  if (!def) return null;
  return (
    <Section title={t('Object', 'オブジェクト')}>
      <p className="obj-title">{tr(def.name)}</p>
      <p className="muted small">{tr(def.description)}</p>
      <p className="muted small mono">{load.count.toLocaleString()} {t('points', '点')}</p>
      {def.params.filter((p) => !(def.surface && renderMode !== 'points' && (p.key === 'grid' || (def.id === 'tesseract' && (p.key === 'dims' || p.key === 'density'))))).map((p) => <ParamControl key={p.key} def={p} />)}
    </Section>
  );
}

function ProjectionSection() {
  const t = useT();
  const set = useStore((s) => s.set);
  const projectionSet = useStore((s) => s.projectionSet);
  const selected = useStore((s) => s.selected);
  const visibility = useStore((s) => s.visibility);
  const perspective = useStore((s) => s.perspective);
  const cameraW = useStore((s) => s.cameraW);
  const lab = useStore((s) => s.mode === 'lab');
  return (
    <Section title={t('Projections', '投影')}>
      <div className="field">
        <label>{t('Active projection', '操作する投影')}</label>
        <div className="proj-picker">
          {[0, 1, 2, 3].map((i) => {
            const info = projectionInfo(projectionSet, i);
            return (
              <button key={i} className={`proj ${selected === i ? 'active' : ''}`} onClick={() => set({ selected: i })} title={`${i + 1}`}>
                {info.shown.map((a) => (
                  <span key={a} style={{ color: VIEW_AXIS_COLORS[a] }}>{'XYZW'[a]}</span>
                ))}
              </button>
            );
          })}
        </div>
      </div>
      <div className="field">
        <label>{t('Show', '表示')}</label>
        <Segmented<Visibility>
          size="sm"
          value={visibility}
          onChange={(v) => set({ visibility: v })}
          options={[
            { value: 'all', label: t('All four', '4つすべて') },
            { value: 'selected', label: t('Active', '選択中のみ') },
            { value: 'others', label: t('Others', '選択以外') },
          ]}
        />
      </div>
      {!lab && (
        <div className="field">
          <label title={t('Which three coordinates each projection keeps', '各投影が残す3つの座標の組')}>{t('Coordinate sets', '座標の組')}</label>
          <Segmented
            size="sm"
            value={projectionSet}
            onChange={(v) => set({ projectionSet: v })}
            options={[
              { value: 'cyclic', label: 'XYZ·YZW·ZWX·WXY' },
              { value: 'substitution', label: 'XYZ·WYZ·XWZ·XYW' },
            ]}
          />
        </div>
      )}
      <Toggle label={t('4D perspective', '4次元透視投影')} checked={perspective} onChange={(v) => set({ perspective: v })} hint={t('Divide by the distance from a 4D eye on the hidden axis', '隠れた軸上の4次元の視点からの距離で割る')} />
      {perspective && (
        <Slider label={t('4D eye distance', '4次元視点の距離')} min={1.4} max={8} step={0.1} value={cameraW} onChange={(v) => set({ cameraW: v })} format={(v) => v.toFixed(1)} />
      )}
    </Section>
  );
}

const MODES: { value: ManipMode; en: string; ja: string; hintEn: string; hintJa: string }[] = [
  { value: 'rotate3d', en: '3D', ja: '3D', hintEn: 'Trackball: rotate within the three visible axes', hintJa: 'トラックボール：見えている3軸の中で回転' },
  { value: 'rotate4d', en: '4D', ja: '4D', hintEn: 'Drag pulls the hidden axis toward the drag direction', hintJa: 'ドラッグ方向へ隠れた軸を引き出す回転' },
  { value: 'isoLeft', en: 'L·q', ja: 'L·q', hintEn: 'Left isoclinic rotation x ↦ q x', hintJa: '左等傾回転 x ↦ q x' },
  { value: 'isoRight', en: 'x·q̄', ja: 'x·q̄', hintEn: 'Right isoclinic rotation x ↦ x q̄', hintJa: '右等傾回転 x ↦ x q̄' },
  { value: 'pvp', en: 'Axes', ja: '軸', hintEn: 'Drag the tips of the 4D axes (principal vanishing points)', hintJa: '4次元の軸の先端（主消失点）を直接ドラッグ' },
];

function ManipulationSection() {
  const t = useT();
  const set = useStore((s) => s.set);
  const manip = useStore((s) => s.manip);
  const current = MODES.find((m) => m.value === manip)!;
  return (
    <Section title={t('Manipulation', '操作')}>
      <Segmented<ManipMode>
        value={manip}
        onChange={(v) => set({ manip: v })}
        options={MODES.map((m) => ({ value: m.value, label: t(m.en, m.ja), title: t(m.hintEn, m.hintJa) }))}
      />
      <p className="muted small hint">
        {t(current.hintEn, current.hintJa)}
        {(manip === 'rotate3d' || manip === 'rotate4d') && <> · {t('Shift toggles 3D/4D', 'Shift で 3D/4D 切替')}</>}
      </p>
      <div className="row-buttons">
        <button className="btn ghost" onClick={() => scene.reset()}><Icon name="reset" /> {t('Reset', 'リセット')}</button>
        <button className="btn ghost" onClick={() => scene.randomize()}><Icon name="dice" /> {t('Random SO(4)', 'ランダム SO(4)')}</button>
      </div>
    </Section>
  );
}

function SpinSection() {
  const t = useT();
  const set = useStore((s) => s.set);
  const spinning = useStore((s) => s.spinning);
  const omega = useStore((s) => s.omega);
  const spinSpeed = useStore((s) => s.spinSpeed);
  const lab = useStore((s) => s.mode === 'lab');
  if (lab) return null;
  const presets: { label: string; w: number[] }[] = [
    { label: t('Double (xy+zw)', '二重 (xy+zw)'), w: [1, 0, 0, 0, 0, 1] },
    { label: t('Simple xw', '単純 xw'), w: [0, 0, 1, 0, 0, 0] },
    { label: t('Isoclinic', '等傾'), w: [1, 0, 0, 0, 0, 1].map((x) => x * 0.9) },
    { label: t('Golden', '黄金比'), w: [1, 0, 0, 0, 0, 1.618] },
    { label: t('Tumble', '全方向'), w: [0.6, 0.35, 0.5, 0.45, 0.3, 0.55] },
  ];
  return (
    <Section
      title={t('Auto-rotation', '自動回転')}
      extra={
        <button className={`pill ${spinning ? 'on' : ''}`} onClick={() => set({ spinning: !spinning })} aria-pressed={spinning}>
          <Icon name={spinning ? 'pause' : 'play'} size={14} /> {spinning ? t('On', 'オン') : t('Off', 'オフ')}
        </button>
      }
    >
      <div className="chips">
        {presets.map((p) => (
          <button key={p.label} className="chip" onClick={() => set({ omega: p.w, spinning: true })}>{p.label}</button>
        ))}
      </div>
      <Slider label={t('Speed', '速さ')} min={0} max={3} step={0.05} value={spinSpeed} onChange={(v) => set({ spinSpeed: v })} format={(v) => v.toFixed(2)} />
      <div className="omega-grid">
        {PLANE_LABELS.map((l, k) => (
          <Slider
            key={l}
            label={l.toUpperCase()}
            min={-2}
            max={2}
            step={0.05}
            value={omega[k]}
            onChange={(v) => {
              const w = omega.slice();
              w[k] = v;
              set({ omega: w });
            }}
            format={(v) => v.toFixed(2)}
          />
        ))}
      </div>
    </Section>
  );
}

function SurfaceSection() {
  const t = useT();
  const st = useStore(useShallow((s) => ({ objectId: s.objectId, customName: s.customName, renderMode: s.renderMode, surfaceOpacity: s.surfaceOpacity, set: s.set })));
  const available = !st.customName && !!findObject(st.objectId)?.surface;
  return (
    <Section title={t('Surface rendering', '面の表示')}>
      <Segmented
        label={t('Rendering mode', '描画方法')}
        size="sm"
        value={available ? st.renderMode : 'points'}
        onChange={(renderMode) => st.set({ renderMode })}
        options={[
          { value: 'points', label: t('Points', '点群') },
          { value: 'surface', label: t('Surface', '面'), disabled: !available },
          { value: 'surfaceEdges', label: t('Surface + edges', '面＋辺'), disabled: !available },
        ]}
      />
      {available && st.renderMode !== 'points' && (
        <Slider label={t('Surface opacity', '面の不透明度')} min={0.1} max={1} step={0.05} value={st.surfaceOpacity} onChange={(surfaceOpacity) => st.set({ surfaceOpacity })} format={(v) => `${Math.round(v * 100)}%`} />
      )}
      {!available && <p className="muted small">{t('Surfaces are available for the tesseract, Klein bottle and Clifford torus.', '面表示は超立方体・クラインの壺・クリフォードトーラスに対応しています。')}</p>}
    </Section>
  );
}

function AppearanceSection() {
  const t = useT();
  const set = useStore((s) => s.set);
  const st = useStore(useShallow((s) => ({ pointScale: s.pointScale, glow: s.glow, fog: s.fog, colorMode: s.colorMode, showGizmo: s.showGizmo, showLabels: s.showLabels, mirror: s.mirror, renderMode: s.renderMode, objectId: s.objectId, customName: s.customName })));
  const lab = useStore((s) => s.mode === 'lab');
  const surface = !lab && st.renderMode !== 'points' && !st.customName && !!findObject(st.objectId)?.surface;
  return (
    <Section title={t('Appearance', '表示')} defaultOpen={!lab}>
      {!surface && <Slider label={t('Point size', '点の大きさ')} min={0.25} max={6} step={0.05} value={st.pointScale} onChange={(v) => set({ pointScale: v })} format={(v) => `${v.toFixed(2)}×`} />}
      <Slider label={t('Depth fog', '奥行きフォグ')} min={0} max={1} step={0.05} value={st.fog} onChange={(v) => set({ fog: v })} format={(v) => v.toFixed(2)} />
      {!lab && (
        <div className="field">
          <label>{t('Colour', '色')}</label>
          <Segmented
            size="sm"
            value={st.colorMode}
            onChange={(v) => set({ colorMode: v })}
            options={[
              { value: 'original', label: t('Object', 'オブジェクト') },
              { value: 'hidden', label: t('Hidden coordinate', '隠れた座標') },
            ]}
          />
        </div>
      )}
      {!surface && <Toggle label={t('Additive glow', '加算合成グロー')} checked={st.glow} onChange={(v) => set({ glow: v })} />}
      <Toggle label={t('Axis labels', '軸ラベル')} checked={st.showLabels} onChange={(v) => set({ showLabels: v })} />
      {!lab && <Toggle label={t('4D axes gizmo', '4次元軸ギズモ')} checked={st.showGizmo} onChange={(v) => set({ showGizmo: v })} />}
      {!lab && <Toggle label={t('Mirror image (w ↦ −w)', '鏡像 (w ↦ −w)')} checked={st.mirror} onChange={(v) => set({ mirror: v })} />}
    </Section>
  );
}

function MathSection() {
  const t = useT();
  const R = useRotation(10);
  const lab = useStore((s) => s.mode === 'lab');
  const { angles, left, right } = useMemo(() => {
    const { left, right } = isoclinicDecomposition(R);
    return { angles: rotationAngles(R), left, right };
  }, [R]);
  if (lab) return null;
  const q = (v: number[]) => `${v[3].toFixed(2)} ${sign(v[0])}i ${sign(v[1])}j ${sign(v[2])}k`;
  return (
    <Section title={t('Rotation', '回転')} defaultOpen={false}>
      <table className="matrix" aria-label="R">
        <tbody>
          {[0, 1, 2, 3].map((r) => (
            <tr key={r}>
              {[0, 1, 2, 3].map((c) => {
                const v = R[r * 4 + c];
                return (
                  <td key={c} style={{ ['--a' as string]: Math.abs(v).toFixed(2) }} className={v < 0 ? 'neg' : 'pos'}>
                    {v.toFixed(2)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="readout">
        <dt>{t('Rotation angles', '回転角')}</dt>
        <dd className="mono">θ₁ {deg(angles[0])} · θ₂ {deg(angles[1])}</dd>
        <dt title="R x = qL x q̄R">{t('Isoclinic factors', '等傾分解')}</dt>
        <dd className="mono">qL = {q(left)}</dd>
        <dd className="mono">qR = {q(right)}</dd>
      </dl>
      <p className="muted small">
        {t(
          'Every 4D rotation turns two orthogonal planes by θ₁ and θ₂. θ₂ = 0 is a simple rotation; θ₁ = θ₂ is isoclinic.',
          '4次元の回転は直交する2つの平面をそれぞれ θ₁, θ₂ だけ回す。θ₂ = 0 なら単純回転、θ₁ = θ₂ なら等傾回転。',
        )}
      </p>
    </Section>
  );
}

const sign = (x: number) => (x < 0 ? `− ${(-x).toFixed(2)}` : `+ ${x.toFixed(2)}`);
