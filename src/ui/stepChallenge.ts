import type { SfxName } from '../types/game';
import type {
  AimChallenge,
  PersuadeChallenge,
  RopeChallenge,
  SloganChallenge,
  SneakChallenge,
  SortChallenge,
  StepChallengeSpec,
} from '../data/stepChallenges';

/**
 * v2.2 Step Challenge overlay — friendly mini-games that replace plain "press E" steps.
 * There is no way to fail: a mistake gives a gentle hint and the pupil tries again.
 * Keyboard: [Space]/[E] act, [1]/[2]/[3] choose, letters type slogans, [Esc] steps back.
 */

export interface StepChallengeCallbacks {
  onSfx(name: SfxName): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function shuffled<T>(items: readonly T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

type Phase = 'play' | 'done';

export class StepChallengeOverlay {
  private readonly root: HTMLDivElement;
  private readonly card: HTMLDivElement;
  private readonly titleEl: HTMLDivElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly feedbackEl: HTMLDivElement;
  private readonly actionsEl: HTMLDivElement;
  private readonly callbacks: StepChallengeCallbacks;

  private spec: StepChallengeSpec | null = null;
  private onComplete: (() => void) | null = null;
  private onCancel: (() => void) | null = null;
  private phase: Phase = 'play';
  private doneTimer = 0;
  private time = 0;

  // Per-kind state
  private sortQueue: { text: string; bin: 0 | 1; fact: string }[] = [];
  private sortDone = 0;
  private sortTotal = 0;
  private sloganIndex = 0;
  private sloganBoxes: HTMLSpanElement[] = [];
  private pulls = 0;
  private glowTimer = 0;
  private glowOn = false;
  private sneakPosted = 0;
  private sneakState: 'watching' | 'turning' | 'away' = 'watching';
  private sneakTimer = 1.2;
  private aimPos = 0;
  private aimDir = 1;
  private aimOccupied: boolean[] = [];
  private aimHits = 0;
  private hintCooldown = 0;

  // Dynamic element refs
  private meterFill: HTMLDivElement | null = null;
  private pulleyEl: HTMLDivElement | null = null;
  private constableEl: HTMLDivElement | null = null;
  private aimMarker: HTMLDivElement | null = null;
  private aimWindows: HTMLDivElement[] = [];
  private sortCardEl: HTMLDivElement | null = null;
  private sortCountEl: HTMLDivElement | null = null;
  private actButton: HTMLButtonElement | null = null;
  private continueBtn: HTMLButtonElement | null = null;

  private readonly keyHandler = (e: KeyboardEvent): void => this.handleKey(e);

  constructor(container: HTMLElement, callbacks: StepChallengeCallbacks) {
    this.callbacks = callbacks;
    this.root = el('div', 'dnw-challenge-overlay');
    this.root.setAttribute('data-testid', 'step-challenge-overlay');
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.hidden = true;

    this.card = el('div', 'dnw-challenge-card');
    this.titleEl = el('div', 'dnw-challenge-title');
    this.bodyEl = el('div', 'dnw-challenge-body');
    this.feedbackEl = el('div', 'dnw-challenge-feedback');
    this.feedbackEl.setAttribute('aria-live', 'polite');
    this.actionsEl = el('div', 'dnw-challenge-actions');
    this.card.append(this.titleEl, this.bodyEl, this.feedbackEl, this.actionsEl);
    this.root.appendChild(this.card);
    container.appendChild(this.root);
  }

  isOpen(): boolean {
    return this.spec !== null;
  }

  getKind(): StepChallengeSpec['kind'] | null {
    return this.spec?.kind ?? null;
  }

  open(spec: StepChallengeSpec, onComplete: () => void, onCancel?: () => void): void {
    this.close();
    this.spec = spec;
    this.onComplete = onComplete;
    this.onCancel = onCancel ?? null;
    this.phase = 'play';
    this.doneTimer = 0;
    this.time = 0;
    this.hintCooldown = 0;
    this.bodyEl.innerHTML = '';
    this.actionsEl.innerHTML = '';
    this.feedbackEl.textContent = '';
    this.feedbackEl.className = 'dnw-challenge-feedback';
    this.meterFill = null;
    this.pulleyEl = null;
    this.constableEl = null;
    this.aimMarker = null;
    this.aimWindows = [];
    this.sortCardEl = null;
    this.sortCountEl = null;
    this.actButton = null;
    this.continueBtn = null;
    this.card.classList.remove('is-success');
    this.card.dataset.kind = spec.kind;
    this.titleEl.textContent = spec.title;

    switch (spec.kind) {
      case 'persuade':
        this.buildPersuade(spec);
        break;
      case 'slogan':
        this.buildSlogan(spec);
        break;
      case 'sneak':
        this.buildSneak(spec);
        break;
      case 'rope':
        this.buildRope(spec);
        break;
      case 'aim':
        this.buildAim(spec);
        break;
      case 'sort':
        this.buildSort(spec);
        break;
    }

    const cancel = el('button', 'dnw-btn dnw-btn--secondary', 'Step back [Esc]');
    cancel.type = 'button';
    cancel.setAttribute('data-testid', 'btn-challenge-cancel');
    cancel.addEventListener('click', () => this.cancel());
    this.actionsEl.appendChild(cancel);

    document.addEventListener('keydown', this.keyHandler, true);
    document.body.classList.add('dnw-challenge-open');
    this.root.hidden = false;
    this.callbacks.onSfx('page_turn');
  }

  close(): void {
    document.removeEventListener('keydown', this.keyHandler, true);
    document.body.classList.remove('dnw-challenge-open');
    this.spec = null;
    this.onComplete = null;
    this.onCancel = null;
    this.root.hidden = true;
  }

  cancel(): void {
    if (!this.spec) return;
    const cb = this.onCancel;
    this.close();
    cb?.();
  }

  /** [Space] / [E] from the game loop. */
  handleActionKey(): void {
    if (!this.spec) return;
    if (this.phase === 'done') {
      this.finish();
      return;
    }
    switch (this.spec.kind) {
      case 'rope':
        this.tryPull();
        break;
      case 'sneak':
        this.tryPost();
        break;
      case 'aim':
        this.tryThrow();
        break;
      default:
        break;
    }
  }

  update(dt: number): void {
    if (!this.spec) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    this.time += safeDt;
    if (this.hintCooldown > 0) this.hintCooldown = Math.max(0, this.hintCooldown - safeDt);

    if (this.phase === 'done') {
      this.doneTimer -= safeDt;
      if (this.doneTimer <= 0 && this.spec.kind !== 'persuade' && this.spec.kind !== 'sort') {
        this.finish();
      }
      return;
    }

    if (this.spec.kind === 'rope') {
      // Pulley glows for 0.55s out of every 1.25s
      this.glowTimer += safeDt;
      const cycle = this.glowTimer % 1.25;
      const on = cycle > 0.7;
      if (on !== this.glowOn) {
        this.glowOn = on;
        this.pulleyEl?.classList.toggle('is-glowing', on);
      }
    } else if (this.spec.kind === 'sneak') {
      this.sneakTimer -= safeDt;
      if (this.sneakTimer <= 0) {
        if (this.sneakState === 'watching') {
          this.sneakState = 'away';
          this.sneakTimer = 1.7 + Math.random() * 0.8;
        } else if (this.sneakState === 'away') {
          this.sneakState = 'turning';
          this.sneakTimer = 0.45;
        } else {
          this.sneakState = 'watching';
          this.sneakTimer = 1.1 + Math.random() * 0.9;
        }
        this.renderConstable();
      }
    } else if (this.spec.kind === 'aim') {
      this.aimPos += this.aimDir * safeDt * 0.42;
      if (this.aimPos > 1) {
        this.aimPos = 1;
        this.aimDir = -1;
      } else if (this.aimPos < 0) {
        this.aimPos = 0;
        this.aimDir = 1;
      }
      if (this.aimMarker) this.aimMarker.style.left = `${4 + this.aimPos * 92}%`;
      const idx = this.aimWindowIndex();
      for (let i = 0; i < this.aimWindows.length; i += 1) {
        this.aimWindows[i].classList.toggle('is-targeted', i === idx);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Persuade: choose the most convincing argument
  // ---------------------------------------------------------------------------

  private buildPersuade(spec: PersuadeChallenge): void {
    const scene = el('div', 'dnw-persuade');
    const who = el('div', 'dnw-persuade-speaker', spec.speaker);
    const bubble = el('div', 'dnw-persuade-bubble', spec.objection);
    scene.append(who, bubble);
    const intro = el('div', 'dnw-challenge-hint', 'Choose the argument most likely to win them over. Press 1, 2 or 3.');
    const list = el('div', 'dnw-persuade-options');
    spec.options.forEach((opt, i) => {
      const btn = el('button', 'dnw-persuade-option');
      btn.type = 'button';
      btn.setAttribute('data-testid', `challenge-option-${i + 1}`);
      const num = el('span', 'dnw-persuade-num', String(i + 1));
      const txt = el('span', '', opt.text);
      btn.append(num, txt);
      btn.addEventListener('click', () => this.choosePersuade(i));
      list.appendChild(btn);
    });
    this.bodyEl.append(scene, intro, list);
  }

  private choosePersuade(index: number): void {
    const spec = this.spec;
    if (!spec || spec.kind !== 'persuade' || this.phase !== 'play') return;
    const opt = spec.options[index];
    if (!opt) return;
    const buttons = this.bodyEl.querySelectorAll<HTMLButtonElement>('.dnw-persuade-option');
    const bubble = this.bodyEl.querySelector('.dnw-persuade-bubble');
    if (bubble) bubble.textContent = opt.reply;
    if (opt.best) {
      buttons[index]?.classList.add('is-correct');
      buttons.forEach((b) => (b.disabled = true));
      this.callbacks.onSfx('citizen_hooray');
      this.succeed(spec.success);
    } else {
      buttons[index]?.classList.add('is-wrong');
      if (buttons[index]) buttons[index].disabled = true;
      this.callbacks.onSfx('quiz_wrong');
      this.setFeedback('Not quite — think about what would matter to them. Try another argument!', 'hint');
    }
  }

  // ---------------------------------------------------------------------------
  // Slogan: type the chalk slogan letter by letter
  // ---------------------------------------------------------------------------

  private buildSlogan(spec: SloganChallenge): void {
    const hint = el('div', 'dnw-challenge-hint', spec.hint);
    const board = el('div', 'dnw-slogan-board');
    this.sloganBoxes = [];
    for (const ch of spec.slogan) {
      const box = el('span', ch === ' ' ? 'dnw-slogan-gap' : 'dnw-slogan-letter');
      box.dataset.letter = ch;
      box.textContent = ch === ' ' ? '' : ch;
      board.appendChild(box);
      this.sloganBoxes.push(box);
    }
    this.sloganIndex = 0;
    this.skipSloganSpaces();
    this.markSloganCursor();
    this.bodyEl.append(hint, board);
  }

  private skipSloganSpaces(): void {
    const spec = this.spec;
    if (!spec || spec.kind !== 'slogan') return;
    while (this.sloganIndex < spec.slogan.length && spec.slogan[this.sloganIndex] === ' ') {
      this.sloganIndex += 1;
    }
  }

  private markSloganCursor(): void {
    this.sloganBoxes.forEach((b, i) => b.classList.toggle('is-next', i === this.sloganIndex));
  }

  private typeLetter(letter: string): void {
    const spec = this.spec;
    if (!spec || spec.kind !== 'slogan' || this.phase !== 'play') return;
    const expected = spec.slogan[this.sloganIndex];
    if (!expected) return;
    if (letter === expected) {
      this.sloganBoxes[this.sloganIndex]?.classList.add('is-chalked');
      this.callbacks.onSfx('pen_scratch');
      this.sloganIndex += 1;
      this.skipSloganSpaces();
      this.markSloganCursor();
      this.setFeedback('', 'hint');
      if (this.sloganIndex >= spec.slogan.length) {
        this.callbacks.onSfx('chalk_scrape');
        this.succeed(`"${spec.slogan}" is chalked for everyone to see!`);
        this.doneTimer = 1.4;
      }
    } else {
      const box = this.sloganBoxes[this.sloganIndex];
      box?.classList.remove('is-shake');
      void box?.offsetWidth;
      box?.classList.add('is-shake');
      this.setFeedback(`Look for the letter ${expected} on your keyboard.`, 'hint');
    }
  }

  // ---------------------------------------------------------------------------
  // Sneak: post pamphlets while the constable looks away
  // ---------------------------------------------------------------------------

  private buildSneak(spec: SneakChallenge): void {
    const hint = el(
      'div',
      'dnw-challenge-hint',
      `${spec.task} — press [Space] or [E] only when the constable LOOKS AWAY.`,
    );
    const stage = el('div', 'dnw-sneak-stage');
    this.constableEl = el('div', 'dnw-sneak-constable');
    this.constableEl.setAttribute('data-testid', 'challenge-constable');
    const box = el('div', 'dnw-sneak-pillarbox', 'POST');
    stage.append(this.constableEl, box);
    const meter = el('div', 'dnw-challenge-meter');
    this.meterFill = el('div', 'dnw-challenge-meter-fill');
    meter.appendChild(this.meterFill);
    this.sneakPosted = 0;
    this.sneakState = 'watching';
    this.sneakTimer = 1.0;
    this.actButton = this.makeActButton('Post a bundle! [Space]', () => this.tryPost());
    this.bodyEl.append(hint, stage, meter);
    this.renderConstable();
    this.updateMeter(0);
  }

  private renderConstable(): void {
    if (!this.constableEl) return;
    const labels = { watching: '👀 Watching!', turning: '…turning…', away: '🙈 Looking away — GO!' };
    this.constableEl.textContent = labels[this.sneakState];
    this.constableEl.dataset.state = this.sneakState;
  }

  private tryPost(): void {
    const spec = this.spec;
    if (!spec || spec.kind !== 'sneak' || this.phase !== 'play') return;
    if (this.sneakState === 'away') {
      this.sneakPosted += 1;
      this.callbacks.onSfx('leaflet');
      this.updateMeter(this.sneakPosted / spec.bundles);
      this.setFeedback(`Bundle ${this.sneakPosted} of ${spec.bundles} posted!`, 'good');
      if (this.sneakPosted >= spec.bundles) {
        this.succeed('All the pamphlets are posted — nobody saw a thing!');
        this.doneTimer = 1.3;
      }
    } else if (this.hintCooldown <= 0) {
      this.hintCooldown = 0.6;
      this.callbacks.onSfx('quiz_wrong');
      this.setFeedback('Careful — he might see you! Wait until he looks away.', 'hint');
    }
  }

  // ---------------------------------------------------------------------------
  // Rope: pull the banner rope when the pulley glows
  // ---------------------------------------------------------------------------

  private buildRope(spec: RopeChallenge): void {
    const hint = el('div', 'dnw-challenge-hint', `${spec.task} Press [Space] or [E].`);
    const stage = el('div', 'dnw-rope-stage');
    this.pulleyEl = el('div', 'dnw-rope-pulley', '⚙');
    const bannerWrap = el('div', 'dnw-rope-banner-wrap');
    this.meterFill = el('div', 'dnw-rope-banner', 'VOTES FOR WOMEN');
    bannerWrap.appendChild(this.meterFill);
    stage.append(this.pulleyEl, bannerWrap);
    this.pulls = 0;
    this.glowTimer = 0;
    this.glowOn = false;
    this.actButton = this.makeActButton('Pull! [Space]', () => this.tryPull());
    this.bodyEl.append(hint, stage);
    this.updateRopeBanner();
  }

  private updateRopeBanner(): void {
    const spec = this.spec;
    if (!spec || spec.kind !== 'rope' || !this.meterFill) return;
    const frac = this.pulls / spec.pulls;
    this.meterFill.style.transform = `translateY(${(1 - frac) * 100}%)`;
  }

  private tryPull(): void {
    const spec = this.spec;
    if (!spec || spec.kind !== 'rope' || this.phase !== 'play') return;
    if (this.glowOn) {
      this.pulls += 1;
      this.glowOn = false;
      this.glowTimer = 0;
      this.pulleyEl?.classList.remove('is-glowing');
      this.callbacks.onSfx('rope_pull');
      this.updateRopeBanner();
      this.setFeedback(`Heave! (${this.pulls}/${spec.pulls})`, 'good');
      if (this.pulls >= spec.pulls) {
        this.succeed('The banner is flying high above the street!');
        this.doneTimer = 1.2;
      }
    } else if (this.hintCooldown <= 0) {
      this.hintCooldown = 0.5;
      this.setFeedback('Wait for the pulley to glow gold, then pull!', 'hint');
    }
  }

  // ---------------------------------------------------------------------------
  // Aim: throw only at an empty window
  // ---------------------------------------------------------------------------

  private buildAim(spec: AimChallenge): void {
    const hint = el('div', 'dnw-challenge-hint', `${spec.task} Press [Space] or [E].`);
    const facade = el('div', 'dnw-aim-facade');
    const row = el('div', 'dnw-aim-windows');
    // Two of five windows have clerks working inside: those must never be targeted
    const occupied = shuffled([true, true, false, false, false]);
    this.aimOccupied = occupied;
    this.aimWindows = occupied.map((occ) => {
      const w = el('div', occ ? 'dnw-aim-window is-occupied' : 'dnw-aim-window');
      w.textContent = occ ? '🧑‍💼' : '';
      w.title = occ ? 'Someone is inside — never aim here' : 'Empty office window';
      row.appendChild(w);
      return w;
    });
    this.aimMarker = el('div', 'dnw-aim-marker', '▼');
    facade.append(this.aimMarker, row);
    this.aimPos = 0;
    this.aimDir = 1;
    this.aimHits = 0;
    this.actButton = this.makeActButton('Throw! [Space]', () => this.tryThrow());
    this.bodyEl.append(hint, facade);
  }

  private aimWindowIndex(): number {
    const n = this.aimWindows.length || 1;
    return Math.min(n - 1, Math.max(0, Math.floor(this.aimPos * n)));
  }

  private tryThrow(): void {
    const spec = this.spec;
    if (!spec || spec.kind !== 'aim' || this.phase !== 'play') return;
    const idx = this.aimWindowIndex();
    if (this.aimOccupied[idx]) {
      if (this.hintCooldown <= 0) {
        this.hintCooldown = 0.6;
        this.callbacks.onSfx('quiz_wrong');
        this.setFeedback('Stop! Someone is in that office. Suffragettes never aimed at people.', 'hint');
      }
      return;
    }
    this.aimHits += 1;
    this.aimWindows[idx]?.classList.add('is-broken');
    this.callbacks.onSfx('glass_shatter');
    this.succeed('Crash! An empty office window — and nobody hurt.');
    this.doneTimer = 1.3;
  }

  // ---------------------------------------------------------------------------
  // Sort: drop each card into the correct satchel
  // ---------------------------------------------------------------------------

  private buildSort(spec: SortChallenge): void {
    const hint = el('div', 'dnw-challenge-hint', `${spec.prompt} Press 1 or 2.`);
    this.sortQueue = shuffled(spec.items);
    this.sortTotal = spec.items.length;
    this.sortDone = 0;
    this.sortCardEl = el('div', 'dnw-sort-card');
    this.sortCardEl.setAttribute('data-testid', 'challenge-sort-card');
    this.sortCountEl = el('div', 'dnw-sort-count');
    const bins = el('div', 'dnw-sort-bins');
    spec.bins.forEach((label, i) => {
      const b = el('button', `dnw-sort-bin dnw-sort-bin--${i}`);
      b.type = 'button';
      b.setAttribute('data-testid', `challenge-bin-${i + 1}`);
      const num = el('span', 'dnw-persuade-num', String(i + 1));
      b.append(num, document.createTextNode(label));
      b.addEventListener('click', () => this.chooseSort(i as 0 | 1));
      bins.appendChild(b);
    });
    this.bodyEl.append(hint, this.sortCardEl, bins, this.sortCountEl);
    this.renderSortCard();
  }

  private renderSortCard(): void {
    const card = this.sortQueue[0];
    if (this.sortCardEl) this.sortCardEl.textContent = card ? card.text : '✔';
    if (this.sortCountEl) this.sortCountEl.textContent = `Sorted ${this.sortDone} of ${this.sortTotal}`;
  }

  private chooseSort(bin: 0 | 1): void {
    if (this.phase !== 'play') return;
    const card = this.sortQueue.shift();
    if (!card) return;
    if (card.bin === bin) {
      this.sortDone += 1;
      this.callbacks.onSfx('quiz_correct');
      this.setFeedback(`✔ ${card.fact}`, 'good');
    } else {
      this.sortQueue.push(card); // comes round again — no fail state
      this.callbacks.onSfx('quiz_wrong');
      this.setFeedback(`Not that one: ${card.fact}`, 'hint');
    }
    this.renderSortCard();
    if (this.sortQueue.length === 0) {
      this.succeed('Everything is sorted correctly — well done!');
    }
  }

  // ---------------------------------------------------------------------------

  private makeActButton(label: string, fn: () => void): HTMLButtonElement {
    const b = el('button', 'dnw-btn dnw-btn--primary', label);
    b.type = 'button';
    b.setAttribute('data-testid', 'btn-challenge-act');
    b.addEventListener('click', fn);
    this.actionsEl.appendChild(b);
    return b;
  }

  private updateMeter(frac: number): void {
    if (this.meterFill) this.meterFill.style.width = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%`;
  }

  private setFeedback(text: string, tone: 'good' | 'hint'): void {
    this.feedbackEl.textContent = text;
    this.feedbackEl.className = `dnw-challenge-feedback is-${tone}`;
  }

  private succeed(message: string): void {
    this.phase = 'done';
    this.doneTimer = 1.6;
    this.setFeedback(`★ ${message}`, 'good');
    this.card.classList.add('is-success');
    if (this.actButton) this.actButton.disabled = true;
    this.continueBtn = el('button', 'dnw-btn dnw-btn--primary', 'Continue [E]');
    this.continueBtn.type = 'button';
    this.continueBtn.setAttribute('data-testid', 'btn-challenge-continue');
    this.continueBtn.addEventListener('click', () => this.finish());
    this.actionsEl.prepend(this.continueBtn);
    this.continueBtn.focus({ preventScroll: true });
  }

  private finish(): void {
    if (!this.spec) return;
    const cb = this.onComplete;
    this.card.classList.remove('is-success');
    this.close();
    cb?.();
  }

  private handleKey(e: KeyboardEvent): void {
    if (!this.spec) return;
    if (e.key === 'Escape') return; // the game loop handles Esc (cancel)
    const spec = this.spec;
    const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;

    if (spec.kind === 'slogan' && this.phase === 'play') {
      if (/^[A-Z]$/.test(key) || key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat && key !== ' ') this.typeLetter(key);
      }
      return;
    }
    if ((spec.kind === 'persuade' || spec.kind === 'sort') && this.phase === 'play') {
      const n = Number.parseInt(key, 10);
      if (Number.isFinite(n) && n >= 1) {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        if (spec.kind === 'persuade') this.choosePersuade(n - 1);
        else if (n <= 2) this.chooseSort((n - 1) as 0 | 1);
      }
    }
  }
}
