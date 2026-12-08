import type { IndoorSceneId, SfxName } from '../types/game';

export interface IndoorMiniGameCallbacks {
  onPlaySfx(name: SfxName): void;
  onComplete(sceneId: IndoorSceneId): void;
  onCancel(): void;
}

const PARLIAMENT_MP_BEATS = [
  {
    speaking: 'Cabinet MP: "Honourable Members, our Edwardian bills are proceeding very slowly..."',
    opening: 'NOW! MP pauses for breath — SHOUT: "WILL YOU GIVE VOTES TO WOMEN?!"',
    shouted: 'YOU SHOUTED: "WILL THE LIBERAL GOVERNMENT GIVE VOTES TO WOMEN?!"',
  },
  {
    speaking: 'Cabinet MP: "Surely the good citizens of Britain are quite content to wait..."',
    opening: 'NOW! MP looks up — SHOUT: "WHAT ABOUT SCOTLAND & WALLYFORD?!"',
    shouted: 'YOU SHOUTED: "WHAT ABOUT THE WOMEN OF SCOTLAND & WALLYFORD?!"',
  },
  {
    speaking: 'Cabinet MP: "Order! Order! I must insist we move on to railway timetables..."',
    opening: 'FINAL BEAT! SHOUT: "DEEDS, NOT WORDS — VOTES FOR WOMEN NOW!"',
    shouted: 'GALLERY ERUPTS IN CHEERS: "DEEDS, NOT WORDS! VOTES FOR WOMEN!"',
  },
] as const;

const CENSUS_QUIZ_CARDS = [
  {
    question: '1. Why are Scottish & UK women staying away from home on Census Night (2 April 1911)?',
    options: [
      { label: 'If women do not count for the vote, neither shall they be counted!', correct: true },
      { label: 'Because every tram in Edinburgh is free on Sundays.', correct: false },
      { label: 'To hold a Victorian bicycle race around the Castle.', correct: false },
    ],
  },
  {
    question: '2. Where is tonight\'s peaceful lantern-lit Census Boycott vigil?',
    options: [
      { label: 'Princes Gardens Bandstand under the glowing gaslamps!', correct: true },
      { label: 'Inside Inspector MacLeod\'s Calton Bail House.', correct: false },
      { label: 'Aboard a ferry halfway across the Firth of Forth.', correct: false },
    ],
  },
  {
    question: '3. Which local Wallyford Primary P7 teacher signed our petition outside the Bookshop today?',
    options: [
      { label: 'Mr Williams — championing fairness & Deeds, Not Words!', correct: true },
      { label: 'Inspector MacLeod of the Constabulary.', correct: false },
      { label: 'The Prime Minister in London.', correct: false },
    ],
  },
] as const;

const PRESS_HEADLINE_OPTIONS = [
  'VOTES FOR WOMEN! UNDERGROUND PRESS DEFIES RAID!',
  'WALLYFORD P7 & ROYAL MILE PRINTERS KEEP THE PRESS ROLLING!',
  'DEEDS NOT WORDS! THOUSANDS DEMAND EQUAL VOTING RIGHTS!',
] as const;

/**
 * Interactive indoor mini-game controller for:
 *  - Houses of Parliament Chamber Interjection Mini-Game
 *  - Royal Mile 3-Stage Secret Printing Press Mini-Game
 *  - WSPU Tea Rooms 1911 Census Boycott Rally Board Mini-Game
 */
export class IndoorMiniGameController {
  private readonly root: HTMLDivElement;
  private readonly card: HTMLDivElement;
  private readonly callbacks: IndoorMiniGameCallbacks;

  private activeScene: IndoorSceneId | null = null;
  private stage = 0;

  // Parliament speech rhythm state
  private beatTimer = 0;
  private inOpeningWindow = false;
  private mpTextEl: HTMLDivElement | null = null;
  private progressEl: HTMLDivElement | null = null;
  private feedbackEl: HTMLDivElement | null = null;
  private actionBtn: HTMLButtonElement | null = null;

