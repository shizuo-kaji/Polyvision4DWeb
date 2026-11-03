import { useEffect, useRef, useState } from 'react';
import { Engine } from '../render/engine';
import { engineRef } from '../render/engineRef';
import { useStore } from '../state/store';
import { importFile } from '../state/loader';
import { useT } from '../i18n';
import { Icon } from './icons';

export function Viewport() {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const load = useStore((s) => s.load);
  const mode = useStore((s) => s.mode);
  const t = useT();

  useEffect(() => {
    if (!host.current || !canvas.current || !overlay.current) return;
    let engine: Engine;
    try {
      engine = new Engine(host.current, canvas.current, overlay.current);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (mode === 'lab') return;
    const f = e.dataTransfer.files?.[0];
    if (f) void importFile(f);
  };

  return (
    <div
      className={`viewport ${dragOver ? 'drag-over' : ''}`}
      ref={host}
      onDragOver={(e) => {
        if (mode === 'lab') return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
      <canvas ref={canvas} className="gl" />
      <canvas ref={overlay} className="overlay" />
      {load.status === 'loading' && (
        <div className="loading">
          <div className="spinner" />
          <span>{t('Generating…', '生成中…')}</span>
        </div>
      )}
      {load.status === 'error' && (
        <div className="toast error">
          {t('Could not load the object', 'オブジェクトを読み込めませんでした')}: {load.error}
        </div>
      )}
      {error && (
        <div className="fatal">
          <h2>{t('WebGL is not available', 'WebGL が利用できません')}</h2>
          <p>{error}</p>
        </div>
      )}
      {dragOver && (
        <div className="drop-hint">
          <Icon name="upload" size={32} />
          <span>{t('Drop a .ply / .csv point cloud with 4 coordinates', '4次元座標をもつ .ply / .csv 点群をドロップ')}</span>
        </div>
      )}
    </div>
  );
}
