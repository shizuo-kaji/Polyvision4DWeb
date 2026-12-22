import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { findObject, type ParamDef } from '../geometry/catalog';
import { useStore, type ManipMode, type ProjMode, type SliceFrame, type SliceMode, type Visibility } from '../state/store';
import { updateParam } from '../state/loader';
import { scene } from '../state/scene';
import { identity } from '../math/mat4';
import { createRng } from '../math/random';
import { PLANE_LABELS, diagonalOrientation, isoclinicDecomposition, isoclinicTiltOrientation, randomSO4, rotationAngles, projectionInfo } from '../math/rotation4d';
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
        <SliceSection />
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
  const inv = def.invariants;
  return (
    <Section title={t('Object', 'オブジェクト')}>
      <p className="obj-title">{tr(def.name)}</p>
      <p className="muted small">{tr(def.description)}</p>
      <p className="muted small mono">{load.count.toLocaleString()} {t('points', '点')}</p>
      {inv && (
        <dl className="inv-grid mono small">
          {inv.schlafli && (<><dt>Schläfli</dt><dd>{inv.schlafli}</dd></>)}
          {inv.fVector && (<><dt>f-vector</dt><dd>{inv.fVector}</dd></>)}
          {inv.euler && (<><dt>{t('Topology', '位相')}</dt><dd>{inv.euler}</dd></>)}
          {inv.orientable && (<><dt>{t('Orient.', '向き付け')}</dt><dd>{tr(inv.orientable)}</dd></>)}
        </dl>
      )}
      {def.params.filter((p) => {
        if (!def.surface || renderMode === 'points') return true;
        if (p.key === 'grid') return false;
        const fixedPoly = ['tesseract', 'five-cell', 'sixteen-cell', 'twentyfour-cell', 'six-hundred-cell', 'one-twenty-cell'].includes(def.id);
        return !(fixedPoly && (p.key === 'dims' || p.key === 'density'));
      }).map((p) => <ParamControl key={p.key} def={p} />)}
    </Section>
  );
}

