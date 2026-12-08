import type {
  GameState,
  MissionDef,
  PostcardDef,
  SfxName,
} from '../types/game';
import type { BranchSlot, MissionQuiz, RealOrGame } from '../data/learning';
import { PATH_REASONS } from '../data/learning';
import type { UnlockDef } from '../data/unlocks';
import { MISSIONS } from '../data/missions';
import {
  decodeProgressCode,
  describeBranches,
  encodeProgressCode,
  progressToCsv,
  type DecodedProgress,
} from '../data/progressCode';

/**
 * v2.2 learning screens: post-mission quiz + "Real or Game?", postcard pop-up,
 * wardrobe unlock card, "why did you choose this path?", printable certificate,
 * pupil progress code and the teacher's class-progress table.
 * Builders return detached DOM; ModalController mounts them.
 */

export interface LearningHooks {
  sfx(name: SfxName): void;
  readAloud(text: string): void;
  close(): void;
}

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label: string, variant: string, testId?: string): HTMLButtonElement {
  const b = h('button', `dnw-btn ${variant}`, label);
  b.type = 'button';
  if (testId) b.dataset.testid = testId;
  return b;
}

function dialog(className: string, testId: string, label: string): HTMLElement {
  const m = h('section', `dnw-modal ${className}`);
  m.dataset.testid = testId;
  m.setAttribute('role', 'dialog');
  m.setAttribute('aria-modal', 'true');
  m.setAttribute('aria-label', label);
  return m;
}

export function buildRealOrGamePanel(rog: RealOrGame): HTMLElement {
  const panel = h('div', 'dnw-rog');
  panel.dataset.testid = 'real-or-game';
  const title = h('div', 'dnw-rog-title', 'Real or Game?');
  const cols = h('div', 'dnw-rog-cols');
  const realCol = h('div', 'dnw-rog-col dnw-rog-col--real');
  realCol.appendChild(h('strong', 'dnw-rog-head', '✔ This really happened'));
  const realList = h('ul');
  rog.real.forEach((r) => realList.appendChild(h('li', undefined, r)));
  realCol.appendChild(realList);
  const gameCol = h('div', 'dnw-rog-col dnw-rog-col--game');
  gameCol.appendChild(h('strong', 'dnw-rog-head', '🎮 Made up for the game'));
  const gameList = h('ul');
  rog.game.forEach((g) => gameList.appendChild(h('li', undefined, g)));
  gameCol.appendChild(gameList);
  cols.append(realCol, gameCol);
  panel.append(title, cols);
  return panel;
}

// ---------------------------------------------------------------------------
// Post-mission quiz
// ---------------------------------------------------------------------------

export function buildQuizModal(
  mission: MissionDef,
  quiz: MissionQuiz,
  rog: RealOrGame | undefined,
  previouslyAnswered: boolean,
  hooks: LearningHooks,
  onAnswer: (correct: boolean) => void,
): HTMLElement {
  const modal = dialog('dnw-modal--quiz', 'modal-quiz', 'Mission quiz');
  const header = h('div', 'dnw-modal-header');
  header.append(
    h('span', 'dnw-badge dnw-badge--gold', '✎ Quick History Check'),
    h('span', 'dnw-slot-pill', `Mission ${mission.slot}: ${mission.title}`),
  );
  const question = h('h2', 'dnw-quiz-question', quiz.question);
  question.dataset.testid = 'quiz-question';
  const options = h('div', 'dnw-quiz-options');
  const result = h('div', 'dnw-quiz-result');
  result.hidden = true;
  result.setAttribute('aria-live', 'polite');
  const footer = h('div', 'dnw-modal-footer');
  const readBtn = button('Read Aloud', 'dnw-btn--secondary', 'btn-quiz-read-aloud');
  readBtn.addEventListener('click', () =>
    hooks.readAloud(`${quiz.question} ${quiz.options.map((o, i) => `Option ${i + 1}: ${o}.`).join(' ')}`),
  );
  const continueBtn = button('Continue', 'dnw-btn--primary', 'btn-quiz-continue');
  continueBtn.hidden = true;
  continueBtn.addEventListener('click', () => hooks.close());
  footer.append(readBtn, continueBtn);

  let answered = false;
  const letters = ['A', 'B', 'C'];
  const buttons = quiz.options.map((text, i) => {
    const b = h('button', 'dnw-quiz-option');
    b.type = 'button';
    b.dataset.testid = `quiz-option-${i + 1}`;
    b.append(h('span', 'dnw-quiz-letter', letters[i]), h('span', undefined, text));
    b.addEventListener('click', () => {
      if (answered) return;
      answered = true;
      const correct = i === quiz.correctIndex;
      buttons.forEach((other, j) => {
        other.disabled = true;
        if (j === quiz.correctIndex) other.classList.add('is-correct');
      });
      if (!correct) b.classList.add('is-wrong');
      hooks.sfx(correct ? 'quiz_correct' : 'quiz_wrong');
      onAnswer(correct);
      result.hidden = false;
      result.className = `dnw-quiz-result ${correct ? 'is-correct' : 'is-wrong'}`;
      result.innerHTML = '';
      result.append(
        h('strong', undefined, correct ? '★ Correct! ' : 'Good try! '),
        h('span', undefined, quiz.explain),
      );
      if (rog) modal.insertBefore(buildRealOrGamePanel(rog), footer);
      continueBtn.hidden = false;
      continueBtn.focus({ preventScroll: true });
    });
    options.appendChild(b);
    return b;
  });

  const note = previouslyAnswered
    ? h('p', 'dnw-quiz-note', 'You have answered this before — your first answer is the one saved for your teacher.')
    : null;
  modal.append(header, question, options, result);
  if (note) modal.appendChild(note);
  modal.appendChild(footer);
  return modal;
}

