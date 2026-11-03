# Polyvision Web

Explore four-dimensional objects through **four simultaneous 3D projections** — in the browser, on a phone, or in VR.

**Live app: <https://shizuo-kaji.github.io/Polyvision4DWeb/>**

Polyvision Web is a ground-up web remake of **Polyvision**, a Unity VR application for manipulating 4D space through multiple
projections:

- Original project (Unity/VR): <https://github.com/romanesco/Polyvision_remake>
- Paper: Keigo Matsumoto, Nami Ogawa, Hiroyuki Inou, Shizuo Kaji, Yutaka Ishii, and Michitaka Hirose. 2019.
  *Polyvision: 4D Space Manipulation through Multiple Projections.* In SIGGRAPH Asia 2019 Emerging Technologies (SA '19), ACM, 36–37.
  <https://dl.acm.org/doi/10.1145/3355049.3360518>
- The surface-rendering feature is inspired by [Surface4D](https://github.com/romanesco/Surface4D).

The web version keeps the core idea and the mathematics of the original: the simultaneous XYZ / YZW / ZWX / WXY projections,
manipulating a 4D rotation in the frame of a chosen projection, and the perception experiments. The desktop and mobile interface
uses a web layout; immersive VR has its own controller-operated menu.

## Quick start

Requires Node.js 20.19+ or 22.12+ (see `.nvmrc`).

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (math, geometry, lab)
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/
```

## Deploying to GitHub Pages

The app is deployed at <https://shizuo-kaji.github.io/Polyvision4DWeb/> from
[shizuo-kaji/Polyvision4DWeb](https://github.com/shizuo-kaji/Polyvision4DWeb). The repository is set up for GitHub Pages:

- `.github/workflows/deploy.yml` installs dependencies, runs the tests, builds the site, and deploys `dist/` to GitHub Pages on every
  push to `main`. You can also start it by hand from the Actions tab (*workflow_dispatch*).
- `vite.config.ts` uses `base: './'`, so every asset and data URL is relative. The site works unchanged at
  `https://shizuo-kaji.github.io/Polyvision4DWeb/`, in a fork under a different name, on a custom domain, or on any other static
  host.
- `public/.nojekyll` turns off Jekyll processing on Pages.

One-time setup (for a new repository or a fork):

1. Push this project to a GitHub repository with `main` as the default branch.
2. In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
3. Push to `main`, or run the *Deploy to GitHub Pages* workflow. The URL appears in the workflow summary and under
   **Settings → Pages**.

GitHub Pages serves over HTTPS, which WebXR requires, so *Enter VR* works on the deployed site with a WebXR-capable headset browser.
The largest bundled file is `public/data/bifmeasure.p4b` (5.8 MB), well below the Pages limits.

## Features

### Explore

- 24 objects in four groups:
  - **Polytopes:** tesseract, 5-cell, 16-cell, 24-cell, duoprisms, coordinate axes.
  - **Surfaces and manifolds:** Clifford torus, Klein bottle, ℝP², Hopf fibration, 3-sphere, 4D Swiss roll.
  - **Complex dynamics:** the Mandelbrot set and the tricorn inside the biquadratic family, biquadratic a- and b-slices, the
    imaginary hypercube, and the 524k-point bifurcation measure.
  - **Datasets:** point clouds from the original project, bundled in `public/data/`.

  Every procedural object has live parameters.
- Import your own point cloud with the library button or by drag and drop. Supported formats:
  - PLY (ASCII or binary) with `x y z w` and optional colours.
  - CSV/TXT with 4 columns, plus 3 optional colour columns.
- Three layouts:
  - **Grid.**
  - **Focus:** one large view and three thumbnails.
  - **Stage:** the original VR arrangement, with XYZ left, YZW top, ZWX right and WXY bottom.
- Show all four projections, only the active one, or all but the active one. These are the original *projection types* 4, 1 and 3.
- Choose the coordinate sets: cyclic (XYZ·YZW·ZWX·WXY) or substitution (XYZ·WYZ·XWZ·XYW).
- Appearance options:
  - **Points / Surface / Surface + edges** for the tesseract, Klein bottle and Clifford torus, with adjustable surface opacity.
    Surface mode uses connected triangle meshes, double-sided shading and structural edges (a sparse grid for curved surfaces).
    The Klein bottle mesh closes both parameter seams, including the reflected half-period identification.
  - Orthographic or **4D perspective** projection.
  - Mirror image (w ↦ −w).
  - Colouring by the hidden coordinate.
  - Depth fog and additive glow.
- Auto-rotation with angular velocities for the six coordinate planes (xy, xz, xw, yz, yw, zw), with presets.
- A live readout of the rotation:
  - the rotation matrix,
  - the two rotation angles θ₁ and θ₂,
  - the isoclinic factors (left and right quaternions).
- Share links that store the object, its parameters, the orientation and the view settings. Also PNG screenshots and an
  English/Japanese interface.

Choose the rendering mode in **Inspector → Surface rendering**, or the **Surface** tab of the VR menu. Objects without a mesh
continue to use points; switching back to a supported object restores the chosen surface mode. Lab trials keep point rendering.
The tesseract surface shows its 24 square faces and 32 edges; its cell-selection and density controls apply to point mode.
Curved surfaces use the object's resolution setting. Point size, point-grid colouring and additive glow apply to point rendering.
Surface opacity 100% uses ordinary opaque depth testing; lower values use back/front passes for smooth transparency. Intersecting
transparent faces can still have blending-order artifacts, so the edge overlay is useful when inspecting their structure.


### Manipulate

Drag in any projection to rotate the object. The rotation is applied in that projection's frame, R ← PᵀAP·R, exactly as in the
original.

| Mode | Gesture | Original counterpart |
| --- | --- | --- |
| 3D | trackball rotation of the visible axes | *3D rotation* |
| 4D | dragging pulls the hidden axis toward the drag direction | *3D rotation + 4D rotation by translation* |
| qx / xq̄ | left / right isoclinic rotation | *quaternion action by two hands* |
| Axes | drag the tips of the four axes (principal vanishing points) | *PVP / PVP2* |

Other controls:

- Shift swaps between 3D and 4D rotation during a drag.
- Right-drag or Alt-drag orbits the camera.
- The mouse wheel or a pinch zooms.
- A short drag-and-release leaves some inertia.
- The original desktop keys still work: **E/D/S/F/W/R** rotate (hold **Shift** for 4D) and **Space** cycles the active projection.

Press **?** in the app for the full list of shortcuts.

### Lab

The Lab reproduces the perception experiments of the original project (`ExperimentTimekeeper`, `AxesRandomizer`, `ProblemList` and
`ExperimentResultLogger`).

Tasks:

| Task | Goal | Original method |
| --- | --- | --- |
| Length | find the axis with a different length | `OneDifferentLength` |
| Angle | find the axis that is not orthogonal to the others | `NonOrthogonalAxis` |
| Pair | find the only orthogonal pair of axes | `OrthogonalPair` |
| Align | rotate an object until it matches a target | — |

An Align trial counts as solved when ‖BᵀA − I‖² < 0.1 on two consecutive checks, 0.5 s apart.

Session options:

- Random seed: 42, 57, 91 (as in the original), or any other value.
- Time limit (default 120 s) and number of trials per set (default 10).
- Projection type 1, 3 or 4, or randomized per trial.
- Optionally stop the clock first and answer afterwards (*answer later*).
- Confidence and difficulty ratings (1–3), with correct/wrong feedback.
- The original generator parameters: length range and maximum angles.

You can also load a problem-list CSV in the original format; a sample is bundled as `public/data/problems-test.csv`. Each line has
the method, projection type, 4 lengths, 16 matrix entries (rows), 4 colour indices and 16 initial-rotation entries (rows). The
problems are then presented in random order.

Results download as a CSV with the **same 26 columns** as `ExperimentResultLogger`. Columns that only make sense in VR hold their
web equivalents (camera orbit and zoom).

### VR

If the browser supports WebXR (Quest Browser, or Chrome with a headset), *Enter VR* shows the four projections in the original stage
arrangement.

The floating menu opens when you enter VR. Point either controller's laser at a button and pull the trigger. Its five tabs offer
rotation controls, the full object library and its parameters, projection and appearance settings, surface rendering, and controller instructions.
The interface follows the app's English/Japanese language setting. A floating **Menu** button remains available when the panel is
hidden, so the menu is also usable on controllers without face buttons.

| Control | Action |
| --- | --- |
| Trigger | Select the pointed menu button or projection; pointing at empty space does nothing. |
| Grip (squeeze) + wrist rotation | Rotate the object in 3D. |
| Grip + hand movement | Rotate in 4D, where 1 m is a full turn toward the hidden axis. |
| Left stick ← / → | Previous / next active projection, once per tilt. |
| Left stick ↑ / ↓ | Enlarge / shrink the objects, keeping the stage and menu in place. |
| Right stick | Rotate in the mode selected in the menu: 3D, 4D, or isoclinic. |
| A (right lower face button) | Pause / resume auto-rotation. |
| X (left lower face button) | Cycle 3D → 4D → two-hand quaternion mode. |
| B / Y (upper face buttons) | Show / hide the menu. |
| Left stick click | Reset orientation and pause auto-rotation. |
| Right stick click | Reposition the stage and menu in front of your current head position. |

In isoclinic mode, gripping with the left and right hands applies left and right quaternion multiplication. Grip gestures retain
the combined 3D + 4D behavior in the other modes; the 3D / 4D choice controls the right stick. The menu also provides random
orientation, size reset, recentering, and **Exit VR**. Experiment-controlled settings stay locked during Lab sessions.

The face-button labels above use the Quest/Touch convention. Input uses the
[WebXR `xr-standard` mapping](https://www.w3.org/TR/webxr-gamepads-module-1/#xr-standard-gamepad-mapping), with a dead zone for stick
drift and edge detection for buttons. Touchpad-only controllers use their pad for stick functions and its click to toggle the menu.
Controllers with an unknown gamepad mapping can still use the laser menu and select/squeeze events.

## Project layout

```
src/
  math/        mat4, quaternion, seeded RNG, rotation4d (projections, manipulation, isoclinic decomposition, spin, PVP)
  geometry/    point-cloud builders, polytopes, surfaces, fractals, PLY/P4B loaders, the object catalog
  render/      Point and surface shaders (4D projection in the vertex shader), multi-viewport renderer, engine loop
  interaction/ pointer (mouse/touch/pen) and keyboard controllers
  xr/          WebXR stage and controller manipulation
  lab/         problem generator, session state machine, CSV log, sounds
  state/       zustand store (UI state), scene (per-frame rotation/cloud), loader (objects, import, share links)
  ui/          React components (top bar, library, inspector, lab panel, HUD, help)
public/data/   bundled point clouds (PLY and P4B) and a sample problem list
public/audio/  feedback sounds for the Lab
scripts/       convert-ply.mjs (PLY → compact P4B)
```

All data the app needs is in `public/`. `bifmeasure.p4b` holds 524,288 samples of the bifurcation measure, stored in a compact
quantized format (P4B: int16 coordinates and uint8 colours). Large 4D PLY files can be converted the same way:

```bash
npm run convert:ply -- input.ply public/data/output.p4b [maxPoints]
```

## From Unity to the web: design notes

- **Rendering.** The point-cloud shaders of [Pcx4D](https://github.com/romanesco/Pcx4D) (`Disk4D.cginc`, `Disk4D-Perspective.cginc`)
  became a single GLSL 3 point shader:
  - Points are stored as `vec4` and rotated by `P·R` in the vertex shader.
  - Each point is then either projected orthographically to 3D or divided by its distance to a 4D eye on the hidden axis.
  - One WebGL context draws all projections in scissored viewports, so half a million points in four views run at 60 fps.
- **Math.** `rotation4d.ts` ports the following from the original, and is covered by unit tests:
  - the permutation matrices;
  - the 4D-rotation-by-translation function (`CalcRotation4DByTranslation`);
  - the two-hand quaternion rotation;
  - the PVP rotation between vectors;
  - `AutoRotator`, as the matrix exponential of a bivector;
  - the random rotations of `RandomRotation.cs`.
- **UI.** World-space buttons were replaced by a Library → Viewport → Inspector layout, with a floating HUD for frequent actions.
  Explore and Lab are two modes of the same viewer.
- **Objects.** All objects from the original scenes are now generated in TypeScript: Klein bottle, ℝP², Mandelbrot and tricorn
  slices, biquadratic slices, imaginary hypercube, hypercube cells, 5-cell, Swiss roll, random dots and the PLY data. A few classics
  were added on top.

## Citation

If you use Polyvision in academic work, please cite the original paper:

```bibtex
@inproceedings{Matsumoto2019Polyvision,
  author    = {Matsumoto, Keigo and Ogawa, Nami and Inou, Hiroyuki and Kaji, Shizuo and Ishii, Yutaka and Hirose, Michitaka},
  title     = {Polyvision: 4D Space Manipulation through Multiple Projections},
  booktitle = {SIGGRAPH Asia 2019 Emerging Technologies},
  series    = {SA '19},
  pages     = {36--37},
  publisher = {ACM},
  year      = {2019},
  doi       = {10.1145/3355049.3360518},
  url       = {https://dl.acm.org/doi/10.1145/3355049.3360518}
}
```