  // Printing press timing needle state
  private needlePhase = 0;
  private needlePos = 0.5;
  private needleEl: HTMLDivElement | null = null;

  constructor(container: HTMLElement, callbacks: IndoorMiniGameCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'dnw-minigame-overlay';
    this.root.dataset.testid = 'indoor-minigame-overlay';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Indoor Mission Mini-Game');
    this.root.hidden = true;

    this.card = document.createElement('div');
    this.card.className = 'dnw-minigame-card';
    this.root.appendChild(this.card);
    container.appendChild(this.root);
  }

  isOpen(): boolean {
    return this.activeScene !== null;
  }

  open(sceneId: IndoorSceneId): void {
    this.activeScene = sceneId;
    this.stage = 0;
    this.beatTimer = 0;
    this.inOpeningWindow = false;
    this.needlePhase = 0.2;
    this.needlePos = 0.5;
    this.root.hidden = false;
    this.renderStage();
  }

  close(): void {
    this.activeScene = null;
    this.root.hidden = true;
    this.card.innerHTML = '';
    this.mpTextEl = null;
    this.progressEl = null;
    this.feedbackEl = null;
    this.actionBtn = null;
    this.needleEl = null;
  }

  cancel(): void {
    if (!this.activeScene) return;
    this.close();
    this.callbacks.onCancel();
  }

  handleActionKey(): void {
    if (!this.activeScene) return;
    if (this.activeScene === 'parliament') {
      this.attemptParliamentShout();
    } else if (this.activeScene === 'press_cellar' && (this.stage === 0 || this.stage === 2)) {
      this.attemptPressStrike();
    }
  }

  update(dt: number): void {
    if (!this.activeScene) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;

    if (this.activeScene === 'parliament') {
      // Cycle: 1.5s MP speaking -> 1.8s generous golden OPENING window!
      this.beatTimer += safeDt;
      const cycle = this.beatTimer % 3.3;
      const shouldOpen = cycle >= 1.35;
      if (shouldOpen !== this.inOpeningWindow) {
        this.inOpeningWindow = shouldOpen;
        this.syncParliamentBeatUi();
      }
    } else if (this.activeScene === 'press_cellar' && (this.stage === 0 || this.stage === 2)) {
      this.needlePhase += safeDt * 1.4 * Math.PI;
      this.needlePos = 0.5 + Math.sin(this.needlePhase) * 0.45;
      if (this.needleEl) {
        this.needleEl.style.left = `${(this.needlePos * 100).toFixed(2)}%`;
      }
    }
  }

  private renderStage(): void {
    this.card.innerHTML = '';
    this.mpTextEl = null;
    this.progressEl = null;
    this.feedbackEl = null;
    this.actionBtn = null;
    this.needleEl = null;

    if (this.activeScene === 'parliament') {
      this.renderParliamentUi();
    } else if (this.activeScene === 'press_cellar') {
      this.renderPressCellarUi();
    } else if (this.activeScene === 'tea_rooms') {
      this.renderTeaRoomsUi();
    }
  }

  // ---------------------------------------------------------------------------
  // Mini-Game 1: Houses of Parliament Chamber Interjection
  // ---------------------------------------------------------------------------
  private renderParliamentUi(): void {
    const title = document.createElement('h3');
    title.className = 'dnw-minigame-title';
    title.textContent = 'House of Commons — Interrupt the MP\'s Speech!';

    this.progressEl = document.createElement('div');
    this.progressEl.className = 'dnw-minigame-progress';
    this.progressEl.textContent = `Interjections Delivered: ${this.stage} / 3`;

    this.mpTextEl = document.createElement('div');
    this.mpTextEl.className = 'dnw-mp-speech-box';

    this.feedbackEl = document.createElement('div');
    this.feedbackEl.className = 'dnw-minigame-feedback';
    this.feedbackEl.textContent =
      'Wait for the golden OPENING highlight, then press [Space] / [E] or click Shout!';

    const row = document.createElement('div');
    row.className = 'dnw-timing-actions';

    this.actionBtn = document.createElement('button');
    this.actionBtn.type = 'button';
    this.actionBtn.className = 'dnw-btn dnw-btn--primary';
    this.actionBtn.dataset.testid = 'btn-parliament-shout';
    this.actionBtn.textContent = 'Wait for Pause...';
    this.actionBtn.addEventListener('click', () => this.attemptParliamentShout());

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'dnw-btn dnw-btn--secondary';
    cancelBtn.textContent = 'Step Back [Esc]';
    cancelBtn.addEventListener('click', () => this.cancel());

    row.append(this.actionBtn, cancelBtn);
    this.card.append(title, this.progressEl, this.mpTextEl, this.feedbackEl, row);
    this.syncParliamentBeatUi();
  }

