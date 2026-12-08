import type { GameState, MissionId, MissionSlot } from '../types/game';
import { MISSIONS } from './missions';
import { POSTCARDS } from './postcards';

/**
 * v2.2 Class Progress Codes.
 *
 * Each pupil's game can show a short code such as  DNW-ELLA-3F7KQ-PZ1A9-XB2M4-7Q
 * that packs their progress (missions, path choices, quiz score, postcards, meters).
 * The teacher pastes the codes into Teacher Tools to see a class table and download a CSV.
 * Nothing is sent anywhere: the code is just text the pupil copies or reads out.
 */

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32 (no I, L, O, U)
const CODE_VERSION = 1n;
const DATA_CHARS = 15; // 75 bits

const MISSION_ORDER: readonly MissionId[] = MISSIONS.map((m) => m.id);
const POSTCARD_ORDER: readonly string[] = POSTCARDS.map((p) => p.id);

type BranchValue = 'suffragist' | 'suffragette' | undefined;

export interface DecodedProgress {
  name: string;
  completedSlots: MissionSlot[];
  branches: { 2: BranchValue; 4: BranchValue; 6: BranchValue };
  quizAnswered: number;
  quizCorrect: number;
  postcards: number;
  support: number;
  press: number;
  arrests: number;
}

export type ProgressCodeState = Pick<
  GameState,
  | 'pupilName'
  | 'completedSlots'
  | 'branchChoices'
  | 'quizAnswers'
  | 'collectedPostcards'
  | 'publicSupport'
  | 'pressCoverage'
  | 'arrestCount'
>;

function cleanName(raw: string | undefined): string {
  const letters = (raw ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 12);
  return letters.length > 0 ? letters : 'PUPIL';
}

function checksum(text: string): string {
  let h = 7;
  for (let i = 0; i < text.length; i += 1) {
    h = (h * 31 + text.charCodeAt(i)) % 1021;
  }
  return ALPHABET[Math.floor(h / 32) % 32] + ALPHABET[h % 32];
}

function branchBits(v: BranchValue): bigint {
  return v === 'suffragist' ? 1n : v === 'suffragette' ? 2n : 0n;
}

function bitsToBranch(v: bigint): BranchValue {
  return v === 1n ? 'suffragist' : v === 2n ? 'suffragette' : undefined;
}

class BitWriter {
  value = 0n;
  private shift = 0n;
  write(v: bigint | number, bits: number): void {
    const big = BigInt(v) & ((1n << BigInt(bits)) - 1n);
    this.value |= big << this.shift;
    this.shift += BigInt(bits);
  }
}

class BitReader {
  private shift = 0n;
  constructor(private readonly value: bigint) {}
  read(bits: number): bigint {
    const mask = (1n << BigInt(bits)) - 1n;
    const v = (this.value >> this.shift) & mask;
    this.shift += BigInt(bits);
    return v;
  }
}

function clampInt(v: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(max, Math.round(v)));
}

export function encodeProgressCode(state: ProgressCodeState): string {
  const w = new BitWriter();
  w.write(CODE_VERSION, 3);

  let slotMask = 0;
  for (const s of state.completedSlots) {
    if (s >= 1 && s <= 9) slotMask |= 1 << (s - 1);
  }
  w.write(slotMask, 9);

  w.write(branchBits(state.branchChoices[2]), 2);
  w.write(branchBits(state.branchChoices[4]), 2);
  w.write(branchBits(state.branchChoices[6]), 2);

  let answered = 0;
  let correct = 0;
  const answers = state.quizAnswers ?? {};
  MISSION_ORDER.forEach((id, i) => {
    const a = answers[id];
    if (typeof a === 'boolean') {
      answered |= 1 << i;
      if (a) correct |= 1 << i;
    }
  });
  w.write(answered, 12);
  w.write(correct, 12);

  let postcardMask = 0;
  const collected = new Set(state.collectedPostcards);
  POSTCARD_ORDER.forEach((id, i) => {
    if (collected.has(id)) postcardMask |= 1 << i;
  });
  w.write(postcardMask, 12);

  w.write(clampInt(state.publicSupport, 100), 7);
  w.write(clampInt(state.pressCoverage, 100), 7);
  w.write(clampInt(state.arrestCount, 31), 5);
  // 4 spare bits (75 total) for future use
  w.write(0, 4);

  let data = '';
  let v = w.value;
  for (let i = 0; i < DATA_CHARS; i += 1) {
    data = ALPHABET[Number(v & 31n)] + data;
    v >>= 5n;
  }

  const name = cleanName(state.pupilName);
  const chk = checksum(`${name}${data}`);
  return `DNW-${name}-${data.slice(0, 5)}-${data.slice(5, 10)}-${data.slice(10, 15)}-${chk}`;
}