// ---------------------------------------------------------------------------
// Postcard pop-up
// ---------------------------------------------------------------------------

export function buildPostcardPopup(
  card: PostcardDef,
  didYouKnow: string | undefined,
  collectedCount: number,
  unlockHint: string | null,
  hooks: LearningHooks,
): HTMLElement {
  const modal = dialog('dnw-modal--postcard-pop', 'modal-postcard', `History Postcard ${card.number}`);
  const stampRow = h('div', 'dnw-pop-stamp-row');
  stampRow.append(
    h('span', 'dnw-badge dnw-badge--gold', `History Postcard #${card.number} found!`),
    h('span', 'dnw-slot-pill', `${collectedCount} / 12 collected`),
  );
  const postcard = h('article', 'dnw-pop-postcard');
  const year = h('div', 'dnw-postcard-year', card.year);
  const title = h('h2', 'dnw-pop-title', card.title);
  const summary = h('p', 'dnw-pop-summary', card.summary);
  const quote = h('blockquote', 'dnw-postcard-quote');
  quote.append(
    h('p', 'dnw-postcard-quote-text', `"${card.quote}"`),
    h('cite', 'dnw-postcard-attribution', `— ${card.attribution}`),
  );
  const stamp = h('div', 'dnw-pop-postage', '½d');
  stamp.setAttribute('aria-hidden', 'true');
  postcard.append(stamp, year, title, summary, quote);

  const dyk = h('div', 'dnw-dyk');
  if (didYouKnow) {
    dyk.append(h('strong', 'dnw-dyk-title', '💡 Did you know?'), h('p', undefined, didYouKnow));
  } else {
    dyk.hidden = true;
  }
  const unlock = h('div', 'dnw-pop-unlock', unlockHint ?? '');
  unlock.hidden = !unlockHint;

  const footer = h('div', 'dnw-modal-footer');
  const readBtn = button('Read Aloud', 'dnw-btn--secondary');
  readBtn.addEventListener('click', () =>
    hooks.readAloud(
      `${card.title}, ${card.year}. ${card.summary} ${didYouKnow ? `Did you know? ${didYouKnow}` : ''}`,
    ),
  );
  const keep = button('Keep Exploring', 'dnw-btn--primary', 'btn-postcard-continue');
  keep.addEventListener('click', () => hooks.close());
  footer.append(readBtn, keep);
  modal.append(stampRow, postcard, dyk, unlock, footer);
  return modal;
}

// ---------------------------------------------------------------------------
// Wardrobe unlock
// ---------------------------------------------------------------------------

