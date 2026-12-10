export interface InputSnapshot {
  moveX: number; // -1..1 (A/D or Left/Right or Touch stick)
  moveZ: number; // -1..1 (W/S or Up/Down or Touch stick)
  sprint: boolean; // Shift
  jumpOrAction: boolean; // Space (edge/hold)
  jumpHeld: boolean; // Space held down (god mode: fly upwards)
  interactJustPressed: boolean; // E
  vehicleJustPressed: boolean; // F
  radioJustPressed: boolean; // R
  muteJustPressed: boolean; // M
  scrapbookJustPressed: boolean; // P
  pauseJustPressed: boolean; // Escape
  leafletJustPressed: boolean; // G
  chalkJustPressed: boolean; // C
  stoneJustPressed: boolean; // Q
  /** The secret god-mode code was just typed (see GOD_MODE_CODE). */
  godModeToggled: boolean;
  orbitDeltaX: number;
  orbitDeltaY: number;
}

export type TouchActionKind = 'interact' | 'vehicle' | 'chant' | 'sprint';

/**
 * Mr Williams' secret god mode: type these digits during play (on the number row or the
 * number pad, each within GOD_MODE_KEY_GAP_MS of the last). No digit key does anything
 * else in the game, so typing the code never mutes the sound, changes the radio, etc.
 */
export const GOD_MODE_CODE = '1357';
const GOD_MODE_KEY_GAP_MS = 1500;