function normaliseChar(c: string): string {
  if (c === 'I' || c === 'L') return '1';
  if (c === 'O') return '0';
  return c;
}

/** Returns null for anything that is not a valid code (typos are caught by the checksum). */
export function decodeProgressCode(raw: string): DecodedProgress | null {
  if (typeof raw !== 'string') return null;
  const parts = raw
    .toUpperCase()
    .replace(/\s+/g, '')
    .split('-')
    .filter((p) => p.length > 0);
  if (parts.length !== 6 || parts[0] !== 'DNW') return null;

  const name = parts[1].replace(/[^A-Z]/g, '');
  if (!name) return null;
  const data = (parts[2] + parts[3] + parts[4]).split('').map(normaliseChar).join('');
  const chk = parts[5].split('').map(normaliseChar).join('');
  if (data.length !== DATA_CHARS || chk.length !== 2) return null;
  if (checksum(`${name}${data}`) !== chk) return null;

  let v = 0n;
  for (const c of data) {
    const idx = ALPHABET.indexOf(c);
    if (idx < 0) return null;
    v = (v << 5n) | BigInt(idx);
  }

  const r = new BitReader(v);
  if (r.read(3) !== CODE_VERSION) return null;
  const slotMask = Number(r.read(9));
  const b2 = bitsToBranch(r.read(2));
  const b4 = bitsToBranch(r.read(2));
  const b6 = bitsToBranch(r.read(2));
  const answered = Number(r.read(12));
  const correct = Number(r.read(12));
  const postcardMask = Number(r.read(12));
  const support = Number(r.read(7));
  const press = Number(r.read(7));
  const arrests = Number(r.read(5));

  const completedSlots: MissionSlot[] = [];
  for (let s = 1; s <= 9; s += 1) {
    if (slotMask & (1 << (s - 1))) completedSlots.push(s as MissionSlot);
  }
  const popcount = (n: number): number => {
    let c = 0;
    let x = n;
    while (x) {
      c += x & 1;
      x >>>= 1;
    }
    return c;
  };

  return {
    name: name.charAt(0) + name.slice(1).toLowerCase(),
    completedSlots,
    branches: { 2: b2, 4: b4, 6: b6 },
    quizAnswered: popcount(answered),
    quizCorrect: popcount(correct & answered),
    postcards: popcount(postcardMask),
    support: Math.min(100, support),
    press: Math.min(100, press),
    arrests,
  };
}

function branchLabel(v: BranchValue): string {
  return v === 'suffragist' ? 'Suffragist' : v === 'suffragette' ? 'Suffragette' : '—';
}

export function describeBranches(p: DecodedProgress): string {
  return `M2 ${branchLabel(p.branches[2])} • M4 ${branchLabel(p.branches[4])} • M6 ${branchLabel(p.branches[6])}`;
}

/** Builds a spreadsheet-friendly CSV (opens in Google Sheets / Excel). */
export function progressToCsv(rows: readonly DecodedProgress[]): string {
  const esc = (s: string | number): string => {
    const str = String(s);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const header = [
    'Name',
    'Missions done (of 9)',
    'Mission 2 path',
    'Mission 4 path',
    'Mission 6 path',
    'Quiz correct',
    'Quiz answered',
    'Postcards (of 12)',
    'Public Support %',
    'Press Coverage %',
    'Arrests',
  ];
  const lines = [header.join(',')];
  for (const p of rows) {
    lines.push(
      [
        p.name,
        p.completedSlots.length,
        branchLabel(p.branches[2]),
        branchLabel(p.branches[4]),
        branchLabel(p.branches[6]),
        p.quizCorrect,
        p.quizAnswered,
        p.postcards,
        p.support,
        p.press,
        p.arrests,
      ]
        .map(esc)
        .join(','),
    );
  }
  return lines.join('\n');
}
