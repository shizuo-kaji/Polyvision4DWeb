/** WebXR xr-standard slots; never use navigator.getGamepads() for XR input. */
export const XR_BUTTON = { touchpad: 2, stick: 3, primary: 4, secondary: 5 } as const;

export interface XRInputState {
  x: number;
  y: number;
  projectionStep: number;
  primary: boolean;
  menu: boolean;
  stick: boolean;
}

/** Cache values, since XRInputSource.gamepad is a live object updated in place. */
export class XRInput {
  private held: boolean[] = [];
  private direction = 0;

  reset() {
    this.held = [];
    this.direction = 0;
  }

  read(gamepad: Gamepad | undefined | null): XRInputState {
    const state: XRInputState = { x: 0, y: 0, projectionStep: 0, primary: false, menu: false, stick: false };
    // Unknown mappings still have the standard WebXR select/squeeze events and the ray menu.
    if (!gamepad || (gamepad.mapping as string) !== 'xr-standard') {
      this.reset();
      return state;
    }
    const pressed = gamepad.buttons.map((b) => b.pressed);
    const down = (i: number) => !!pressed[i] && !this.held[i];
    state.primary = down(XR_BUTTON.primary);
    state.menu = down(XR_BUTTON.secondary);
    state.stick = down(XR_BUTTON.stick);
    // Devices without a thumbstick can use their primary touchpad instead.
    const offset = gamepad.axes.length >= 4 ? 2 : 0;
    const axis = (v: number) => {
      if (!Number.isFinite(v)) return 0;
      const n = Math.max(-1, Math.min(1, v));
      return Math.abs(n) <= 0.18 ? 0 : Math.sign(n) * Math.min(1, (Math.abs(n) - 0.18) / 0.82);
    };
    state.x = axis(gamepad.axes[offset] ?? 0);
    state.y = axis(gamepad.axes[offset + 1] ?? 0);
    if (gamepad.axes.length < 4) state.menu ||= down(XR_BUTTON.touchpad);
    // One step per tilt, with hysteresis. Holding the stick cannot race through projections.
    const direction = Math.abs(state.x) < Math.abs(state.y) ? 0 : state.x > 0.6 ? 1 : state.x < -0.6 ? -1 : 0;
    if (direction && direction !== this.direction) {
      state.projectionStep = direction;
      this.direction = direction;
    } else if (Math.abs(state.x) < 0.3) {
      this.direction = 0;
    }
    this.held = pressed;
    return state;
  }
}