const ORBIT_SENSITIVITY_X = 0.0055;
const ORBIT_SENSITIVITY_Y = 0.0042;
const MAX_ORBIT_DELTA_PER_FRAME = 0.35;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function isInteractiveButtonOrLink(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export class InputManager {
  private canvas: HTMLElement | null = null;
  private attached = false;

  private readonly keysHeld = new Set<string>();
  private touchAxisX = 0;
  private touchAxisZ = 0;
  private touchSprintLatched = false;

  // Single-frame edge triggers reset on poll()
  private jumpOrActionQueued = false;
  private interactQueued = false;
  private vehicleQueued = false;
  private radioQueued = false;
  private muteQueued = false;
  private scrapbookQueued = false;
  private pauseQueued = false;
  private leafletQueued = false;
  private chalkQueued = false;
  private stoneQueued = false;
  private godModeQueued = false;
  private codeTyped = '';
  private codeLastKeyAt = 0;

  // Mouse-drag orbit state
  private isDragging = false;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private orbitDeltaX = 0;
  private orbitDeltaY = 0;

  // Reusable snapshot object to minimize GC pressure
  private readonly snapshot: InputSnapshot = {
    moveX: 0,
    moveZ: 0,
    sprint: false,
    jumpOrAction: false,
    jumpHeld: false,
    interactJustPressed: false,
    vehicleJustPressed: false,
    radioJustPressed: false,
    muteJustPressed: false,
    scrapbookJustPressed: false,
    pauseJustPressed: false,
    leafletJustPressed: false,
    chalkJustPressed: false,
    stoneJustPressed: false,
    godModeToggled: false,
    orbitDeltaX: 0,
    orbitDeltaY: 0,
  };

  attach(canvas: HTMLElement): void {
    if (this.attached) {
      this.detach();
    }
    this.canvas = canvas;
    this.attached = true;

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.handleKeyDown, { passive: false });
      window.addEventListener('keyup', this.handleKeyUp);
      window.addEventListener('blur', this.handleWindowBlur);
      window.addEventListener('pointermove', this.handlePointerMove);
      window.addEventListener('pointerup', this.handlePointerUp);
      window.addEventListener('pointercancel', this.handlePointerUp);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    canvas.addEventListener('pointerdown', this.handlePointerDown);
  }

  setTouchAxis(x: number, z: number): void {
    const safeX = Number.isFinite(x) ? clamp(x, -1, 1) : 0;
    const safeZ = Number.isFinite(z) ? clamp(z, -1, 1) : 0;
    const mag = Math.hypot(safeX, safeZ);
    if (mag > 1) {
      this.touchAxisX = safeX / mag;
      this.touchAxisZ = safeZ / mag;
    } else {
      this.touchAxisX = safeX;
      this.touchAxisZ = safeZ;
    }
  }

  triggerTouchAction(action: TouchActionKind): void {
    switch (action) {
      case 'interact':
        this.interactQueued = true;
        break;
      case 'vehicle':
        this.vehicleQueued = true;
        break;
      case 'chant':
        this.jumpOrActionQueued = true;
        break;
      case 'sprint':
        this.touchSprintLatched = !this.touchSprintLatched;
        break;
    }
  }

  poll(): InputSnapshot {
    let kbX = 0;
    let kbZ = 0;

    if (this.isDirectionHeld('left')) kbX -= 1;
    if (this.isDirectionHeld('right')) kbX += 1;
    if (this.isDirectionHeld('forward')) kbZ += 1;
    if (this.isDirectionHeld('backward')) kbZ -= 1;

    let moveX = kbX !== 0 ? kbX : this.touchAxisX;
    let moveZ = kbZ !== 0 ? kbZ : this.touchAxisZ;

    // Combine gracefully if both keyboard and touch are non-zero
    if (kbX !== 0 && this.touchAxisX !== 0) {
      moveX = clamp(kbX + this.touchAxisX, -1, 1);
    }
    if (kbZ !== 0 && this.touchAxisZ !== 0) {
      moveZ = clamp(kbZ + this.touchAxisZ, -1, 1);
    }

    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    }

    this.snapshot.moveX = moveX;
    this.snapshot.moveZ = moveZ;
    this.snapshot.sprint = this.isDirectionHeld('sprint') || this.touchSprintLatched;
    this.snapshot.jumpOrAction = this.jumpOrActionQueued;
    this.snapshot.jumpHeld = this.keysHeld.has('Space');
    this.snapshot.interactJustPressed = this.interactQueued;
    this.snapshot.vehicleJustPressed = this.vehicleQueued;
    this.snapshot.radioJustPressed = this.radioQueued;
    this.snapshot.muteJustPressed = this.muteQueued;
    this.snapshot.scrapbookJustPressed = this.scrapbookQueued;
    this.snapshot.pauseJustPressed = this.pauseQueued;
    this.snapshot.leafletJustPressed = this.leafletQueued;
    this.snapshot.chalkJustPressed = this.chalkQueued;
    this.snapshot.stoneJustPressed = this.stoneQueued;
    this.snapshot.godModeToggled = this.godModeQueued;
    this.snapshot.orbitDeltaX = clamp(
      this.orbitDeltaX,
      -MAX_ORBIT_DELTA_PER_FRAME,
      MAX_ORBIT_DELTA_PER_FRAME,
    );
    this.snapshot.orbitDeltaY = clamp(
      this.orbitDeltaY,
      -MAX_ORBIT_DELTA_PER_FRAME,
      MAX_ORBIT_DELTA_PER_FRAME,
    );

    // Reset single-frame edge flags and orbit deltas
    this.jumpOrActionQueued = false;
    this.interactQueued = false;
    this.vehicleQueued = false;
    this.radioQueued = false;
    this.muteQueued = false;
    this.scrapbookQueued = false;
    this.pauseQueued = false;
    this.leafletQueued = false;
    this.chalkQueued = false;
    this.stoneQueued = false;
    this.godModeQueued = false;
    this.orbitDeltaX = 0;
    this.orbitDeltaY = 0;

    return this.snapshot;
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;

    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleKeyDown);
      window.removeEventListener('keyup', this.handleKeyUp);
      window.removeEventListener('blur', this.handleWindowBlur);
      window.removeEventListener('pointermove', this.handlePointerMove);
      window.removeEventListener('pointerup', this.handlePointerUp);
      window.removeEventListener('pointercancel', this.handlePointerUp);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
      this.canvas = null;
    }

    this.clearAllInputs();
  }

  private clearAllInputs(): void {
    this.keysHeld.clear();
    this.touchAxisX = 0;
    this.touchAxisZ = 0;
    this.touchSprintLatched = false;
    this.jumpOrActionQueued = false;
    this.interactQueued = false;
    this.vehicleQueued = false;
    this.radioQueued = false;
    this.muteQueued = false;
    this.scrapbookQueued = false;
    this.pauseQueued = false;
    this.leafletQueued = false;
    this.chalkQueued = false;
    this.stoneQueued = false;
    this.godModeQueued = false;
    this.codeTyped = '';
    this.isDragging = false;
    this.activePointerId = null;
    this.orbitDeltaX = 0;
    this.orbitDeltaY = 0;
  }

  private isDirectionHeld(dir: 'forward' | 'backward' | 'left' | 'right' | 'sprint'): boolean {
    switch (dir) {
      case 'forward':
        return (
          this.keysHeld.has('KeyW') ||
          this.keysHeld.has('ArrowUp') ||
          this.keysHeld.has('key:w') ||
          this.keysHeld.has('key:arrowup')
        );
      case 'backward':
        return (
          this.keysHeld.has('KeyS') ||
          this.keysHeld.has('ArrowDown') ||
          this.keysHeld.has('key:s') ||
          this.keysHeld.has('key:arrowdown')
        );
      case 'left':
        return (
          this.keysHeld.has('KeyA') ||
          this.keysHeld.has('ArrowLeft') ||
          this.keysHeld.has('key:a') ||
          this.keysHeld.has('key:arrowleft')
        );
      case 'right':
        return (
          this.keysHeld.has('KeyD') ||
          this.keysHeld.has('ArrowRight') ||
          this.keysHeld.has('key:d') ||
          this.keysHeld.has('key:arrowright')
        );
      case 'sprint':
        return (
          this.keysHeld.has('ShiftLeft') ||
          this.keysHeld.has('ShiftRight') ||
          this.keysHeld.has('key:shift')
        );
    }
  }

  private mapMovementToken(code: string, keyLower: string): string | null {
    if (code === 'KeyW' || code === 'ArrowUp') return code;
    if (keyLower === 'w' || keyLower === 'arrowup') return `key:${keyLower}`;
    if (code === 'KeyS' || code === 'ArrowDown') return code;
    if (keyLower === 's' || keyLower === 'arrowdown') return `key:${keyLower}`;
    if (code === 'KeyA' || code === 'ArrowLeft') return code;
    if (keyLower === 'a' || keyLower === 'arrowleft') return `key:${keyLower}`;
    if (code === 'KeyD' || code === 'ArrowRight') return code;
    if (keyLower === 'd' || keyLower === 'arrowright') return `key:${keyLower}`;
    if (code === 'ShiftLeft' || code === 'ShiftRight') return code;
    if (keyLower === 'shift') return 'key:shift';
    return null;
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    const keyLower = e.key ? e.key.toLowerCase() : '';

    // Always allow Escape even from focused controls
    if (code === 'Escape' || keyLower === 'escape') {
      if (!e.repeat) {
        this.pauseQueued = true;
      }
      return;
    }

    if (isEditableElement(e.target)) {
      return;
    }

    // Prevent page scrolling on Space and Arrow keys during gameplay
    if (
      code === 'Space' ||
      keyLower === ' ' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      if (!isInteractiveButtonOrLink(e.target) || e.target === this.canvas) {
        e.preventDefault();
      }
    }

    const moveToken = this.mapMovementToken(code, keyLower);
    if (moveToken !== null) {
      this.keysHeld.add(moveToken);
      return;
    }

    if (code === 'Space' || keyLower === ' ') {
      this.keysHeld.add('Space');
    }

    // Ignore OS key-repeat for single-frame edge actions (E06)
    if (e.repeat) {
      return;
    }

    const digit = /^(?:Digit|Numpad)([0-9])$/.exec(code)?.[1] ?? (/^[0-9]$/.test(keyLower) ? keyLower : null);
    if (digit !== null) {
      this.typeCodeDigit(digit);
      return;
    }

    if (code === 'Space' || keyLower === ' ') {
      this.jumpOrActionQueued = true;
    } else if (code === 'KeyE' || keyLower === 'e') {
      this.interactQueued = true;
    } else if (code === 'KeyF' || keyLower === 'f') {
      this.vehicleQueued = true;
    } else if (code === 'KeyR' || keyLower === 'r') {
      this.radioQueued = true;
    } else if (code === 'KeyM' || keyLower === 'm') {
      this.muteQueued = true;
    } else if (code === 'KeyP' || keyLower === 'p') {
      this.scrapbookQueued = true;
    } else if (code === 'KeyG' || keyLower === 'g') {
      this.leafletQueued = true;
    } else if (code === 'KeyC' || keyLower === 'c') {
      this.chalkQueued = true;
    } else if (code === 'KeyQ' || keyLower === 'q') {
      this.stoneQueued = true;
    }
  };

  private typeCodeDigit(digit: string): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.codeLastKeyAt > GOD_MODE_KEY_GAP_MS) this.codeTyped = '';
    this.codeLastKeyAt = now;
    this.codeTyped = (this.codeTyped + digit).slice(-GOD_MODE_CODE.length);
    if (this.codeTyped === GOD_MODE_CODE) {
      this.godModeQueued = true;
      this.codeTyped = '';
    }
  }

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    const keyLower = e.key ? e.key.toLowerCase() : '';
    if (code === 'Space' || keyLower === ' ') {
      this.keysHeld.delete('Space');
    }
    const moveToken = this.mapMovementToken(code, keyLower);
    if (moveToken !== null) {
      this.keysHeld.delete(moveToken);
    }
  };

  private readonly handleWindowBlur = (): void => {
    this.clearAllInputs();
  };

  private readonly handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      this.clearAllInputs();
    }
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    // Allow mouse primary-button drag to orbit the 3rd-person camera
    if (e.pointerType === 'mouse' && e.button !== 0) {
      return;
    }
    this.isDragging = true;
    this.activePointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.orbitDeltaX += dx * ORBIT_SENSITIVITY_X;
    this.orbitDeltaY += dy * ORBIT_SENSITIVITY_Y;
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.isDragging = false;
    this.activePointerId = null;
  };
}