  private syncParliamentBeatUi(): void {
    const beat = PARLIAMENT_MP_BEATS[Math.min(this.stage, PARLIAMENT_MP_BEATS.length - 1)];
    if (this.mpTextEl) {
      this.mpTextEl.textContent = this.inOpeningWindow ? beat.opening : beat.speaking;
      this.mpTextEl.classList.toggle('is-opening', this.inOpeningWindow);
    }
    if (this.actionBtn) {
      this.actionBtn.textContent = this.inOpeningWindow
        ? 'SHOUT QUESTION! [Space]'
        : 'Listening to MP...';
    }
  }

  private attemptParliamentShout(): void {
    if (!this.inOpeningWindow) {
      if (this.feedbackEl) {
        this.feedbackEl.textContent =
          'Wait a split second for the golden OPENING box so the whole Chamber hears you!';
      }
      return;
    }

    const beat = PARLIAMENT_MP_BEATS[Math.min(this.stage, PARLIAMENT_MP_BEATS.length - 1)];
    this.callbacks.onPlaySfx('megaphone');
    this.stage += 1;
    this.beatTimer = 0;
    this.inOpeningWindow = false;

    if (this.progressEl) {
      this.progressEl.textContent = `Interjections Delivered: ${this.stage} / 3`;
    }
    if (this.feedbackEl) {
      this.feedbackEl.textContent = beat.shouted;
    }

    if (this.stage >= 3) {
      this.callbacks.onPlaySfx('crowd_cheer');
      const doneScene = this.activeScene!;
      this.close();
      this.callbacks.onComplete(doneScene);
      return;
    }
    this.syncParliamentBeatUi();
  }

  // ---------------------------------------------------------------------------
  // Mini-Game 2: Royal Mile 3-Stage Secret Printing Press
  // ---------------------------------------------------------------------------
  private renderPressCellarUi(): void {
    const title = document.createElement('h3');
    title.className = 'dnw-minigame-title';
    title.textContent = `Secret Printing Press — Stage ${this.stage + 1} of 3`;

    if (this.stage === 1) {
      // Stage 2: Choose the front-page lead headline!
      const prompt = document.createElement('div');
      prompt.className = 'dnw-minigame-feedback';
      prompt.textContent = 'Lock the lead type! Pick tonight\'s front-page underground headline:';

      const grid = document.createElement('div');
      grid.className = 'dnw-quiz-stack';
      for (const headline of PRESS_HEADLINE_OPTIONS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dnw-btn dnw-btn--secondary dnw-quiz-btn';
        btn.textContent = `“${headline}”`;
        btn.addEventListener('click', () => {
          this.callbacks.onPlaySfx('newspaper_press');
          this.stage = 2;
          this.needlePhase = 0.2;
          this.renderStage();
        });
        grid.appendChild(btn);
      }

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'dnw-btn dnw-btn--ghost';
      cancelBtn.textContent = 'Step Back [Esc]';
      cancelBtn.addEventListener('click', () => this.cancel());

      this.card.append(title, prompt, grid, cancelBtn);
      return;
    }

    // Stages 1 & 3: Interactive brass timing bar!
    const stepLabel =
      this.stage === 0
        ? 'Stage 1: Ink the Brass Rollers cleanly inside the green zone!'
        : 'Stage 3: Pull the Cast-Iron Lever to stamp 5,000 underground editions!';

    const track = document.createElement('div');
    track.className = 'dnw-timing-track';

    const zone = document.createElement('div');
    zone.className = 'dnw-timing-zone';
    zone.style.left = '32%';
    zone.style.width = '36%';

    this.needleEl = document.createElement('div');
    this.needleEl.className = 'dnw-timing-needle';
    this.needleEl.style.left = '50%';
    track.append(zone, this.needleEl);

    this.feedbackEl = document.createElement('div');
    this.feedbackEl.className = 'dnw-minigame-feedback';
    this.feedbackEl.textContent = stepLabel;

    const row = document.createElement('div');
    row.className = 'dnw-timing-actions';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dnw-btn dnw-btn--primary';
    btn.dataset.testid = 'btn-press-strike';
    btn.textContent = this.stage === 0 ? 'Ink Rollers! [Space]' : 'Print Edition! [Space]';
    btn.addEventListener('click', () => this.attemptPressStrike());

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'dnw-btn dnw-btn--secondary';
    cancelBtn.textContent = 'Step Back [Esc]';
    cancelBtn.addEventListener('click', () => this.cancel());

    row.append(btn, cancelBtn);
    this.card.append(title, track, this.feedbackEl, row);
  }

