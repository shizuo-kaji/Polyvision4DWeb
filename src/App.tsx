import { useEffect } from 'react';
import { useStore } from './state/store';
import { decodeShareState, loadObject } from './state/loader';
import { TopBar } from './ui/TopBar';
import { Library } from './ui/Library';
import { Inspector } from './ui/Inspector';
import { LabPanel, useLabKeys } from './ui/LabPanel';
import { Viewport } from './ui/Viewport';
import { Hud } from './ui/Hud';
import { Help } from './ui/Help';
import { LabOverlay } from './ui/LabOverlay';
import { DemoBar } from './ui/DemoBar';
import { applyDemo, applyDemoById } from './demos/demos';

export function App() {
  const mode = useStore((s) => s.mode);
  const libraryOpen = useStore((s) => s.libraryOpen);
  const inspectorOpen = useStore((s) => s.inspectorOpen);
  const lang = useStore((s) => s.lang);
  useLabKeys();

  useEffect(() => {
    const demoMatch = location.hash.match(/#demo=([a-z0-9-]+)/);
    if (demoMatch && applyDemoById(demoMatch[1])) return;
    if (!decodeShareState(location.hash)) {
      if (!localStorage.getItem('polyvision:seen-tour')) {
        localStorage.setItem('polyvision:seen-tour', '1');
        applyDemo(0);
      } else {
        void loadObject(useStore.getState().objectId);
      }
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const showLibrary = mode === 'explore' && libraryOpen;
  return (
    <div className={`app mode-${mode} ${showLibrary ? 'with-library' : ''} ${inspectorOpen ? 'with-inspector' : ''}`}>
      <TopBar />
      <main className="workspace">
        {showLibrary && <Library />}
        <div className="stage">
          <Viewport />
          <DemoBar />
          {mode === 'lab' && <LabOverlay />}
          <Hud />
        </div>
        {inspectorOpen && (mode === 'lab' ? <LabPanel /> : <Inspector />)}
      </main>
      <Help />
    </div>
  );
}
