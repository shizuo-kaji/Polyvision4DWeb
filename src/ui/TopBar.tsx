import { useEffect, useState } from 'react';
import { useStore, type AppMode } from '../state/store';
import { useLab, backToSetup, abortSession } from '../lab/session';
import { encodeShareState, loadObject } from '../state/loader';
import { engineRef } from '../render/engineRef';
import { Engine } from '../render/engine';
import { scene } from '../state/scene';
import { useT } from '../i18n';
import { IconButton, Segmented } from './controls';
import { Icon, Logo } from './icons';
import { applyDemo } from '../demos/demos';

export function TopBar() {
  const t = useT();
  const set = useStore((s) => s.set);
  const mode = useStore((s) => s.mode);
  const lang = useStore((s) => s.lang);
  const libraryOpen = useStore((s) => s.libraryOpen);
  const inspectorOpen = useStore((s) => s.inspectorOpen);
  const demoOpen = useStore((s) => s.demoOpen);
  const demoIndex = useStore((s) => s.demoIndex);
  const [vr, setVr] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    void Engine.xrSupported().then(setVr);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(id);
  }, [toast]);

  const switchMode = (m: AppMode) => {
    if (m === mode) return;
    if (m === 'explore') {
      const phase = useLab.getState().phase;
      if (phase !== 'setup' && phase !== 'finished') abortSession();
      backToSetup();
      scene.target = null;
      set({ mode: 'explore', visibility: 'all', libraryOpen: true });
      void loadObject(useStore.getState().objectId);
    } else {
      set({ mode: 'lab', spinning: false, libraryOpen: false, inspectorOpen: true, manip: 'rotate3d', mirror: false, colorMode: 'original' });
    }
  };

  const share = async () => {
    const url = location.href.split('#')[0] + encodeShareState();
    history.replaceState(null, '', url);
    try {
      await navigator.clipboard.writeText(url);
      setToast(t('Link copied to clipboard', 'リンクをコピーしました'));
    } catch {
      setToast(t('Link is in the address bar', 'アドレスバーにリンクを設定しました'));
    }
  };

  return (
    <header className="topbar">
      <div className="brand">
        {mode === 'explore' && (
          <IconButton icon="library" label={t('Objects', 'オブジェクト')} active={libraryOpen} onClick={() => set({ libraryOpen: !libraryOpen })} />
        )}
        <Logo />
        <h1>
          Polyvision<span className="sub">{t('4D through simultaneous projections', '同時投影で見る4次元')}</span>
        </h1>
      </div>
      <Segmented<AppMode>
        className="mode-switch"
        value={mode}
        onChange={switchMode}
        label="mode"
        options={[
          { value: 'explore', label: <><Icon name="cube" size={16} /> {t('Explore', '探索')}</> },
          { value: 'lab', label: <><Icon name="flask" size={16} /> {t('Lab', 'ラボ')}</> },
        ]}
      />
      <div className="actions">
        {mode === 'explore' && (
          <button
            className={`btn demo-trigger ${demoOpen ? 'active' : ''}`}
            onClick={() => (demoOpen ? set({ demoOpen: false }) : applyDemo(demoIndex))}
            title={t('Guided 4D demos (O)', '4次元ガイドデモ (O)')}
          >
            <Icon name="sparkle" size={15} /> {t('Demos', 'デモ')}
          </button>
        )}
        {mode === 'explore' && <IconButton icon="link" label={t('Copy share link', '共有リンクをコピー')} onClick={share} />}
        <IconButton icon="camera" label={t('Save screenshot', 'スクリーンショット')} kbd="K" onClick={() => engineRef.current?.screenshot()} />
        {vr && (
          <button className="btn vr" onClick={() => engineRef.current?.enterVR().catch((e) => setToast(String(e)))}>
            <Icon name="vr" /> {t('Enter VR', 'VR で見る')}
          </button>
        )}
        <button className="btn ghost lang" onClick={() => set({ lang: lang === 'ja' ? 'en' : 'ja' })} aria-label="language">
          <Icon name="globe" size={16} /> {lang === 'ja' ? 'EN' : '日本語'}
        </button>
        <IconButton icon="help" label={t('Help & shortcuts', 'ヘルプとショートカット')} kbd="?" onClick={() => set({ helpOpen: true })} />
        <IconButton icon="sliders" label={t('Inspector', 'インスペクタ')} active={inspectorOpen} onClick={() => set({ inspectorOpen: !inspectorOpen })} />
      </div>
      {toast && <div className="toast">{toast}</div>}
    </header>
  );
}