export function buildUnlockModal(unlock: UnlockDef, hooks: LearningHooks, onWear: () => void): HTMLElement {
  const modal = dialog('dnw-modal--unlock', 'modal-unlock', 'New reward unlocked');
  const burst = h('div', 'dnw-unlock-burst', unlock.kind === 'outfit' ? '👗' : '🎗');
  burst.setAttribute('aria-hidden', 'true');
  const kicker = h('div', 'dnw-unlock-kicker', unlock.kind === 'outfit' ? 'NEW OUTFIT UNLOCKED!' : 'NEW SASH UNLOCKED!');
  const title = h('h2', 'dnw-unlock-title', unlock.label);
  const hist = h('p', 'dnw-unlock-history', unlock.history);
  const footer = h('div', 'dnw-modal-footer');
  const later = button('Maybe later', 'dnw-btn--ghost', 'btn-unlock-later');
  later.addEventListener('click', () => hooks.close());
  const wear = button(unlock.kind === 'outfit' ? 'Wear it now!' : 'Wear this sash!', 'dnw-btn--primary', 'btn-unlock-wear');
  wear.addEventListener('click', () => {
    onWear();
    hooks.close();
  });
  footer.append(later, wear);
  modal.append(burst, kicker, title, hist, footer);
  return modal;
}

// ---------------------------------------------------------------------------
// Why did you choose this path?
// ---------------------------------------------------------------------------

export function buildReasonModal(
  slot: BranchSlot,
  path: 'suffragist' | 'suffragette',
  hooks: LearningHooks,
  onSubmit: (reason: string) => void,
): HTMLElement {
  const set = PATH_REASONS[slot];
  const modal = dialog('dnw-modal--reason', 'modal-reason', 'Why did you choose this path?');
  const tone = path === 'suffragist' ? 'green' : 'purple';
  const label = path === 'suffragist' ? 'Suffragist (peaceful)' : 'Suffragette (Deeds, Not Words)';
  const header = h('div', 'dnw-modal-header');
  header.append(h('span', `dnw-badge dnw-badge--${tone}`, `You chose: ${label}`), h('span', 'dnw-slot-pill', `Mission ${slot}`));
  const q = h('h2', 'dnw-quiz-question', 'Why did you choose this path?');
  const hint = h('p', 'dnw-reason-hint', 'Pick a reason or write your own. Your teacher can see it on your report card.');
  const options = h('div', 'dnw-reason-options');
  const reasons = path === 'suffragist' ? set.suffragist : set.suffragette;
  let chosen = '';
  const textarea = h('textarea', 'dnw-reason-text');
  textarea.maxLength = 200;
  textarea.rows = 2;
  textarea.placeholder = 'Or type your own reason…';
  textarea.dataset.testid = 'reason-text';
  const reasonButtons = reasons.map((r, i) => {
    const b = h('button', 'dnw-reason-option', r);
    b.type = 'button';
    b.dataset.testid = `reason-option-${i + 1}`;
    b.addEventListener('click', () => {
      chosen = r;
      textarea.value = '';
      reasonButtons.forEach((o) => o.classList.toggle('is-selected', o === b));
      hooks.sfx('pen_scratch');
    });
    options.appendChild(b);
    return b;
  });
  textarea.addEventListener('input', () => {
    if (textarea.value.trim().length > 0) {
      chosen = '';
      reasonButtons.forEach((o) => o.classList.remove('is-selected'));
    }
  });

  const history = h('div', 'dnw-historical-note dnw-reason-history');
  history.append(h('strong', 'dnw-historical-tag', 'What really happened: '), h('span', undefined, set.history));
  history.hidden = true;

  const footer = h('div', 'dnw-modal-footer');
  const skip = button('Skip', 'dnw-btn--ghost', 'btn-reason-skip');
  skip.addEventListener('click', () => hooks.close());
  const save = button('Save my reason', 'dnw-btn--primary', 'btn-reason-save');
  const done = button('Continue', 'dnw-btn--primary', 'btn-reason-continue');
  done.hidden = true;
  done.addEventListener('click', () => hooks.close());
  save.addEventListener('click', () => {
    const text = (textarea.value.trim() || chosen).slice(0, 200);
    if (!text) {
      hint.textContent = 'Choose one of the reasons, or write your own first!';
      hint.classList.add('is-warning');
      return;
    }
    onSubmit(text);
    hooks.sfx('stamp');
    save.hidden = true;
    skip.hidden = true;
    done.hidden = false;
    history.hidden = false;
    done.focus({ preventScroll: true });
  });
  footer.append(skip, save, done);
  modal.append(header, q, hint, options, textarea, history, footer);
  return modal;
}

// ---------------------------------------------------------------------------
// Report-card extras: path reasons vs history, and the pupil progress code
// ---------------------------------------------------------------------------

const BRANCH_MISSION_TITLES: Record<BranchSlot, string> = { 2: 'Mission 2', 4: 'Mission 4', 6: 'Mission 6' };

