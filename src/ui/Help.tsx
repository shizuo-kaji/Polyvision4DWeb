import { useStore } from '../state/store';
import { useT } from '../i18n';
import { Kbd } from './controls';
import { Icon } from './icons';

export const ORIGINAL_URL = 'https://github.com/romanesco/Polyvision_remake';
export const PAPER_URL = 'https://dl.acm.org/doi/10.1145/3355049.3360518';

export function Help() {
  const t = useT();
  const open = useStore((s) => s.helpOpen);
  const set = useStore((s) => s.set);
  if (!open) return null;
  const rows: [React.ReactNode, string, string][] = [
    [<>{t('Drag', 'ドラッグ')}</>, 'Rotate in the active projection (mode-dependent)', 'アクティブな投影の中で回転（モードによる）'],
    [<><Kbd>Shift</Kbd> + {t('drag', 'ドラッグ')}</>, 'Swap 3D ↔ 4D rotation', '3D ↔ 4D 回転を入れ替え'],
    [<>{t('Right-drag', '右ドラッグ')} / <Kbd>Alt</Kbd> + {t('drag', 'ドラッグ')}</>, 'Orbit the 3D camera', '3D カメラを周回'],
    [<>{t('Wheel', 'ホイール')} / {t('pinch', 'ピンチ')}</>, 'Zoom', 'ズーム'],
    [<>{t('Double-click', 'ダブルクリック')}</>, 'Focus a projection', '投影をフォーカス'],
    [<><Kbd>E</Kbd><Kbd>D</Kbd><Kbd>S</Kbd><Kbd>F</Kbd><Kbd>W</Kbd><Kbd>R</Kbd></>, 'Rotate with keys (as in the original); hold Shift for 4D', 'キーで回転（オリジナルと同じ）。Shift で 4D'],
    [<><Kbd>Space</Kbd> / <Kbd>1</Kbd>–<Kbd>4</Kbd></>, 'Next / choose active projection', '次の投影 / 投影を選ぶ'],
    [<Kbd>T</Kbd>, 'Cycle manipulation mode', '操作モードを切替'],
    [<Kbd>L</Kbd>, 'Cycle layout (grid, focus, stage)', 'レイアウト切替（グリッド・フォーカス・ステージ）'],
    [<Kbd>V</Kbd>, '4D perspective on / off', '4次元透視投影の切替'],
    [<Kbd>P</Kbd>, 'Auto-rotation on / off', '自動回転の切替'],
    [<Kbd>N</Kbd>, 'Random orientation', 'ランダムな向き'],
    [<Kbd>0</Kbd>, 'Reset orientation', '向きをリセット'],
    [<Kbd>M</Kbd>, 'Mirror image', '鏡像'],
    [<Kbd>C</Kbd>, 'Switch coordinate sets', '座標の組を切替'],
    [<Kbd>H</Kbd>, 'Colour by hidden coordinate', '隠れた座標で色付け'],
    [<Kbd>A</Kbd>, '4D axes gizmo', '4次元軸ギズモ'],
    [<><Kbd>[</Kbd> <Kbd>]</Kbd></>, 'Point size', '点の大きさ'],
    [<Kbd>G</Kbd>, 'Additive glow', 'グロー'],
    [<Kbd>K</Kbd>, 'Screenshot', 'スクリーンショット'],
  ];
  return (
    <div className="modal-backdrop" onClick={() => set({ helpOpen: false })}>
      <div className="modal" role="dialog" aria-modal aria-label={t('Help', 'ヘルプ')} onClick={(e) => e.stopPropagation()}>
        <button className="modal-close icon-only" onClick={() => set({ helpOpen: false })} aria-label={t('Close', '閉じる')}>
          <Icon name="x" />
        </button>
        <h2>{t('Seeing in four dimensions', '4次元を見る')}</h2>
        <p className="lead">
          {t(
            'A 4D object cannot be shown at once, but each of its four 3D “shadows” can. Polyvision drops one coordinate at a time — XYZ, YZW, ZWX, WXY — and shows all four projections together. Rotating the object in one view moves it in all of them; with practice, the views fuse into a sense of the 4D shape.',
            '4次元の物体を一度に見ることはできないが、4つの3次元の「影」なら見られる。Polyvision は座標を1つずつ落とした XYZ・YZW・ZWX・WXY の4つの投影を同時に表示する。1つの投影で物体を回すと、すべての投影が連動して動く。慣れるにつれて、4つの像が4次元の形の感覚へとまとまっていく。',
          )}
        </p>
        <div className="help-grid">
          <div>
            <h3>{t('Manipulation modes', '操作モード')}</h3>
            <ul className="help-modes">
              <li><strong>3D</strong> — {t('trackball rotation of the three visible axes; the hidden axis stays fixed.', '見えている3軸のトラックボール回転。隠れた軸は動かない。')}</li>
              <li><strong>4D</strong> — {t('dragging pulls the hidden axis into view in the drag direction (the original “4D by translation”).', 'ドラッグした方向に隠れた軸を引き出す（オリジナルの「並進による4D回転」）。')}</li>
              <li><strong>qx / xq̄</strong> — {t('left and right isoclinic rotations: SO(4) = (S³ × S³)/±1, the two-handed quaternion mode.', '左・右等傾回転。SO(4) = (S³ × S³)/±1 による両手クォータニオン操作。')}</li>
              <li><strong><Icon name="hand" size={14} /></strong> — {t('grab the tip of any 4D axis and move it — its depth in the hidden direction is kept on the unit sphere (principal vanishing points).', '4次元の軸の先端をつかんで動かす。隠れた方向の成分は単位球面上に保たれる（主消失点）。')}</li>
            </ul>
            <h3>{t('Lab', 'ラボ')}</h3>
            <p className="muted small">
              {t(
                'The Lab reproduces the perception experiments of the original: find the axis with a different length or angle, the orthogonal pair, or align an object with a target. Seeds 42, 57, 91 give the original problem sequences; results download as CSV.',
                'ラボではオリジナル版の知覚実験を再現する：長さや角度が異なる軸、直交するペアを見つける課題、ターゲットに向きを合わせる課題。シード 42・57・91 で元と同じ問題列になり、結果は CSV で保存できる。',
              )}
            </p>
          </div>
          <div>
            <h3>{t('Controls', '操作方法')}</h3>
            <table className="keys">
              <tbody>
                {rows.map(([k, en, ja], i) => (
                  <tr key={i}>
                    <td>{k}</td>
                    <td>{t(en, ja)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p className="muted small foot">
          {t('A web remake of ', 'オリジナル: ')}
          <a href={ORIGINAL_URL} target="_blank" rel="noreferrer">Polyvision (Unity/VR)</a>
          {t(' — see the paper ', ' ・ 論文: ')}
          <a href={PAPER_URL} target="_blank" rel="noreferrer">
            Polyvision: 4D Space Manipulation through Multiple Projections
          </a>
          {t(' (SIGGRAPH Asia 2019 Emerging Technologies).', '（SIGGRAPH Asia 2019 Emerging Technologies）')}
        </p>
      </div>
    </div>
  );
}