  private attemptPressStrike(): void {
    const inZone = this.needlePos >= 0.32 && this.needlePos <= 0.68;
    if (!inZone) {
      if (this.feedbackEl) {
        this.feedbackEl.textContent = 'Almost! Strike [Space] while the brass needle is in the green zone!';
      }
      return;
    }

    this.callbacks.onPlaySfx('newspaper_press');
    if (this.stage === 0) {
      this.stage = 1;
      this.renderStage();
    } else {
      this.callbacks.onPlaySfx('crowd_cheer');
      const doneScene = this.activeScene!;
      this.close();
      this.callbacks.onComplete(doneScene);
    }
  }

  // ---------------------------------------------------------------------------
  // Mini-Game 3: WSPU Tea Rooms — 1911 Census Boycott Rally Quiz
  // ---------------------------------------------------------------------------
  private renderTeaRoomsUi(): void {
    const q = CENSUS_QUIZ_CARDS[Math.min(this.stage, CENSUS_QUIZ_CARDS.length - 1)];

    const title = document.createElement('h3');
    title.className = 'dnw-minigame-title';
    title.textContent = `WSPU Tea Rooms — 1911 Census Rally (${this.stage + 1}/3)`;

    const questionEl = document.createElement('div');
    questionEl.className = 'dnw-mp-speech-box is-opening';
    questionEl.textContent = q.question;

    this.feedbackEl = document.createElement('div');
    this.feedbackEl.className = 'dnw-minigame-feedback';
    this.feedbackEl.textContent = 'Choose the right suffrage pledge to rally everyone in the Tea Rooms!';

    const stack = document.createElement('div');
    stack.className = 'dnw-quiz-stack';

    for (const opt of q.options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dnw-btn dnw-btn--secondary dnw-quiz-btn';
      if (opt.correct) btn.dataset.testid = 'btn-quiz-correct';
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        if (opt.correct) {
          this.callbacks.onPlaySfx('crowd_cheer');
          this.stage += 1;
          if (this.stage >= CENSUS_QUIZ_CARDS.length) {
            const doneScene = this.activeScene!;
            this.close();
            this.callbacks.onComplete(doneScene);
          } else {
            this.renderStage();
          }
        } else if (this.feedbackEl) {
          this.feedbackEl.textContent = 'Not quite that one — have another look at the suffrage pledge!';
        }
      });
      stack.appendChild(btn);
    }

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'dnw-btn dnw-btn--ghost';
    cancelBtn.textContent = 'Step Back [Esc]';
    cancelBtn.addEventListener('click', () => this.cancel());

    this.card.append(title, questionEl, this.feedbackEl, stack, cancelBtn);
  }

  dispose(): void {
    this.close();
    this.root.remove();
  }
}