export function buildReportExtras(state: Readonly<GameState>, hooks: LearningHooks): HTMLElement {
  const wrap = h('div', 'dnw-report-extras');

  const choices = h('div', 'dnw-report-choices');
  choices.dataset.testid = 'report-choices';
  choices.appendChild(h('h3', 'dnw-cfe-heading', 'Your Choices vs Real History'));
  const list = h('ul', 'dnw-choice-list');
  let anyChoice = false;
  ([2, 4, 6] as const).forEach((slot) => {
    const branch = state.branchChoices[slot];
    if (!branch) return;
    anyChoice = true;
    const li = h('li', `dnw-choice-item dnw-choice-item--${branch}`);
    const reason = state.choiceReasons?.[slot];
    li.append(
      h('strong', undefined, `${BRANCH_MISSION_TITLES[slot]}: ${branch === 'suffragist' ? 'Suffragist' : 'Suffragette'}`),
      h('span', 'dnw-choice-reason', reason ? `“${reason}”` : '(no reason saved)'),
      h('span', 'dnw-choice-history', PATH_REASONS[slot].history),
    );
    list.appendChild(li);
  });
  if (!anyChoice) {
    list.appendChild(h('li', 'dnw-choice-item', 'Finish Mission 2 to choose your first path.'));
  }
  choices.appendChild(list);

  const answered = Object.keys(state.quizAnswers ?? {}).length;
  const correct = Object.values(state.quizAnswers ?? {}).filter(Boolean).length;
  const quizLine = h('div', 'dnw-report-quizline', `History quiz: ${correct} correct out of ${answered} answered`);
  quizLine.dataset.testid = 'report-quiz';

  const codeBox = h('div', 'dnw-progress-code-box');
  const code = encodeProgressCode(state);
  codeBox.append(
    h('span', 'dnw-progress-code-label', 'Progress code for your teacher:'),
    h('code', 'dnw-progress-code', code),
  );
  codeBox.querySelector('code')!.dataset.testid = 'progress-code';
  const copy = button('Copy', 'dnw-btn--ghost dnw-btn--xs', 'btn-copy-progress-code');
  copy.addEventListener('click', () => {
    try {
      void navigator.clipboard?.writeText(code);
      copy.textContent = 'Copied!';
      hooks.sfx('ui_click');
    } catch {
      copy.textContent = 'Select & copy';
    }
  });
  codeBox.appendChild(copy);

  wrap.append(choices, quizLine, codeBox);
  return wrap;
}

// ---------------------------------------------------------------------------
// Printable certificate
// ---------------------------------------------------------------------------

