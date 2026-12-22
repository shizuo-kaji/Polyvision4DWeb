import { useMemo, useRef, useState } from 'react';
import { CATALOG, CATEGORY_LABELS, type Category, type ObjectDef } from '../geometry/catalog';
import { useStore } from '../state/store';
import { importFile, loadObject } from '../state/loader';
import { useT, useTr } from '../i18n';
import { Icon } from './icons';
import { DEMO_SCENES, applyDemo } from '../demos/demos';

const ORDER: Category[] = ['polytopes', 'manifolds', 'dynamics', 'data'];

export function Library() {
  const t = useT();
  const tr = useTr();
  const objectId = useStore((s) => s.objectId);
  const customName = useStore((s) => s.customName);
  const [query, setQuery] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (o: ObjectDef) => !q || [o.name.en, o.name.ja, o.description.en, o.description.ja].some((s) => s.toLowerCase().includes(q));
    return ORDER.map((c) => ({ c, items: CATALOG.filter((o) => o.category === c && match(o)) })).filter((g) => g.items.length);
  }, [query]);

  return (
    <aside className="panel library" aria-label={t('Object library', 'オブジェクト')}>
      <div className="panel-head">
        <h2>{t('Objects', 'オブジェクト')}</h2>
        <span className="count">{CATALOG.length}</span>
      </div>
      <div className="search">
        <input type="search" placeholder={t('Search…', '検索…')} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="panel-scroll">
        <button className="lib-demo-cta" onClick={() => applyDemo(0)}>
          <Icon name="sparkle" size={16} />
          <span>
            <strong>{t('Interactive 4D Demos', '4次元インタラクティブデモ')}</strong>
            <small>{t(`${DEMO_SCENES.length} curated visual stories →`, `${DEMO_SCENES.length}個の体験ストーリー →`)}</small>
          </span>
        </button>
        {groups.map(({ c, items }) => (
          <div key={c} className="lib-group">
            <h3>{tr(CATEGORY_LABELS[c])}</h3>
            <ul>
              {items.map((o) => {
                const active = !customName && o.id === objectId;
                return (
                  <li key={o.id}>
                    <button className={`lib-item ${active ? 'active' : ''}`} onClick={() => void loadObject(o.id)} title={tr(o.description)}>
                      <span className={`glyph cat-${o.category}`}>{o.glyph}</span>
                      <span className="lib-text">
                        <span className="lib-name">
                          {tr(o.name)}
                          {o.surface && <span className="surf-dot" title={t('Supports surface rendering', '面表示に対応')} />}
                        </span>
                        <span className="lib-desc">{tr(o.description)}</span>
                      </span>
                      {o.download && <span className="badge">{o.download}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <div className="lib-group">
          <h3>{t('Your data', 'あなたのデータ')}</h3>
          <button className={`import ${customName && customName !== 'lab-axes' ? 'active' : ''}`} onClick={() => fileInput.current?.click()}>
            <Icon name="upload" />
            <span>
              <strong>{customName && customName !== 'lab-axes' ? customName : t('Import point cloud', '点群を読み込む')}</strong>
              <small>{t('PLY (x y z w), CSV or drag & drop', 'PLY (x y z w)・CSV・ドラッグ＆ドロップ')}</small>
            </span>
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".ply,.csv,.txt,.p4b"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </aside>
  );
}
