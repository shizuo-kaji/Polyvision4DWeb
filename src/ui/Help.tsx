import { useStore } from '../state/store';
import { useT } from '../i18n';
import { Kbd } from './controls';
import { Icon } from './icons';

export const ORIGINAL_URL = 'https://github.com/romanesco/Polyvision_remake';
export const PAPER_URL = 'https://dl.acm.org/doi/10.1145/3355049.3360518';
const SURFACE_URL = 'https://github.com/romanesco/Surface4D';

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
    [<Kbd>V</Kbd>, 'Cycle projection (Ortho / 4D Perspective / S³ Stereographic)', '投影方式の切替（平行 / 4D透視 / 立体射影）'],
    [<Kbd>P</Kbd>, 'Auto-rotation on / off', '自動回転の切替'],
    [<Kbd>N</Kbd>, 'Random orientation', 'ランダムな向き'],
    [<Kbd>0</Kbd>, 'Reset orientation', '向きをリセット'],
    [<Kbd>M</Kbd>, 'Mirror image', '鏡像'],
    [<Kbd>C</Kbd>, 'Switch coordinate sets', '座標の組を切替'],
    [<Kbd>H</Kbd>, 'Colour by hidden coordinate', '隠れた座標で色付け'],
    [<Kbd>A</Kbd>, '4D axes gizmo', '4次元軸ギズモ'],
    [<><Kbd>[</Kbd> <Kbd>]</Kbd></>, 'Point size', '点の大きさ'],
    [<Kbd>G</Kbd>, 'Additive glow', 'グロー'],
    [<Kbd>B</Kbd>, 'Cycle surface mode (Points / Surface + edges / Surface)', '面表示の切替（点群 / 面＋辺 / 面）'],
    [<Kbd>X</Kbd>, 'Cycle 4D cross-section (Off / Ghost / Clip / Exact Section)', '4次元断面スライスの切替（オフ / ゴースト / 帯のみ / 厳密断面）'],
    [<Kbd>O</Kbd>, 'Show / hide Guided 4D Demos', '4次元ガイドデモの表示 / 非表示'],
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
            <h3>{t('Surface rendering', '面の表示')}</h3>
            <p className="muted small">
              {t(
                'Fifteen objects — all six regular polytopes (with exact tetrahedral cross-section caps), duoprism, Klein bottle, Clifford torus, ℝP², linked S²∪S¹, Riemann surfaces, trefoil knots, spun trefoil, and Fermat curves — support Points, Surface and Surface + edges (press B).',
                '正多胞体6種（厳密な四面体断面キャップ対応）・デュオプリズム・クラインの壺・クリフォードトーラス・ℝP²・球面と円環の絡み目・リーマン面・三葉結び目・回転三葉結び目・フェルマー曲線の計15オブジェクトが面表示に対応しています（B キーで切替）。',
              )}
            </p>
            <h3>{t('4D Cross-Section Slicing & Demos', '4次元断面スライスとガイドデモ')}</h3>
            <p className="muted small">
              {t(
                'Press X to cut any object with a 3D hyperplane in Ghost, Clip, or Exact Section mode (lit Marching Tetrahedra caps on polytopes, exact contour curves on surfaces). Hover any vertex to trigger Linked Brushing across all 4 projections. Press O for 12 interactive stories.',
                'X キーで「ゴースト / 帯のみ / 厳密断面」を切り替えられます（多胞体は GPU Marching Tetrahedra のソリッド断面キャップ、曲面は厳密な断面曲線）。頂点にホバーすると全4投影で同じ4次元点が連動表示されます。O キーで12個のガイドデモを開けます。',
              )}
            </p>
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
            <h3>{t('VR controllers', 'VR コントローラー')}</h3>
            <p className="muted small">
              {t(
                'Point and pull the trigger to choose a menu button or projection. Grip and turn for 3D rotation, or move your hand for 4D rotation. The VR menu includes the object library, display settings and a full control guide.',
                'レーザーで指してトリガーを引くと、メニューや投影を選べます。グリップを握り、手首を回すと3D回転、手を移動すると4D回転です。VRメニューには物体ライブラリ・表示設定・詳しい操作説明があります。',
              )}
            </p>
            <table className="keys">
              <tbody>
                <tr><td>{t('Left stick', '左スティック')}</td><td>{t('← → projection / ↑ ↓ size', '左右で投影切替・上下で拡大縮小')}</td></tr>
                <tr><td>{t('Right stick', '右スティック')}</td><td>{t('Rotate in the chosen mode', '選択したモードで回転')}</td></tr>
                <tr><td>A / X</td><td>{t('Auto-rotation / rotation mode', '自動回転／回転モード切替')}</td></tr>
                <tr><td>B / Y</td><td>{t('Open / close VR menu', 'VRメニュー開閉')}</td></tr>
                <tr><td>{t('Stick click L / R', 'スティック押込 左／右')}</td><td>{t('Reset orientation / recenter stage', '向きをリセット／目の前に再配置')}</td></tr>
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
          <br />
          {t('Surface rendering inspired by ', '面描画の参考: ')}
          <a href={SURFACE_URL} target="_blank" rel="noreferrer">Surface4D</a>
          {' · © 2019 romanesco · '}
          <a href={`${SURFACE_URL}/blob/master/LICENSE`} target="_blank" rel="noreferrer">MIT License</a>
        </p>
      </div>
    </div>
  );
}
