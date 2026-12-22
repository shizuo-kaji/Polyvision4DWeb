import * as THREE from 'three';
import { CATALOG, findObject } from '../geometry/catalog';
import { DEMO_SCENES, applyDemo } from '../demos/demos';
import { translate } from '../i18n';
import { projectionInfo } from '../math/rotation4d';
import { loadObject, updateParam } from '../state/loader';
import { scene } from '../state/scene';
import { useStore, type ProjMode, type SliceMode } from '../state/store';

const WIDTH = 1024;
const HEIGHT = 1152;
type Tab = 'explore' | 'demos' | 'objects' | 'view' | 'surface' | 'help';
interface Button {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  action: () => void;
  disabled: boolean;
}

/** Canvas-backed world-space UI: works in immersive WebXR without DOM overlay support. */
export class XRMenu {
  readonly root = new THREE.Group();
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private panel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private launcher: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private open = true;
  private tab: Tab = 'explore';
  private objectPage = 0;
  private surfacePage = 0;
  private demoPage = 0;
  private paramPage = 0;
  private buttons: Button[] = [];
  private hover = new Set<string>();
  private dirty = true;
  private lastState: ReturnType<typeof useStore.getState> | null = null;

  constructor(private actions: { recenter(): void; exit(): void }) {
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false, transparent: true, depthTest: false, depthWrite: false }));
    this.panel.renderOrder = 1000;
    this.panel.scale.set(0.78, 0.78 * HEIGHT / WIDTH, 1);
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 112;
    this.launcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), toneMapped: false, transparent: true, depthTest: false, depthWrite: false }));
    this.launcher.renderOrder = 1000;
    this.launcher.material.map!.colorSpace = THREE.SRGBColorSpace;
    this.launcher.scale.set(0.32, 0.07, 1);
    this.launcher.position.y = -0.33;
    this.root.add(this.panel, this.launcher);
    this.update();
  }

  show() {
    this.open = true;
    this.dirty = true;
  }

  toggle() {
    this.open = !this.open;
    this.hover.clear();
    this.dirty = true;
    this.update();
  }

  /** All panel hits consume the trigger, even if they land between buttons. */
  hit(raycaster: THREE.Raycaster): { distance: number; id: string | null } | null {
    this.update();
    const hit = raycaster.intersectObject(this.open ? this.panel : this.launcher, false)[0];
    if (!hit?.uv) return null;
    if (!this.open) return { distance: hit.distance, id: 'launcher' };
    const x = hit.uv.x * WIDTH;
    const y = (1 - hit.uv.y) * HEIGHT;
    const button = this.buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    return { distance: hit.distance, id: button && !button.disabled ? button.id : null };
  }

  activate(id: string | null) {
    if (id === 'launcher') this.toggle();
    else {
      const b = this.buttons.find((button) => button.id === id);
      if (b && !b.disabled) b.action();
    }
    this.dirty = true;
  }

  setHover(ids: string[]) {
    const next = new Set(ids);
    if (next.size === this.hover.size && [...next].every((id) => this.hover.has(id))) return;
    this.hover = next;
    this.dirty = true;
  }

  update() {
    const st = useStore.getState();
    if (!this.dirty && this.lastState === st) return;
    this.lastState = st;
    this.dirty = false;
    this.panel.visible = this.open;
    this.launcher.visible = !this.open;
    const t = translate(st.lang);
    const c = this.launcher.material.map!.image as HTMLCanvasElement;
    const lc = c.getContext('2d')!;
    lc.fillStyle = this.hover.has('launcher') ? '#334365' : '#151d31';
    lc.fillRect(0, 0, c.width, c.height);
    lc.fillStyle = '#eef3ff';
    lc.font = '600 34px system-ui, sans-serif';
    lc.textAlign = 'center';
    lc.textBaseline = 'middle';
    lc.fillText(t('Menu · B / Y', 'メニュー · B / Y'), c.width / 2, c.height / 2);
    this.launcher.material.map!.needsUpdate = true;
    if (!this.open) return;
    this.buttons = [];
    const ctx = this.ctx;
    ctx.fillStyle = '#101727';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    this.text('POLYVISION', 40, 54, 34, '#f2f5ff');
    this.button('lang', st.lang === 'ja' ? 'English' : '日本語', 670, 25, 160, () => st.set({ lang: st.lang === 'ja' ? 'en' : 'ja' }), false, false, 56);
    this.button('close', t('Hide', '閉じる'), 846, 25, 138, () => this.toggle(), false, false, 56);
    const tabs: [Tab, string][] = [
      ['explore', t('Explore', '操作')],
      ['demos', t('Demos', 'デモ')],
      ['objects', t('Objects', '物体')],
      ['view', t('View', '表示')],
      ['surface', t('Surface', '面')],
      ['help', t('Help', '説明')],
    ];
    tabs.forEach(([id, label], i) => this.button(`tab-${id}`, label, 40 + i * 158, 106, 150, () => { this.tab = id; }, this.tab === id));
    if (this.tab === 'explore') this.drawExplore();
    if (this.tab === 'demos') this.drawDemos();
    if (this.tab === 'objects') this.drawObjects();
    if (this.tab === 'view') this.drawView();
    if (this.tab === 'surface') this.drawSurface();
    if (this.tab === 'help') this.drawHelp();
    this.button('recenter', t('Recenter stage', '目の前に配置'), 40, 1030, 460, this.actions.recenter);
    this.button('exit', t('Exit VR', 'VR を終了'), 524, 1030, 460, this.actions.exit);
    this.text(t('Point and pull the trigger to choose', 'レーザーで指してトリガーで選択'), 40, 1120, 25, '#9eafcb');
    this.texture.needsUpdate = true;
  }

  private text(label: string, x: number, y: number, size = 29, color = '#b6c5df', maxWidth = 944) {
    const c = this.ctx;
    c.fillStyle = color;
    c.font = `500 ${size}px system-ui, sans-serif`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(label, x, y, maxWidth);
  }

  private button(id: string, label: string, x: number, y: number, w: number, action: () => void, active = false, disabled = false, h = 68) {
    this.buttons.push({ id, x, y, w, h, action, disabled });
    const c = this.ctx;
    c.fillStyle = disabled ? '#192131' : this.hover.has(id) ? '#3d5278' : active ? '#344b72' : '#202c43';
    c.beginPath();
    c.roundRect(x, y, w, h, 12);
    c.fill();
    if (active || this.hover.has(id)) {
      c.strokeStyle = active ? '#ffc66d' : '#a6c6ff';
      c.lineWidth = 3;
      c.stroke();
    }
    c.fillStyle = disabled ? '#68758b' : active ? '#ffda9f' : '#eef3ff';
    c.font = '500 29px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, x + w / 2, y + h / 2, w - 24);
  }

  private adjust(id: string, label: string, value: string, y: number, change: (sign: number) => void, disabled = false) {
    this.text(label, 40, y + 34, 28, undefined, 460);
    this.button(`${id}-minus`, '−', 530, y, 90, () => change(-1), false, disabled);
    this.text(value, 644, y + 34, 29, '#eef3ff', 200);
    this.button(`${id}-plus`, '+', 894, y, 90, () => change(1), false, disabled);
  }

  private drawExplore() {
    const st = useStore.getState();
    const t = translate(st.lang);
    const lab = st.mode === 'lab';
    this.text(st.customName ?? findObject(st.objectId)?.name[st.lang] ?? st.objectId, 40, 220, 33, '#eef3ff');
    this.text(t('Active projection', '操作する投影'), 40, 286);
    for (let i = 0; i < 4; i++) this.button(`projection-${i}`, projectionInfo(st.projectionSet, i).label, 40 + i * 240, 318, 224, () => st.set({ selected: i }), st.selected === i);
    this.text(t('Grip: turn for 3D, move for 4D', 'グリップ：手首で3D回転・移動で4D回転'), 40, 431, 28);
    this.text(t('Right stick rotation', '右スティックの回転'), 40, 495);
    const modes = [['rotate3d', '3D'], ['rotate4d', '4D'], ['isoLeft', t('Two-hand q', '両手 q')]] as const;
    modes.forEach(([mode, label], i) => this.button(`mode-${mode}`, label, 40 + i * 320, 527, 304, () => st.set({ manip: mode }), mode === st.manip || (mode === 'isoLeft' && st.manip === 'isoRight') || (mode === 'rotate3d' && st.manip === 'pvp')));
    this.button('spin', st.spinning ? t('Pause rotation · A', '自動回転 停止 · A') : t('Auto-rotate · A', '自動回転 再開 · A'), 40, 631, 460, () => st.set({ spinning: !st.spinning }), st.spinning, lab);
    this.button('random', t('Random orientation', 'ランダムな向き'), 524, 631, 460, () => scene.randomize(), false, lab);
    this.button('reset', t('Reset orientation', '向きをリセット'), 40, 723, 460, () => { scene.reset(); st.set({ spinning: false }); }, false, lab);
    this.button('size-reset', t('Reset size', '大きさをリセット'), 524, 723, 460, () => st.set({ zoom: 1 }));
    this.adjust('zoom', t('Object size', '物体の大きさ'), `${st.zoom.toFixed(2)}×`, 827, (sign) => st.set({ zoom: THREE.MathUtils.clamp(st.zoom * 1.2 ** sign, 0.4, 2.2) }));
    this.text(t('Left stick: ← → projection / ↑ ↓ size', '左スティック：左右で投影・上下で拡大縮小'), 40, 955, 27);
  }

  private drawObjects() {
    const st = useStore.getState();
    const t = translate(st.lang);
    const disabled = st.mode === 'lab';
    const pages = Math.ceil(CATALOG.length / 6);
    this.text(t('Object library', '物体ライブラリ'), 40, 220, 32, '#eef3ff');
    CATALOG.slice(this.objectPage * 6, this.objectPage * 6 + 6).forEach((o, i) => {
      this.button(`object-${o.id}`, o.name[st.lang], 40 + i % 2 * 480, 260 + Math.floor(i / 2) * 84, 464, () => { this.paramPage = 0; void loadObject(o.id); }, !st.customName && st.objectId === o.id, disabled);
    });
    this.button('objects-prev', '←', 40, 522, 160, () => { this.objectPage--; }, false, this.objectPage === 0);
    this.text(`${this.objectPage + 1} / ${pages}`, 440, 556);
    this.button('objects-next', '→', 824, 522, 160, () => { this.objectPage++; }, false, this.objectPage === pages - 1);
    const def = st.customName ? undefined : findObject(st.objectId);
    this.text(st.customName ?? def?.name[st.lang] ?? '', 40, 637, 29, '#eef3ff');
    const params = (def?.params ?? []).filter((p) => !(def?.surface && st.renderMode !== 'points' && (p.key === 'grid' || (def.id === 'tesseract' && (p.key === 'dims' || p.key === 'density')))));
    this.paramPage = Math.min(this.paramPage, Math.max(0, Math.ceil(params.length / 3) - 1));
    params.slice(this.paramPage * 3, this.paramPage * 3 + 3).forEach((p, i) => {
      const y = 673 + i * 83;
      const value = st.params[p.key] ?? p.default;
      const change = (v: typeof value) => updateParam(p.key, v);
      if (p.kind === 'range') {
        this.adjust(`param-${p.key}`, p.label[st.lang], Number(value).toLocaleString(st.lang, { maximumFractionDigits: 3 }), y, (sign) => change(Number(THREE.MathUtils.clamp(Number(value) + sign * p.step, p.min, p.max).toFixed(8))), disabled);
      } else {
        let label: string;
        let action: () => void;
        if (p.kind === 'toggle') {
          label = value ? t('On', 'オン') : t('Off', 'オフ');
          action = () => change(!value);
        } else if (p.kind === 'select') {
          const index = p.options.findIndex((o) => o.value === value);
          label = p.options[index]?.label[st.lang] ?? String(value);
          action = () => change(p.options[(index + 1) % p.options.length].value);
        } else {
          const values = Array.isArray(value) ? value : p.default;
          this.text(p.label[st.lang], 40, y + 34, 27, undefined, 340);
          p.options.forEach((option, j) => this.button(`param-${p.key}-${j}`, option.label[st.lang], 392 + j * 150, y, 140, () => change(values.includes(option.value) ? values.filter((v) => v !== option.value) : [...values, option.value]), values.includes(option.value), disabled));
          return;
        }
        this.button(`param-${p.key}`, `${p.label[st.lang]}: ${label}`, 40, y, 944, action, false, disabled);
      }
    });
    if (params.length > 3) {
      this.button('params-prev', '←', 40, 929, 160, () => { this.paramPage--; }, false, this.paramPage === 0);
      this.text(`${this.paramPage + 1} / ${Math.ceil(params.length / 3)}`, 440, 963);
      this.button('params-next', '→', 824, 929, 160, () => { this.paramPage++; }, false, (this.paramPage + 1) * 3 >= params.length);
    }
    if (disabled) this.text(t('Object changes are locked during Lab', 'ラボ中は物体を変更できません'), 220, 963, 25, '#ffc66d', 580);
    else if (st.load.status === 'loading') this.text(t('Loading…', '読み込み中…'), 220, 963, 25, '#ffc66d', 580);
    else if (st.load.status === 'error') this.text(st.load.error ?? t('Load failed', '読み込み失敗'), 220, 963, 22, '#ff9e9e', 580);
  }

  private drawView() {
    const st = useStore.getState();
    const t = translate(st.lang);
    const lab = st.mode === 'lab';
    const surface = !lab && st.renderMode !== 'points' && !st.customName && !!findObject(st.objectId)?.surface;
    this.text(t('Visible projections', '表示する投影'), 40, 220, 31, '#eef3ff');
    const options = [['all', t('All four', '4つすべて')], ['selected', t('Active', '選択中のみ')], ['others', t('Others', '選択以外')]] as const;
    options.forEach(([visibility, label], i) => this.button(`visible-${visibility}`, label, 40 + i * 320, 256, 304, () => st.set({ visibility }), st.visibility === visibility, lab));
    this.button('coordinates', st.projectionSet === 'cyclic' ? 'XYZ · YZW · ZWX · WXY' : 'XYZ · WYZ · XWZ · XYW', 40, 350, 944, () => st.set({ projectionSet: st.projectionSet === 'cyclic' ? 'substitution' : 'cyclic' }), false, lab);
    const projModes: ProjMode[] = ['ortho', 'persp', 'stereo'];
    const projLabel = st.projMode === 'stereo' ? t('S³ Stereo', '立体射影') : st.projMode === 'persp' ? t('4D Persp', '4D透視') : t('Ortho', '平行');
    this.button('perspective', `${t('Projection', '投影')}: ${projLabel}`, 40, 444, 460, () => {
      const next = lab ? (st.projMode === 'persp' ? 'ortho' : 'persp') : projModes[(projModes.indexOf(st.projMode) + 1) % projModes.length];
      st.set({ projMode: next });
    }, st.projMode !== 'ortho');
    this.button('mirror', t('Mirror image', '鏡像'), 524, 444, 460, () => st.set({ mirror: !st.mirror }), st.mirror, lab);
    this.button('color', t('Hidden-axis colour', '隠れた座標で色付け'), 40, 538, 460, () => st.set({ colorMode: st.colorMode === 'hidden' ? 'original' : 'hidden' }), st.colorMode === 'hidden', lab);
    if (surface) this.button('iso', t('w-Contours', 'w 等高線'), 524, 538, 460, () => st.set({ isoContours: !st.isoContours }), st.isoContours, lab);
    else this.button('glow', t('Glow', 'グロー'), 524, 538, 460, () => st.set({ glow: !st.glow }), st.glow);
    if (surface) this.adjust('opacity', t('Surface opacity', '面の不透明度'), `${Math.round(st.surfaceOpacity * 100)}%`, 642, (sign) => st.set({ surfaceOpacity: Number(THREE.MathUtils.clamp(st.surfaceOpacity + sign * 0.1, 0.1, 1).toFixed(2)) }));
    else this.adjust('points', t('Point size', '点の大きさ'), `${st.pointScale.toFixed(2)}×`, 642, (sign) => st.set({ pointScale: THREE.MathUtils.clamp(st.pointScale * 1.2 ** sign, 0.25, 6) }));
    this.adjust('fog', t('Depth fog', '奥行きのフォグ'), st.fog.toFixed(1), 746, (sign) => st.set({ fog: THREE.MathUtils.clamp(st.fog + sign * 0.1, 0, 1) }));
    this.adjust('eye', t('4D eye distance', '4次元視点の距離'), st.cameraW.toFixed(1), 850, (sign) => st.set({ cameraW: THREE.MathUtils.clamp(st.cameraW + sign * 0.2, 1.4, 8) }), !st.perspective);
  }

  private drawDemos() {
    const st = useStore.getState();
    const t = translate(st.lang);
    const lab = st.mode === 'lab';
    const perPage = 4;
    const pages = Math.ceil(DEMO_SCENES.length / perPage);
    this.text(t('Guided 4D demos', '4次元ガイドデモ'), 40, 220, 32, '#eef3ff');
    DEMO_SCENES.slice(this.demoPage * perPage, this.demoPage * perPage + perPage).forEach((d, i) => {
      const idx = this.demoPage * perPage + i;
      this.button(`demo-${d.id}`, `${idx + 1}. ${d.title[st.lang]}`, 40, 276 + i * 90, 944, () => applyDemo(idx), st.demoOpen && st.demoIndex === idx, lab);
    });
    this.button('demos-prev', '←', 40, 650, 160, () => { this.demoPage = Math.max(0, this.demoPage - 1); }, false, this.demoPage === 0);
    this.text(`${this.demoPage + 1} / ${pages}`, 440, 684);
    this.button('demos-next', '→', 824, 650, 160, () => { this.demoPage = Math.min(pages - 1, this.demoPage + 1); }, false, this.demoPage >= pages - 1);
    const cur = DEMO_SCENES[st.demoIndex] ?? DEMO_SCENES[0];
    this.text(cur.story[st.lang], 40, 770, 24, '#cbd6ec', 944);
    this.button('demo-step-prev', t('← Prev demo', '← 前のデモ'), 40, 880, 460, () => applyDemo(st.demoIndex - 1), false, lab);
    this.button('demo-step-next', t('Next demo →', '次のデモ →'), 524, 880, 460, () => applyDemo(st.demoIndex + 1), false, lab);
  }

  private drawSurface() {
    const st = useStore.getState();
    const t = translate(st.lang);
    const lab = st.mode === 'lab';
    const available = !lab && !st.customName && !!findObject(st.objectId)?.surface;
    this.text(t('Surface & 4D Slice', '面表示と4次元断面'), 40, 214, 30, '#eef3ff');
    const modes = [['points', t('Points', '点群')], ['surface', t('Surface', '面')], ['surfaceEdges', t('Surface + edges', '面＋辺')]] as const;
    modes.forEach(([renderMode, label], i) => this.button('render-' + renderMode, label, 40 + i * 320, 260, 304, () => st.set({ renderMode }), (available ? st.renderMode : 'points') === renderMode, lab || (renderMode !== 'points' && !available)));
    this.adjust('opacity', t('Surface opacity', '面の不透明度'), `${Math.round(st.surfaceOpacity * 100)}%`, 348, (sign) => st.set({ surfaceOpacity: Number(THREE.MathUtils.clamp(st.surfaceOpacity + sign * 0.1, 0.1, 1).toFixed(2)) }), !available || st.renderMode === 'points');

    // F1 & P8: Slice controls in VR
    const slices: [SliceMode, string][] = [['off', t('Off', 'オフ')], ['ghost', t('Ghost', 'ゴースト')], ['clip', t('Clip', '帯')], ['section', t('Section', '断面')]];
    slices.forEach(([sm, label], i) => this.button('slice-' + sm, label, 40 + i * 240, 444, 224, () => st.set({ sliceMode: sm }), st.sliceMode === sm, lab));
    this.adjust('slice-pos', t('Slice position', '断面位置'), scene.slicePos.toFixed(2), 530, (sign) => {
      const next = THREE.MathUtils.clamp(scene.slicePos + sign * 0.1, -1, 1);
      scene.setSlicePos(next);
      st.set({ sliceAuto: false, slicePos: next });
    }, lab || st.sliceMode === 'off');
    this.button('slice-auto', st.sliceAuto ? t('Sweep: On', '自動スキャン: オン') : t('Sweep: Off', '自動スキャン: オフ'), 40, 616, 460, () => st.set({ sliceAuto: !st.sliceAuto, slicePos: scene.slicePos }), st.sliceAuto, lab || st.sliceMode === 'off');
    this.button('slice-frame', st.sliceFrame === 'shared' ? t('Shared MRI', '共通MRI') : t('Per-view', '投影ごと'), 524, 616, 460, () => st.set({ sliceFrame: st.sliceFrame === 'shared' ? 'perView' : 'shared' }), st.sliceFrame === 'shared', lab || st.sliceMode === 'off');

    // F10: Dynamic paginated list of ALL surface-supported objects
    const surfObjs = CATALOG.filter((o) => o.surface);
    const perPage = 4;
    const pages = Math.ceil(surfObjs.length / perPage);
    this.surfacePage = Math.min(this.surfacePage, pages - 1);
    this.text(`${t('Surface objects', '面対応の物体')} (${surfObjs.length})`, 40, 720, 26, '#ffda9f');
    surfObjs.slice(this.surfacePage * perPage, this.surfacePage * perPage + perPage).forEach((def, i) => {
      this.button('surface-object-' + def.id, def.name[st.lang], 40 + (i % 2) * 480, 756 + Math.floor(i / 2) * 80, 464, () => { void loadObject(def.id); }, !st.customName && st.objectId === def.id, lab);
    });
    this.button('surf-prev', '←', 40, 924, 160, () => { this.surfacePage = Math.max(0, this.surfacePage - 1); }, false, this.surfacePage === 0);
    this.text(`${this.surfacePage + 1} / ${pages}`, 440, 958);
    this.button('surf-next', '→', 824, 924, 160, () => { this.surfacePage = Math.min(pages - 1, this.surfacePage + 1); }, false, this.surfacePage >= pages - 1);
  }

  private drawHelp() {
    const t = translate(useStore.getState().lang);
    const rows = [
      [t('Trigger', 'トリガー'), t('Choose a menu button or projection', 'メニューや投影を指して選択')],
      [t('Grip + turn / move', 'グリップ＋手首回転／移動'), t('3D / 4D rotation; q mode uses both hands', '3D／4D回転・qモードでは両手回転')],
      [t('Left stick ← →', '左スティック 左右'), t('Previous / next projection', '前／次の投影を選択')],
      [t('Left stick ↑ ↓', '左スティック 上下'), t('Enlarge / shrink object', '物体を拡大／縮小')],
      [t('Right stick', '右スティック'), t('Rotate using the selected mode', '選択したモードで回転')],
      ['A / X', t('Auto-rotation / cycle rotation mode', '自動回転／回転モード切替')],
      ['B / Y', t('Show / hide menu', 'メニューを開く／閉じる')],
      [t('Left stick click', '左スティック押込'), t('Reset orientation and pause rotation', '向きをリセットして自動回転を停止')],
      [t('Right stick click', '右スティック押込'), t('Recenter stage in front of you', '物体とメニューを目の前に再配置')],
    ];
    rows.forEach(([key, desc], i) => {
      const y = 222 + i * 84;
      this.text(key, 40, y, 28, '#ffda9f');
      this.text(desc, 40, y + 36, 26);
    });
    this.text(t('No sticks? Use the ray menu. Touchpad click opens it.', 'スティックがない場合はメニューを使用。パッド押込で開閉。'), 40, 990, 24);
  }

  dispose() {
    for (const mesh of [this.panel, this.launcher]) {
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
    }
  }
}