function ProjectionSection() {
  const t = useT();
  const set = useStore((s) => s.set);
  const projectionSet = useStore((s) => s.projectionSet);
  const selected = useStore((s) => s.selected);
  const visibility = useStore((s) => s.visibility);
  const projMode = useStore((s) => s.projMode);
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
      <div className="field">
        <label>{t('4D → 3D projection', '4D → 3D 投影方式')}</label>
        <Segmented<ProjMode>
          size="sm"
          value={projMode}
          onChange={(v) => set({ projMode: v })}
          options={[
            { value: 'ortho', label: t('Ortho', '平行') },
            { value: 'persp', label: t('4D Persp', '4D透視') },
            ...(!lab ? [{ value: 'stereo' as ProjMode, label: t('S³ Stereo', '立体射影') }] : []),
          ]}
        />
      </div>
      {projMode === 'persp' && (
        <Slider label={t('4D eye distance', '4次元視点の距離')} min={1.2} max={8} step={0.1} value={cameraW} onChange={(v) => set({ cameraW: v })} format={(v) => v.toFixed(1)} />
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
        <button className="btn ghost" onClick={() => scene.animateTo(identity(), 0.55)}><Icon name="reset" /> {t('Reset', 'リセット')}</button>
        <button className="btn ghost" onClick={() => scene.animateTo(randomSO4(createRng()), 0.55)}><Icon name="dice" /> {t('Random SO(4)', 'ランダム SO(4)')}</button>
      </div>
      <div className="chips" style={{ marginTop: 8 }}>
        <button className="chip" onClick={() => scene.animateTo(identity(), 0.55)}>{t('Axis', '軸整列')}</button>
        <button className="chip" onClick={() => scene.animateTo(diagonalOrientation(), 0.65)}>{t('Diagonal (1,1,1,1)', '対角線 (1,1,1,1)')}</button>
        <button className="chip" onClick={() => scene.animateTo(isoclinicTiltOrientation(), 0.65)}>{t('Isoclinic 45°', '等傾 45°')}</button>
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
      {!available && <p className="muted small">{t('Surface mode is available for 15 objects (all 6 regular polytopes, duoprism, manifolds, knots & Fermat curves).', '面表示は正多胞体6種・デュオプリズム・主要曲面・結び目・フェルマー曲線など計15オブジェクトに対応しています。')}</p>}
    </Section>
  );
}

function useSlicePos(active: boolean): number {
  const [pos, setPos] = useState(scene.slicePos);
  useEffect(() => {
    setPos(scene.slicePos);
    const unsub = scene.onSlice(() => setPos(scene.slicePos));
    if (!active) return unsub;
    const id = setInterval(() => setPos(scene.slicePos), 66);
    return () => { unsub(); clearInterval(id); };
  }, [active]);
  return pos;
}

function SliceSection() {
  const t = useT();
  const lab = useStore((s) => s.mode === 'lab');
  const st = useStore(useShallow((s) => ({
    sliceMode: s.sliceMode,
    sliceFrame: s.sliceFrame,
    sliceWidth: s.sliceWidth,
    sliceAuto: s.sliceAuto,
    sliceSpeed: s.sliceSpeed,
    set: s.set,
  })));
  const livePos = useSlicePos(!lab && st.sliceMode !== 'off' && st.sliceAuto);
  if (lab) return null;
  return (
    <Section title={t('4D Cross-Section', '4次元断面スライス')} defaultOpen={st.sliceMode !== 'off'}>
      <Segmented<SliceMode>
        label={t('Slice mode', '断面モード')}
        size="sm"
        value={st.sliceMode}
        onChange={(sliceMode) => st.set({ sliceMode })}
        options={[
          { value: 'off', label: t('Off', 'オフ') },
          { value: 'ghost', label: t('Ghost', 'ゴースト') },
          { value: 'clip', label: t('Clip', '帯のみ') },
          { value: 'section', label: t('Section', '厳密断面') },
        ]}
      />
      {st.sliceMode !== 'off' && (
        <>
          <div className="field">
            <label>{t('Hyperplane frame', '超平面の基準')}</label>
            <Segmented<SliceFrame>
              size="sm"
              value={st.sliceFrame}
              onChange={(sliceFrame) => st.set({ sliceFrame })}
              options={[
                { value: 'perView', label: t('Per-view', '投影ごと') },
                { value: 'shared', label: t('Shared MRI', '共通MRI') },
              ]}
            />
          </div>
          <Slider
            label={t('Slice position', '断面位置')}
            min={-1}
            max={1}
            step={0.01}
            value={livePos}
            onChange={(v) => {
              scene.setSlicePos(v);
              st.set({ slicePos: v, sliceAuto: false });
            }}
            format={(v) => v.toFixed(2)}
          />
          {st.sliceMode !== 'section' && (
            <Slider
              label={t('Thickness', '厚み')}
              min={0.03}
              max={0.45}
              step={0.01}
              value={st.sliceWidth}
              onChange={(sliceWidth) => st.set({ sliceWidth })}
              format={(v) => v.toFixed(2)}
            />
          )}
          <Toggle
            label={t('Auto-sweep', '自動スキャン')}
            checked={st.sliceAuto}
            onChange={(sliceAuto) => st.set({ sliceAuto, slicePos: scene.slicePos })}
          />
          {st.sliceAuto && (
            <Slider
              label={t('Sweep speed', 'スキャン速度')}
              min={0.1}
              max={2}
              step={0.05}
              value={st.sliceSpeed}
              onChange={(sliceSpeed) => st.set({ sliceSpeed })}
              format={(v) => `${v.toFixed(2)}×`}
            />
          )}
        </>
      )}
    </Section>
  );
}

function AppearanceSection() {
  const t = useT();
  const set = useStore((s) => s.set);
  const st = useStore(useShallow((s) => ({ pointScale: s.pointScale, glow: s.glow, fog: s.fog, colorMode: s.colorMode, isoContours: s.isoContours, oit: s.oit, showGizmo: s.showGizmo, showLabels: s.showLabels, mirror: s.mirror, renderMode: s.renderMode, objectId: s.objectId, customName: s.customName })));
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
      {surface && !lab && <Toggle label={t('w-Contours', 'w 等高線')} checked={st.isoContours} onChange={(v) => set({ isoContours: v })} />}
      {surface && !lab && <Toggle label={t('OIT transparency', '高精度半透明 (OIT)')} checked={st.oit} onChange={(v) => set({ oit: v })} />}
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
  const showSpinPlanes = useStore((s) => s.showSpinPlanes);
  const set = useStore((s) => s.set);
  const { angles, left, right } = useMemo(() => {
    const { left, right } = isoclinicDecomposition(R);
    return { angles: rotationAngles(R), left, right };
  }, [R]);
  if (lab) return null;
  const q = (v: number[]) => `${v[3].toFixed(2)} ${sign(v[0])}i ${sign(v[1])}j ${sign(v[2])}k`;
  const [t1, t2] = angles;
  const kind = t1 < 0.03 ? t('Identity', '恒等変換')
    : t2 < 0.03 ? t('Simple (3D-like)', '単純回転')
    : Math.abs(t1 - t2) < 0.04 ? t('Isoclinic', '等傾回転')
    : t('Double', '二重回転');
  const arcPath = (r: number, theta: number) => {
    const frac = Math.max(0.001, Math.min(1, theta / Math.PI));
    const a = -Math.PI / 2 + frac * Math.PI * 2;
    const x = 44 + r * Math.cos(a), y = 44 + r * Math.sin(a);
    const large = frac > 0.5 ? 1 : 0;
    return `M 44 ${44 - r} A ${r} ${r} 0 ${large} 1 ${x.toFixed(2)} ${y.toFixed(2)}`;
  };
  return (
    <Section title={t('Rotation', '回転')} defaultOpen={false}>
      <div className="theta-gauge">
        <svg width="88" height="88" viewBox="0 0 88 88" aria-label={t('Dual-plane rotation gauge', '二重平面回転ゲージ')}>
          <circle cx="44" cy="44" r="36" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
          <circle cx="44" cy="44" r="26" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
          {t1 > 0.01 && <path d={arcPath(36, t1)} fill="none" stroke="#7c93ff" strokeWidth="6" strokeLinecap="round" />}
          {t2 > 0.01 && <path d={arcPath(26, t2)} fill="none" stroke="#ffc74d" strokeWidth="6" strokeLinecap="round" />}
          <text x="44" y="47" textAnchor="middle" fill="#e8ebf5" fontSize="10" fontFamily="var(--mono)">{kind.slice(0, 6)}</text>
        </svg>
        <div className="theta-meta">
          <span className="theta-badge">{kind}</span>
          <div className="mono small"><span style={{ color: '#7c93ff' }}>●</span> θ₁ {deg(t1)}</div>
          <div className="mono small"><span style={{ color: '#ffc74d' }}>●</span> θ₂ {deg(t2)}</div>
        </div>
      </div>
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
      <Toggle label={t('Show invariant planes', '回転不変平面を表示')} checked={showSpinPlanes} onChange={(v) => set({ showSpinPlanes: v })} />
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
