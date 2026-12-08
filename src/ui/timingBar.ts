export interface TimingBarResult {
  success: boolean;
  accuracy: number;
}

export class TimingBarOverlay {
  private readonly root: HTMLDivElement;
  private readonly titleEl: HTMLDivElement;
  private readonly needleEl: HTMLDivElement;
  private readonly hintEl: HTMLDivElement;
  private readonly strikeBtn: HTMLButtonElement;

  private active = false;
  private phase = 0;
  private pos = 0.5; // 0..1 along bar
  private speed = 1.45; // cycles/sec half-wave speed
  private zoneMin = 0.33;
  private zoneMax = 0.67;
  private onComplete: ((result: TimingBarResult) => void) | null = null;
  private onCancel: (() => void) | null = null;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'dnw-timing-overlay';
    this.root.setAttribute('data-testid', 'timing-bar-overlay');
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Action Timing Challenge');
    this.root.hidden = true;

    const card = document.createElement('div');
    card.className = 'dnw-timing-card';

    this.titleEl = document.createElement('div');
    this.titleEl.className = 'dnw-timing-title';
    this.titleEl.textContent = 'Steady Hands!';

    const track = document.createElement('div');
    track.className = 'dnw-timing-track';

    const zone = document.createElement('div');
    zone.className = 'dnw-timing-zone';
    zone.style.left = `${this.zoneMin * 100}%`;
    zone.style.width = `${(this.zoneMax - this.zoneMin) * 100}%`;

    this.needleEl = document.createElement('div');
    this.needleEl.className = 'dnw-timing-needle';
    this.needleEl.style.left = '50%';

    track.append(zone, this.needleEl);

    this.hintEl = document.createElement('div');
    this.hintEl.className = 'dnw-timing-hint';
    this.hintEl.textContent = 'Press [Space] or [E] when the brass needle hits the green zone!';

    const actions = document.createElement('div');
    actions.className = 'dnw-timing-actions';

    this.strikeBtn = document.createElement('button');
    this.strikeBtn.type = 'button';
    this.strikeBtn.className = 'dnw-btn dnw-btn--primary';
    this.strikeBtn.setAttribute('data-testid', 'btn-timing-strike');
    this.strikeBtn.textContent = 'Act Now! [Space]';
    this.strikeBtn.addEventListener('click', () => {
      this.triggerStrike();
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'dnw-btn dnw-btn--secondary';
    cancelBtn.textContent = 'Cancel [Esc]';
    cancelBtn.addEventListener('click', () => {
      this.cancel();
    });

    actions.append(this.strikeBtn, cancelBtn);
    card.append(this.titleEl, track, this.hintEl, actions);
    this.root.appendChild(card);
    container.appendChild(this.root);
  }

  isOpen(): boolean {
    return this.active;
  }

  open(
    label: string,
    onComplete: (result: TimingBarResult) => void,
    onCancel?: () => void,
  ): void {
    this.active = true;
    this.phase = 0.25;
    this.pos = 0.5;
    this.titleEl.textContent = label;
    this.hintEl.textContent = 'Press [Space] or [E] when the brass needle hits the green zone!';
    this.onComplete = onComplete;
    this.onCancel = onCancel ?? null;
    this.root.hidden = false;
    this.needleEl.style.left = '50%';
  }

  update(dt: number): void {
    if (!this.active) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    this.phase += safeDt * this.speed * Math.PI;
    // Smooth cosine oscillation across [0.04, 0.96]
    this.pos = 0.5 + Math.sin(this.phase) * 0.46;
    this.needleEl.style.left = `${(this.pos * 100).toFixed(2)}%`;
  }

  triggerStrike(): void {
    if (!this.active) return;
    const inZone = this.pos >= this.zoneMin && this.pos <= this.zoneMax;
    const distFromCenter = Math.abs(this.pos - 0.5);
    const accuracy = Math.max(0, 1 - distFromCenter * 2);

    if (inZone) {
      const cb = this.onComplete;
      this.close();
      cb?.({ success: true, accuracy });
    } else {
      // Gentle encouraging retry hint (zero frustration for P7 learners!)
      this.hintEl.textContent = 'Almost! Wait for the brass needle to enter the green zone and press [Space]!';
    }
  }

  cancel(): void {
    if (!this.active) return;
    const cb = this.onCancel;
    this.close();
    cb?.();
  }

  close(): void {
    this.active = false;
    this.root.hidden = true;
    this.onComplete = null;
    this.onCancel = null;
  }

  dispose(): void {
    this.close();
    this.root.remove();
  }
}