export function buildCertificate(
  state: Readonly<GameState>,
  profileTitle: string,
  hooks: LearningHooks,
  onSetName: (name: string) => void,
  onBack: () => void,
): HTMLElement {
  const modal = dialog('dnw-modal--certificate', 'modal-certificate', 'Certificate');
  const cert = h('div', 'dnw-certificate');
  cert.dataset.testid = 'certificate';
  const ribbon = h('div', 'dnw-tricolour-bar');
  const kicker = h('div', 'dnw-cert-kicker', 'DEEDS NOT WORDS: 1909');
  const title = h('h2', 'dnw-cert-title', 'Certificate of Campaign Service');
  const presented = h('div', 'dnw-cert-small', 'This certificate is proudly presented to');
  const nameInput = h('input', 'dnw-cert-name');
  nameInput.type = 'text';
  nameInput.maxLength = 20;
  nameInput.placeholder = 'Type your name';
  nameInput.value = state.pupilName ?? '';
  nameInput.dataset.testid = 'certificate-name';
  nameInput.setAttribute('aria-label', 'Your name');
  nameInput.addEventListener('change', () => onSetName(nameInput.value));
  const missions = state.completedSlots.length;
  const quizCorrect = Object.values(state.quizAnswers ?? {}).filter(Boolean).length;
  const body = h(
    'p',
    'dnw-cert-body',
    `for campaigning for Votes for Women across Edwardian Edinburgh as a ${profileTitle}, completing ${missions} of 9 missions, collecting ${state.collectedPostcards.length} of 12 History Postcards and answering ${quizCorrect} history questions correctly.`,
  );
  const stats = h('div', 'dnw-cert-stats');
  stats.append(
    h('span', undefined, `Public Support ${state.publicSupport}%`),
    h('span', undefined, `Press Coverage ${state.pressCoverage}%`),
    h('span', undefined, `Marchers ${state.marchersRecruited}`),
  );
  const motto = h('div', 'dnw-cert-motto', '“A Gude Cause Maks a Strong Arm”');
  const sigs = h('div', 'dnw-cert-sigs');
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  sigs.append(h('div', 'dnw-cert-sig', 'Teacher'), h('div', 'dnw-cert-sig', `Date: ${today}`));
  const seal = h('div', 'dnw-cert-seal', 'VOTES FOR WOMEN');
  seal.setAttribute('aria-hidden', 'true');
  cert.append(ribbon, kicker, title, presented, nameInput, body, stats, motto, sigs, seal);

  const footer = h('div', 'dnw-modal-footer dnw-report-footer');
  const back = button('Back to Report', 'dnw-btn--ghost', 'btn-certificate-back');
  back.addEventListener('click', () => {
    onSetName(nameInput.value);
    onBack();
  });
  const print = button('Print Certificate', 'dnw-btn--primary', 'btn-certificate-print');
  print.addEventListener('click', () => {
    onSetName(nameInput.value);
    hooks.sfx('stamp');
    document.body.classList.add('printing-certificate');
    const cleanup = (): void => {
      document.body.classList.remove('printing-certificate');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    try {
      window.print();
    } catch {
      /* print blocked */
    }
    window.setTimeout(cleanup, 4000);
  });
  footer.append(back, print);
  modal.append(cert, footer);
  return modal;
}

// ---------------------------------------------------------------------------
// Teacher: class progress table from pupils' codes
// ---------------------------------------------------------------------------

export function buildClassProgressPanel(): HTMLElement {
  const details = h('details', 'dnw-class-progress');
  details.dataset.testid = 'class-progress';
  const summary = h('summary', 'dnw-selector-label', 'Class Progress — paste pupils\' codes');
  const help = h(
    'p',
    'dnw-toggle-desc',
    'Each pupil\'s report card shows a code like DNW-ANNA-…. Paste one code per line, then view the table or download a spreadsheet (CSV). No data leaves this computer.',
  );
  const area = h('textarea', 'dnw-class-codes');
  area.rows = 4;
  area.placeholder = 'DNW-ANNA-XXXXX-XXXXX-XXXXX-XX';
  area.dataset.testid = 'class-codes';
  const actions = h('div', 'dnw-teacher-actions');
  const show = button('Show class table', 'dnw-btn--secondary dnw-btn--sm', 'btn-class-table');
  const csv = button('Download CSV', 'dnw-btn--ghost dnw-btn--sm', 'btn-class-csv');
  actions.append(show, csv);
  const out = h('div', 'dnw-class-table-wrap');

  const parse = (): { rows: DecodedProgress[]; bad: string[] } => {
    const rows: DecodedProgress[] = [];
    const bad: string[] = [];
    for (const line of area.value.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const decoded = decodeProgressCode(trimmed);
      if (decoded) rows.push(decoded);
      else bad.push(trimmed);
    }
    return { rows, bad };
  };

  show.addEventListener('click', () => {
    const { rows, bad } = parse();
    out.innerHTML = '';
    if (rows.length === 0 && bad.length === 0) {
      out.appendChild(h('p', 'dnw-toggle-desc', 'Paste some codes first.'));
      return;
    }
    const table = h('table', 'dnw-class-table');
    const head = h('tr');
    ['Name', 'Missions', 'Paths', 'Quiz', 'Postcards', 'Support', 'Press'].forEach((c) => head.appendChild(h('th', undefined, c)));
    table.appendChild(head);
    rows.forEach((r) => {
      const tr = h('tr');
      [
        r.name,
        `${r.completedSlots.length}/9`,
        describeBranches(r),
        `${r.quizCorrect}/${r.quizAnswered}`,
        `${r.postcards}/12`,
        `${r.support}%`,
        `${r.press}%`,
      ].forEach((c) => tr.appendChild(h('td', undefined, c)));
      table.appendChild(tr);
    });
    out.appendChild(table);
    if (bad.length > 0) {
      out.appendChild(h('p', 'dnw-class-bad', `Could not read ${bad.length} code(s) — check for typos: ${bad.join(', ')}`));
    }
  });

  csv.addEventListener('click', () => {
    const { rows } = parse();
    if (rows.length === 0) return;
    const blob = new Blob([progressToCsv(rows)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'deeds-not-words-class-progress.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  });

  details.append(summary, help, area, actions, out);
  return details;
}

/** Mission (for branch slots) lookup helper used by main. */
export function findMissionForSlotPath(slot: BranchSlot, path: 'suffragist' | 'suffragette'): MissionDef | undefined {
  return MISSIONS.find((m) => m.slot === slot && m.path === path);
}
