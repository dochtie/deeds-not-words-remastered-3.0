import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { expect, type Locator, type Page, type Request, type Response, type ConsoleMessage } from '@playwright/test';

// ============================================================================
// 1. Contract H Locked Types, Constants & Verbatim data-testid Catalog
//    (Zero imports from src/ — 100% opaque-box!)
// ============================================================================

export const SAVE_STORAGE_KEY = 'deeds_not_words_save_v1';
export const WORLD_PLAYABLE_LIMIT = 290;

export type DistrictId =
  | 'princes_parade'
  | 'fleet_press'
  | 'wspu_hq'
  | 'market_square'
  | 'royal_mile'
  | 'parliament_square';

export type VehicleKind = 'bicycle' | 'motorcar' | 'delivery_van' | 'tram';
export type RadioStation = 'march_of_women' | 'edwardian_ragtime' | 'city_ambience' | 'off';
export type ScreenMode =
  | 'title'
  | 'playing'
  | 'briefing'
  | 'newspaper'
  | 'scrapbook'
  | 'report'
  | 'pause';
export type AlertStars = 0 | 1 | 2 | 3 | 4 | 5;
export type MissionSlot = 1 | 2 | 3 | 4 | 5 | 6;
export type SashColor = 'wspu_tricolour' | 'suffragist_r_w_g' | 'scottish_tartan';
export type OutfitStyle = 'coat_hat' | 'blouse_boater' | 'tweed_cap';

export type MissionId =
  | 'm1_hot_off_press'
  | 'm2_suffragist'
  | 'm2_suffragette'
  | 'm3_deeds_on_skyline'
  | 'm4_suffragist'
  | 'm4_suffragette'
  | 'm5_breaking_cordon'
  | 'm6_grand_march';

export type TeacherJumpTestId =
  | 'teacher-jump-m1'
  | 'teacher-jump-m2a'
  | 'teacher-jump-m2b'
  | 'teacher-jump-m3'
  | 'teacher-jump-m4a'
  | 'teacher-jump-m4b'
  | 'teacher-jump-m5'
  | 'teacher-jump-m6';

export type QcScreenshotName =
  | '01_title_screen'
  | '02_gameplay_3d'
  | '03_mission_briefing'
  | '04_newspaper_frontpage'
  | '05_m6_grand_march'
  | '06_strategy_report_card'
  | '07_dyslexia_1280x720'
  | '08_scrapbook_12_cards'
  | '09_pause_teacher_tools';

/**
 * Exact 23-field read-only frozen telemetry snapshot (Contract H).
 */
export interface DnwTelemetrySnapshot {
  readonly screen: ScreenMode;
  readonly paused: boolean;
  readonly playerPos: Readonly<{ x: number; z: number }>;
  readonly currentDistrict: DistrictId;
  readonly activeVehicleKind: VehicleKind | null;
  readonly publicSupport: number;
  readonly pressCoverage: number;
  readonly alertStars: AlertStars;
  readonly arrestCount: number;
  readonly activeMissionId: MissionId | null;
  readonly activeStepIndex: number;
  readonly stepProgress: number;
  readonly completedSlots: readonly MissionSlot[];
  readonly collectedPostcardsCount: number;
  readonly marchersRecruited: number;
  readonly radioStation: RadioStation;
  readonly muted: boolean;
  readonly dyslexiaMode: boolean;
  readonly noArrestMode: boolean;
  readonly freeRoamMode: boolean;
  readonly fps: number;
  readonly drawCalls: number;
  readonly webglOk: boolean;
}

/**
 * Public localStorage schema (PersistedSaveV1) for testing browser persistence
 * and corruption recovery cleanly without touching application internals.
 */
export interface PersistedSaveV1Seed {
  version: 1;
  customization: {
    sashColor: SashColor;
    outfitStyle: OutfitStyle;
  };
  publicSupport: number;
  pressCoverage: number;
  completedMissions: MissionId[];
  completedSlots: MissionSlot[];
  branchChoices: Partial<Record<2 | 4, 'suffragist' | 'suffragette'>>;
  collectedPostcards: string[];
  arrestCount: number;
  marchersRecruited: number;
  accessibility: {
    dyslexiaMode: boolean;
    readAloudEnabled: boolean;
    muted: boolean;
    touchControls: 'auto' | 'on' | 'off';
    noArrestMode: boolean;
    freeRoamMode: boolean;
  };
}

/**
 * Verbatim Contract H data-testid catalog (all 72 explicit selectors).
 */
export const TEST_IDS = {
  // Title & Setup (10)
  titleScreen: 'title-screen',
  titleSplashImg: 'title-splash-img',
  btnPlayGame: 'btn-play-game',
  btnNewCampaign: 'btn-new-campaign',
  selectSashWspu: 'select-sash-wspu',
  selectSashSuffragist: 'select-sash-suffragist',
  selectSashTartan: 'select-sash-tartan',
  selectOutfitCoat: 'select-outfit-coat',
  selectOutfitBoater: 'select-outfit-boater',
  selectOutfitTweed: 'select-outfit-tweed',

  // Canvas & HUD (18)
  gameCanvas: 'game-canvas',
  hudRoot: 'hud-root',
  minimapCanvas: 'minimap-canvas',
  hudDistrict: 'hud-district',
  hudSupportBar: 'hud-support-bar',
  hudSupportValue: 'hud-support-value',
  hudPressBar: 'hud-press-bar',
  hudPressValue: 'hud-press-value',
  hudAlertStars: 'hud-alert-stars',
  hudObjective: 'hud-objective',
  hudPrompt: 'hud-prompt',
  hudRadioLabel: 'hud-radio-label',
  btnRadioCycle: 'btn-radio-cycle',
  btnMuteToggle: 'btn-mute-toggle',
  btnOpenScrapbook: 'btn-open-scrapbook',
  btnOpenPause: 'btn-open-pause',
  hudToast: 'hud-toast',
  touchControls: 'touch-controls',

  // Briefing Modal (8)
  modalBriefing: 'modal-briefing',
  briefingPortrait: 'briefing-portrait',
  briefingTitle: 'briefing-title',
  briefingBadge: 'briefing-badge',
  btnBriefingReadAloud: 'btn-briefing-read-aloud',
  btnBriefingAccept: 'btn-briefing-accept',
  btnBranchSuffragist: 'btn-branch-suffragist',
  btnBranchSuffragette: 'btn-branch-suffragette',

  // Newspaper Modal (6)
  modalNewspaper: 'modal-newspaper',
  newspaperHeadline: 'newspaper-headline',
  newspaperSubheadline: 'newspaper-subheadline',
  newspaperBody: 'newspaper-body',
  btnNewspaperReadAloud: 'btn-newspaper-read-aloud',
  btnNewspaperContinue: 'btn-newspaper-continue',

  // Scrapbook Modal (3 + dynamic cards)
  modalScrapbook: 'modal-scrapbook',
  scrapbookCount: 'scrapbook-count',
  btnScrapbookClose: 'btn-scrapbook-close',

  // Report Card Modal (11)
  modalReport: 'modal-report',
  reportProfile: 'report-profile',
  reportSupport: 'report-support',
  reportPress: 'report-press',
  reportArrests: 'report-arrests',
  reportPostcards: 'report-postcards',
  reportMarchers: 'report-marchers',
  reportCfePrompts: 'report-cfe-prompts',
  btnReportReadAloud: 'btn-report-read-aloud',
  btnReportPrint: 'btn-report-print',
  btnReportContinue: 'btn-report-continue',

  // Pause & Teacher Tools (16)
  modalPause: 'modal-pause',
  btnResumeGame: 'btn-resume-game',
  toggleDyslexia: 'toggle-dyslexia',
  toggleMute: 'toggle-mute',
  toggleNoArrest: 'toggle-no-arrest',
  toggleFreeRoam: 'toggle-free-roam',
  teacherJumpM1: 'teacher-jump-m1',
  teacherJumpM2a: 'teacher-jump-m2a',
  teacherJumpM2b: 'teacher-jump-m2b',
  teacherJumpM3: 'teacher-jump-m3',
  teacherJumpM4a: 'teacher-jump-m4a',
  teacherJumpM4b: 'teacher-jump-m4b',
  teacherJumpM5: 'teacher-jump-m5',
  teacherJumpM6: 'teacher-jump-m6',
  btnTeacherOpenReport: 'btn-teacher-open-report',
  btnTeacherResetSave: 'btn-teacher-reset-save',
} as const;

export function scrapbookCardTestId(id: string): string {
  return `scrapbook-card-${id}`;
}

export const ALL_TEACHER_JUMP_IDS: readonly TeacherJumpTestId[] = [
  TEST_IDS.teacherJumpM1,
  TEST_IDS.teacherJumpM2a,
  TEST_IDS.teacherJumpM2b,
  TEST_IDS.teacherJumpM3,
  TEST_IDS.teacherJumpM4a,
  TEST_IDS.teacherJumpM4b,
  TEST_IDS.teacherJumpM5,
  TEST_IDS.teacherJumpM6,
];

export const REQUIRED_ART_ASSETS: ReadonlyArray<{ filename: string; maxBytes: number }> = [
  { filename: 'title_splash.png', maxBytes: 450 * 1024 },
  { filename: 'portrait_pankhurst.png', maxBytes: 150 * 1024 },
  { filename: 'portrait_inglis.png', maxBytes: 150 * 1024 },
  { filename: 'portrait_dunlop.png', maxBytes: 150 * 1024 },
  { filename: 'portrait_macleod.png', maxBytes: 150 * 1024 },
  { filename: 'poster_votes.png', maxBytes: 150 * 1024 },
];

export const VALID_DISTRICTS: readonly DistrictId[] = [
  'princes_parade',
  'fleet_press',
  'wspu_hq',
  'market_square',
  'royal_mile',
  'parliament_square',
];

export const VALID_RADIO_STATIONS: readonly RadioStation[] = [
  'march_of_women',
  'edwardian_ragtime',
  'city_ambience',
  'off',
];

export const PROHIBITED_VIOLENCE_RE =
  /\b(wasted|gun|guns|pistol|rifle|shotgun|ammo|weapon|weapons|knife|blade|stab|shoot|shooting|kill|killed|killing|murder|blood|gore|bleeding|health\s*bar|hit\s*points|carjack|firebomb|arson|explosive|explosives)\b/i;

export function buildSeedSave(overrides: Partial<PersistedSaveV1Seed> = {}): PersistedSaveV1Seed {
  return {
    version: 1,
    customization: {
      sashColor: 'wspu_tricolour',
      outfitStyle: 'coat_hat',
      ...overrides.customization,
    },
    publicSupport: overrides.publicSupport ?? 20,
    pressCoverage: overrides.pressCoverage ?? 15,
    completedMissions: overrides.completedMissions ?? [],
    completedSlots: overrides.completedSlots ?? [],
    branchChoices: overrides.branchChoices ?? {},
    collectedPostcards: overrides.collectedPostcards ?? [],
    arrestCount: overrides.arrestCount ?? 0,
    marchersRecruited: overrides.marchersRecruited ?? 0,
    accessibility: {
      dyslexiaMode: false,
      readAloudEnabled: true,
      muted: false,
      touchControls: 'auto',
      noArrestMode: false,
      freeRoamMode: false,
      ...overrides.accessibility,
    },
  };
}

// ============================================================================
// 2. Runtime Diagnostics & Local-Only Asset Auditing
// ============================================================================

export interface FailedRequestRecord {
  url: string;
  method: string;
  status?: number;
  failureText?: string;
}

export interface DiagnosticsCollector {
  readonly consoleErrors: string[];
  readonly webglErrors: string[];
  readonly pageErrors: string[];
  readonly failedRequests: FailedRequestRecord[];
  readonly externalRequests: string[];
  readonly observedAssetResponses: Map<string, { url: string; status: number; contentType: string }>;
  clear(): void;
  detach(): void;
}

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const WEBGL_ERROR_RE =
  /webglcontextlost|webgl:\s*invalid|three\.webglrenderer.*error|error creating webgl context|shader.*error/i;

export function attachDiagnostics(page: Page): DiagnosticsCollector {
  const consoleErrors: string[] = [];
  const webglErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: FailedRequestRecord[] = [];
  const externalRequests: string[] = [];
  const observedAssetResponses = new Map<string, { url: string; status: number; contentType: string }>();

  const allowedHosts = new Set(LOCAL_HOSTNAMES);
  const envBase = process.env.BASE_URL?.trim();
  if (envBase) {
    try {
      allowedHosts.add(new URL(envBase).hostname.toLowerCase());
    } catch {
      // Ignore malformed env URL; default localhost allowlist remains active
    }
  }

  const onConsole = (msg: ConsoleMessage) => {
    const type = msg.type();
    const text = msg.text();
    if (type === 'error') {
      consoleErrors.push(text);
    }
    if ((type === 'error' || type === 'warning') && WEBGL_ERROR_RE.test(text)) {
      webglErrors.push(`[${type}] ${text}`);
    }
  };

  const onPageError = (err: Error) => {
    pageErrors.push(err.stack || err.message || String(err));
  };

  const onRequest = (req: Request) => {
    const url = req.url();
    if (url.startsWith('http://') || url.startsWith('https://')) {
      try {
        const parsed = new URL(url);
        if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
          externalRequests.push(url);
        }
      } catch {
        externalRequests.push(url);
      }
    }
  };

  // When the page reloads (e.g. gotoApp's clearSave), the browser cancels downloads still in
  // flight, such as the larger 3D models streaming in. Those cancellations are not failures.
  let lastNavigationAt = 0;
  const onNavigationRequest = (req: Request) => {
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) lastNavigationAt = Date.now();
  };

  const onRequestFailed = (req: Request) => {
    const failureText = req.failure()?.errorText ?? 'unknown failure';
    // Ignore benign browser-aborted navigations on reload/close
    if (failureText === 'net::ERR_ABORTED' && req.isNavigationRequest()) {
      return;
    }
    if (failureText === 'net::ERR_ABORTED' && Date.now() - lastNavigationAt < 1500) {
      return;
    }
    failedRequests.push({
      url: req.url(),
      method: req.method(),
      failureText,
    });
  };

  const onResponse = (res: Response) => {
    const url = res.url();
    const status = res.status();
    if (status >= 400) {
      failedRequests.push({
        url,
        method: res.request().method(),
        status,
      });
    }
    const artMatch = url.match(/assets\/art\/([^/?#]+\.png)/i);
    if (artMatch) {
      observedAssetResponses.set(artMatch[1], {
        url,
        status,
        contentType: res.headers()['content-type'] ?? '',
      });
    }
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('request', onNavigationRequest);
  page.on('request', onRequest);
  page.on('requestfailed', onRequestFailed);
  page.on('response', onResponse);

  return {
    consoleErrors,
    webglErrors,
    pageErrors,
    failedRequests,
    externalRequests,
    observedAssetResponses,
    clear() {
      consoleErrors.length = 0;
      webglErrors.length = 0;
      pageErrors.length = 0;
      failedRequests.length = 0;
      externalRequests.length = 0;
      observedAssetResponses.clear();
    },
    detach() {
      page.off('console', onConsole);
      page.off('pageerror', onPageError);
      page.off('request', onNavigationRequest);
      page.off('request', onRequest);
      page.off('requestfailed', onRequestFailed);
      page.off('response', onResponse);
    },
  };
}

export function expectZeroRuntimeErrors(
  diag: DiagnosticsCollector,
  opts?: { ignoreConsolePatterns?: RegExp[]; ignoreWebglErrors?: boolean }
): void {
  const ignore = opts?.ignoreConsolePatterns ?? [];
  const filteredConsole = diag.consoleErrors.filter(
    (entry) => !ignore.some((re) => re.test(entry))
  );
  const webgl = opts?.ignoreWebglErrors ? [] : diag.webglErrors;

  const problems: string[] = [];
  if (filteredConsole.length > 0) {
    problems.push(`Console errors (${filteredConsole.length}):\n  - ${filteredConsole.join('\n  - ')}`);
  }
  if (diag.pageErrors.length > 0) {
    problems.push(`Uncaught pageerrors (${diag.pageErrors.length}):\n  - ${diag.pageErrors.join('\n  - ')}`);
  }
  if (webgl.length > 0) {
    problems.push(`WebGL errors (${webgl.length}):\n  - ${webgl.join('\n  - ')}`);
  }
  if (diag.failedRequests.length > 0) {
    problems.push(
      `Failed requests (${diag.failedRequests.length}):\n  - ${diag.failedRequests
        .map((r) => `${r.method} ${r.url} (${r.status ?? r.failureText})`)
        .join('\n  - ')}`
    );
  }
  if (diag.externalRequests.length > 0) {
    problems.push(`External CDN/host requests (${diag.externalRequests.length}):\n  - ${diag.externalRequests.join('\n  - ')}`);
  }

  expect(problems, problems.join('\n\n')).toEqual([]);
}

export async function expectLocalOnlyAssets(
  page: Page,
  diag: DiagnosticsCollector,
  opts?: { checkSizeBudgets?: boolean }
): Promise<void> {
  expect(diag.externalRequests, `External hosts must never be requested: ${diag.externalRequests.join(', ')}`).toEqual([]);
  expect(
    diag.failedRequests,
    `Local asset requests must not fail: ${JSON.stringify(diag.failedRequests)}`
  ).toEqual([]);

  const baseUrl = page.url();
  for (const asset of REQUIRED_ART_ASSETS) {
    const resolvedUrl = new URL(`./assets/art/${asset.filename}`, baseUrl).toString();
    const res = await page.request.get(resolvedUrl);
    expect(res.status(), `Expected HTTP 200 for ${resolvedUrl}`).toBe(200);
    const contentType = (res.headers()['content-type'] ?? '').toLowerCase();
    expect(contentType, `Expected image/png Content-Type for ${asset.filename}`).toContain('image/png');

    const body = await res.body();
    expect(body.length, `Expected non-empty PNG for ${asset.filename}`).toBeGreaterThan(100);
    // Verify PNG magic signature: 89 50 4E 47
    expect(
      [body[0], body[1], body[2], body[3]],
      `Expected valid PNG magic bytes for ${asset.filename}`
    ).toEqual([0x89, 0x50, 0x4e, 0x47]);

    if (opts?.checkSizeBudgets !== false) {
      expect(
        body.length,
        `${asset.filename} (${body.length} bytes) exceeds Chromebook budget (${asset.maxBytes} bytes)`
      ).toBeLessThanOrEqual(asset.maxBytes);
    }
  }
}

// ============================================================================
// 3. Pure-Node PNG Decoder & Canvas Non-Blank / Diff Assertions
//    (Uses Playwright screenshot buffers — never browser canvas data-URL readbacks!)
// ============================================================================

export interface PngRenderStats {
  width: number;
  height: number;
  byteLength: number;
  sampledPixels: number;
  uniqueColorBuckets: number;
  lumaSpread: number;
  nonBlank: boolean;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function readUInt32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) >>> 0) +
    (buf[offset + 1] << 16) +
    (buf[offset + 2] << 8) +
    buf[offset + 3]
  );
}

export function decodePngRgba(png: Uint8Array): { width: number; height: number; rgba: Uint8Array } {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.length < 33) {
    throw new Error(`Invalid PNG buffer: too small (${png.length} bytes)`);
  }
  for (let i = 0; i < 8; i++) {
    if (png[i] !== sig[i]) {
      throw new Error(`Invalid PNG signature at byte ${i}`);
    }
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks: Uint8Array[] = [];

  let offset = 8;
  while (offset + 8 <= png.length) {
    const length = readUInt32BE(png, offset);
    const type = String.fromCharCode(
      png[offset + 4],
      png[offset + 5],
      png[offset + 6],
      png[offset + 7]
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > png.length) break;

    if (type === 'IHDR') {
      width = readUInt32BE(png, dataStart);
      height = readUInt32BE(png, dataStart + 4);
      bitDepth = png[dataStart + 8];
      colorType = png[dataStart + 9];
      interlace = png[dataStart + 12];
    } else if (type === 'IDAT') {
      idatChunks.push(png.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4; // skip CRC
  }

  if (width <= 0 || height <= 0 || bitDepth !== 8 || interlace !== 0) {
    throw new Error(
      `Unsupported PNG header: ${width}x${height} bitDepth=${bitDepth} colorType=${colorType} interlace=${interlace}`
    );
  }

  const bpp =
    colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 ? 1 : 0;
  if (bpp === 0) {
    throw new Error(`Unsupported PNG colorType=${colorType}`);
  }

  const totalIdatLen = idatChunks.reduce((sum, c) => sum + c.length, 0);
  const compressed = new Uint8Array(totalIdatLen);
  let pos = 0;
  for (const chunk of idatChunks) {
    compressed.set(chunk, pos);
    pos += chunk.length;
  }

  const raw = zlib.inflateSync(compressed);
  const stride = width * bpp;
  const recon = new Uint8Array(height * stride);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    const prevRow = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const val = raw[srcRow + x];
      const left = x >= bpp ? recon[dstRow + x - bpp] : 0;
      const up = y > 0 ? recon[prevRow + x] : 0;
      const upLeft = y > 0 && x >= bpp ? recon[prevRow + x - bpp] : 0;

      let out = val;
      switch (filter) {
        case 0:
          out = val;
          break;
        case 1:
          out = (val + left) & 0xff;
          break;
        case 2:
          out = (val + up) & 0xff;
          break;
        case 3:
          out = (val + ((left + up) >> 1)) & 0xff;
          break;
        case 4:
          out = (val + paethPredictor(left, up, upLeft)) & 0xff;
          break;
        default:
          throw new Error(`Unsupported PNG filter type ${filter} on row ${y}`);
      }
      recon[dstRow + x] = out;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const srcIdx = y * stride + x * bpp;
      const dstIdx = (y * width + x) * 4;
      if (colorType === 6) {
        rgba[dstIdx] = recon[srcIdx];
        rgba[dstIdx + 1] = recon[srcIdx + 1];
        rgba[dstIdx + 2] = recon[srcIdx + 2];
        rgba[dstIdx + 3] = recon[srcIdx + 3];
      } else if (colorType === 2) {
        rgba[dstIdx] = recon[srcIdx];
        rgba[dstIdx + 1] = recon[srcIdx + 1];
        rgba[dstIdx + 2] = recon[srcIdx + 2];
        rgba[dstIdx + 3] = 255;
      } else if (colorType === 4) {
        const g = recon[srcIdx];
        rgba[dstIdx] = g;
        rgba[dstIdx + 1] = g;
        rgba[dstIdx + 2] = g;
        rgba[dstIdx + 3] = recon[srcIdx + 1];
      } else {
        const g = recon[srcIdx];
        rgba[dstIdx] = g;
        rgba[dstIdx + 1] = g;
        rgba[dstIdx + 2] = g;
        rgba[dstIdx + 3] = 255;
      }
    }
  }

  return { width, height, rgba };
}

export function analyzePngBuffer(png: Uint8Array): PngRenderStats {
  const { width, height, rgba } = decodePngRgba(png);
  const stride = Math.max(1, Math.min(8, Math.floor(Math.min(width, height) / 16)));
  const buckets = new Set<number>();
  let minLuma = 255;
  let maxLuma = 0;
  let sampledPixels = 0;

  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const idx = (y * width + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const a = rgba[idx + 3];
      if (a === 0) continue;
      sampledPixels += 1;
      buckets.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (luma < minLuma) minLuma = luma;
      if (luma > maxLuma) maxLuma = luma;
    }
  }

  const lumaSpread = sampledPixels > 0 ? maxLuma - minLuma : 0;
  return {
    width,
    height,
    byteLength: png.length,
    sampledPixels,
    uniqueColorBuckets: buckets.size,
    lumaSpread,
    nonBlank: buckets.size >= 8 && lumaSpread >= 20,
  };
}

export async function expectCanvasRendered(
  page: Page,
  opts?: {
    testId?: string;
    minWidth?: number;
    minHeight?: number;
    minUniqueColors?: number;
    minLumaSpread?: number;
  }
): Promise<{ buffer: Uint8Array; stats: PngRenderStats }> {
  const locator = page.getByTestId(opts?.testId ?? TEST_IDS.gameCanvas);
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, 'Canvas bounding box must exist').not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(opts?.minWidth ?? 300);
  expect(box!.height).toBeGreaterThanOrEqual(opts?.minHeight ?? 200);

  const buffer = await page.screenshot({
    type: 'png',
    clip: { x: box!.x, y: box!.y, width: box!.width, height: box!.height },
    animations: 'disabled',
  });
  const stats = analyzePngBuffer(buffer);
  expect(
    stats.uniqueColorBuckets,
    `Canvas appears blank/flat: ${JSON.stringify(stats)}`
  ).toBeGreaterThanOrEqual(opts?.minUniqueColors ?? 8);
  expect(
    stats.lumaSpread,
    `Canvas luma spread too low (blank/uniform): ${JSON.stringify(stats)}`
  ).toBeGreaterThanOrEqual(opts?.minLumaSpread ?? 20);

  return { buffer, stats };
}

export function comparePngBuffers(
  before: Uint8Array,
  after: Uint8Array
): { changedRatio: number; meanAbsDiff: number } {
  const imgA = decodePngRgba(before);
  const imgB = decodePngRgba(after);
  const w = Math.min(imgA.width, imgB.width);
  const h = Math.min(imgA.height, imgB.height);
  const stride = Math.max(1, Math.min(8, Math.floor(Math.min(w, h) / 24)));

  let total = 0;
  let changed = 0;
  let sumDiff = 0;

  for (let y = 0; y < h; y += stride) {
    for (let x = 0; x < w; x += stride) {
      const idxA = (y * imgA.width + x) * 4;
      const idxB = (y * imgB.width + x) * 4;
      const diff =
        Math.abs(imgA.rgba[idxA] - imgB.rgba[idxB]) +
        Math.abs(imgA.rgba[idxA + 1] - imgB.rgba[idxB + 1]) +
        Math.abs(imgA.rgba[idxA + 2] - imgB.rgba[idxB + 2]);
      total += 1;
      sumDiff += diff / 3;
      if (diff > 18) changed += 1;
    }
  }

  return {
    changedRatio: total > 0 ? changed / total : 0,
    meanAbsDiff: total > 0 ? sumDiff / total : 0,
  };
}

// ============================================================================
// 4. Boot, Telemetry Reading, Invariants & Readiness Helpers
// ============================================================================

export function distance2D(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export async function waitForAnimationFrames(page: Page, count = 2): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let remaining = Math.max(1, n);
        const step = () => {
          remaining -= 1;
          if (remaining <= 0) {
            resolve();
          } else {
            requestAnimationFrame(step);
          }
        };
        requestAnimationFrame(step);
      }),
    count
  );
}

export async function gotoApp(
  page: Page,
  opts?: { path?: string; clearSave?: boolean; seedStorage?: Record<string, string> }
): Promise<void> {
  if (opts?.seedStorage) {
    const entries = Object.entries(opts.seedStorage);
    await page.addInitScript((pairs: [string, string][]) => {
      try {
        const sentinel = '__dnw_e2e_seeded__';
        if (!sessionStorage.getItem(sentinel)) {
          for (const [k, v] of pairs) {
            localStorage.setItem(k, v);
          }
          sessionStorage.setItem(sentinel, '1');
        }
      } catch {
        // Storage may be deliberately blocked in E01 tests
      }
    }, entries);
  }

  await page.goto(opts?.path ?? '/', { waitUntil: 'domcontentloaded' });

  if (opts?.clearSave) {
    await page.evaluate((key) => {
      try {
        localStorage.removeItem(key);
      } catch {
        // Ignore if storage blocked
      }
    }, SAVE_STORAGE_KEY);
    await page.reload({ waitUntil: 'domcontentloaded' });
  }
}

export async function getState(page: Page): Promise<DnwTelemetrySnapshot> {
  const snapshot = await page.evaluate(() => {
    const raw = (window as unknown as { __DNW_STATE__?: unknown }).__DNW_STATE__;
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    return raw;
  });

  if (!snapshot) {
    throw new Error('window.__DNW_STATE__ is missing or not an object (Contract H violation)');
  }
  return snapshot as DnwTelemetrySnapshot;
}

export async function pollState(
  page: Page,
  predicate: (s: DnwTelemetrySnapshot) => boolean,
  opts?: { timeoutMs?: number; intervalMs?: number; label?: string }
): Promise<DnwTelemetrySnapshot> {
  const timeoutMs = opts?.timeoutMs ?? 15_000;
  const intervalMs = opts?.intervalMs ?? 150;
  const deadline = Date.now() + timeoutMs;
  let lastState: DnwTelemetrySnapshot | null = null;
  let lastError: unknown = null;

  while (Date.now() < deadline) {
    try {
      lastState = await getState(page);
      if (predicate(lastState)) {
        return lastState;
      }
    } catch (err) {
      lastError = err;
    }
    await page.waitForTimeout(intervalMs);
  }

  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for telemetry condition${opts?.label ? ` (${opts.label})` : ''}.\n` +
      `Last state: ${lastState ? JSON.stringify(lastState) : `unavailable (${String(lastError)})`}`
  );
}

export function assertTelemetryInvariants(state: DnwTelemetrySnapshot): void {
  expect(Number.isFinite(state.playerPos.x), `playerPos.x must be finite: ${state.playerPos.x}`).toBe(true);
  expect(Number.isFinite(state.playerPos.z), `playerPos.z must be finite: ${state.playerPos.z}`).toBe(true);
  expect(
    Math.abs(state.playerPos.x),
    `playerPos.x out of playable bounds [-${WORLD_PLAYABLE_LIMIT}, +${WORLD_PLAYABLE_LIMIT}]: ${state.playerPos.x}`
  ).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT + 0.5);
  expect(
    Math.abs(state.playerPos.z),
    `playerPos.z out of playable bounds [-${WORLD_PLAYABLE_LIMIT}, +${WORLD_PLAYABLE_LIMIT}]: ${state.playerPos.z}`
  ).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT + 0.5);

  expect(VALID_DISTRICTS).toContain(state.currentDistrict);
  expect(VALID_RADIO_STATIONS).toContain(state.radioStation);

  expect(Number.isFinite(state.publicSupport)).toBe(true);
  expect(state.publicSupport).toBeGreaterThanOrEqual(0);
  expect(state.publicSupport).toBeLessThanOrEqual(100);

  expect(Number.isFinite(state.pressCoverage)).toBe(true);
  expect(state.pressCoverage).toBeGreaterThanOrEqual(0);
  expect(state.pressCoverage).toBeLessThanOrEqual(100);

  expect(Number.isInteger(state.alertStars)).toBe(true);
  expect(state.alertStars).toBeGreaterThanOrEqual(0);
  expect(state.alertStars).toBeLessThanOrEqual(5);

  expect(state.arrestCount).toBeGreaterThanOrEqual(0);
  expect(state.collectedPostcardsCount).toBeGreaterThanOrEqual(0);
  expect(state.collectedPostcardsCount).toBeLessThanOrEqual(12);
  expect(state.marchersRecruited).toBeGreaterThanOrEqual(0);
  expect(Array.isArray(state.completedSlots)).toBe(true);
}

export async function waitForTitleReady(
  page: Page,
  timeoutMs = 30_000
): Promise<DnwTelemetrySnapshot> {
  await expect(page.getByTestId(TEST_IDS.titleScreen)).toBeVisible({ timeout: timeoutMs });
  await expect(page.getByTestId(TEST_IDS.btnPlayGame)).toBeVisible({ timeout: timeoutMs });

  const splash = page.getByTestId(TEST_IDS.titleSplashImg);
  await expect(splash).toBeVisible({ timeout: timeoutMs });
  await expect
    .poll(
      async () =>
        splash.evaluate((img) => {
          const el = img as HTMLImageElement;
          return Boolean(el.complete && el.naturalWidth > 0);
        }),
      { timeout: timeoutMs, message: 'title-splash-img failed to decode' }
    )
    .toBe(true);

  return pollState(page, (s) => s.screen === 'title', {
    timeoutMs,
    label: 'screen === title',
  });
}

export async function acceptBriefingIfOpen(page: Page, timeoutMs = 4_000): Promise<boolean> {
  const modal = page.getByTestId(TEST_IDS.modalBriefing);
  const visible = await modal.isVisible().catch(() => false);
  if (!visible) {
    // Check briefly if screen transitioned to briefing
    const state = await getState(page).catch(() => null);
    if (!state || state.screen !== 'briefing') {
      return false;
    }
    await expect(modal).toBeVisible({ timeout: timeoutMs });
  }

  const acceptBtn = page.getByTestId(TEST_IDS.btnBriefingAccept);
  if (await acceptBtn.isVisible().catch(() => false)) {
    await acceptBtn.click();
  } else {
    const suffragistBtn = page.getByTestId(TEST_IDS.btnBranchSuffragist);
    if (await suffragistBtn.isVisible().catch(() => false)) {
      await suffragistBtn.click();
    }
  }

  await expect(modal).toBeHidden({ timeout: 10_000 });
  await pollState(page, (s) => s.screen === 'playing', {
    timeoutMs: 15_000,
    label: 'playing after accepting briefing',
  });
  return true;
}

export async function dismissNewspaperIfOpen(page: Page, waitAppearMs = 1_500): Promise<boolean> {
  const modal = page.getByTestId(TEST_IDS.modalNewspaper);
  try {
    await modal.waitFor({ state: 'visible', timeout: waitAppearMs });
  } catch {
    return false;
  }

  const continueBtn = page.getByTestId(TEST_IDS.btnNewspaperContinue);
  await expect(continueBtn).toBeVisible({ timeout: 10_000 });
  await expect(continueBtn).toBeEnabled({ timeout: 10_000 });

  // Respect newspaper spin-in animation guard by retrying click until modal closes
  await expect(async () => {
    if (await modal.isVisible()) {
      await continueBtn.click();
    }
    await expect(modal).toBeHidden({ timeout: 1_500 });
  }).toPass({ timeout: 10_000, intervals: [250, 400, 500] });

  // v2.2: a finished mission is followed by a short quiz, a "why this path?" prompt and reward cards
  await dismissLearningScreensIfOpen(page);
  return true;
}

/** v2.2: clicks through the post-mission quiz, path-reason prompt, reward cards and postcard pop-ups. */
export async function dismissLearningScreensIfOpen(page: Page, waitAppearMs = 1_200): Promise<number> {
  const anyScreen = page.locator(
    '[data-testid="modal-quiz"], [data-testid="modal-reason"], [data-testid="modal-unlock"], [data-testid="modal-postcard"]'
  );
  let dismissed = 0;
  for (let i = 0; i < 8; i += 1) {
    try {
      await anyScreen.first().waitFor({ state: 'visible', timeout: waitAppearMs });
    } catch {
      break;
    }
    if (await page.getByTestId('modal-quiz').isVisible().catch(() => false)) {
      await page.getByTestId('quiz-option-1').click();
      await page.getByTestId('btn-quiz-continue').click();
    } else if (await page.getByTestId('modal-reason').isVisible().catch(() => false)) {
      await page.getByTestId('btn-reason-skip').click();
    } else if (await page.getByTestId('modal-unlock').isVisible().catch(() => false)) {
      await page.getByTestId('btn-unlock-later').click();
    } else if (await page.getByTestId('modal-postcard').isVisible().catch(() => false)) {
      await page.getByTestId('btn-postcard-continue').click();
    }
    dismissed += 1;
  }
  return dismissed;
}

export async function ensureGameFocus(page: Page): Promise<void> {
  await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (
      active &&
      (active.tagName === 'BUTTON' ||
        active.tagName === 'INPUT' ||
        active.tagName === 'SELECT' ||
        active.tagName === 'TEXTAREA')
    ) {
      active.blur();
    }
  });
}

export async function waitForPlayingReady(
  page: Page,
  opts?: { timeoutMs?: number; verifyNonBlankCanvas?: boolean }
): Promise<DnwTelemetrySnapshot> {
  const timeoutMs = opts?.timeoutMs ?? 30_000;
  const state = await pollState(
    page,
    (s) => s.screen === 'playing' && s.webglOk === true && s.paused === false,
    { timeoutMs, label: 'screen === playing && webglOk === true' }
  );

  await expect(page.getByTestId(TEST_IDS.gameCanvas)).toBeVisible({ timeout: timeoutMs });
  await expect(page.getByTestId(TEST_IDS.hudRoot)).toBeVisible({ timeout: timeoutMs });
  await waitForAnimationFrames(page, 3);

  if (opts?.verifyNonBlankCanvas !== false) {
    await expectCanvasRendered(page);
  }

  await ensureGameFocus(page);
  return getState(page).catch(() => state);
}

export async function startNewGame(
  page: Page,
  opts?: {
    sashTestId?: 'select-sash-wspu' | 'select-sash-suffragist' | 'select-sash-tartan';
    outfitTestId?: 'select-outfit-coat' | 'select-outfit-boater' | 'select-outfit-tweed';
    forceNewCampaign?: boolean;
    acceptBriefing?: boolean;
    verifyCanvas?: boolean;
  }
): Promise<DnwTelemetrySnapshot> {
  await waitForTitleReady(page);

  if (opts?.sashTestId) {
    await page.getByTestId(opts.sashTestId).click();
  }
  if (opts?.outfitTestId) {
    await page.getByTestId(opts.outfitTestId).click();
  }

  const newCampaignBtn = page.getByTestId(TEST_IDS.btnNewCampaign);
  if (opts?.forceNewCampaign && (await newCampaignBtn.isVisible().catch(() => false))) {
    await newCampaignBtn.click();
  } else {
    await page.getByTestId(TEST_IDS.btnPlayGame).click();
  }

  const postStart = await pollState(
    page,
    (s) => s.screen === 'playing' || s.screen === 'briefing',
    { timeoutMs: 30_000, label: 'screen transitions from title to playing or briefing' }
  );

  if (postStart.screen === 'briefing' && opts?.acceptBriefing !== false) {
    await acceptBriefingIfOpen(page);
  }

  if (opts?.acceptBriefing === false && (await getState(page)).screen === 'briefing') {
    return getState(page);
  }

  return waitForPlayingReady(page, { verifyNonBlankCanvas: opts?.verifyCanvas });
}

// ============================================================================
// 5. Real-Input Movement, Camera Orbit & Opaque-Box Steering Helpers
// ============================================================================

export async function pressKey(page: Page, key: string, holdMs = 110): Promise<void> {
  await page.keyboard.down(key);
  try {
    await page.waitForTimeout(holdMs);
  } finally {
    await page.keyboard.up(key);
  }
}

export async function holdKey(page: Page, key: string, durationMs: number): Promise<void> {
  await page.keyboard.down(key);
  try {
    await page.waitForTimeout(durationMs);
  } finally {
    await page.keyboard.up(key);
  }
}

export async function holdKeys(
  page: Page,
  keys: readonly string[],
  durationMs: number
): Promise<void> {
  for (const key of keys) {
    await page.keyboard.down(key);
  }
  try {
    await page.waitForTimeout(durationMs);
  } finally {
    for (let i = keys.length - 1; i >= 0; i--) {
      await page.keyboard.up(keys[i]);
    }
  }
}

export async function holdKeyUntil(
  page: Page,
  key: string,
  predicate: (s: DnwTelemetrySnapshot) => boolean,
  opts?: { timeoutMs?: number; intervalMs?: number }
): Promise<{ matched: boolean; state: DnwTelemetrySnapshot }> {
  const timeoutMs = opts?.timeoutMs ?? 6_000;
  const intervalMs = opts?.intervalMs ?? 120;
  const deadline = Date.now() + timeoutMs;

  await page.keyboard.down(key);
  try {
    let state = await getState(page);
    while (Date.now() < deadline) {
      if (predicate(state)) {
        return { matched: true, state };
      }
      await page.waitForTimeout(intervalMs);
      state = await getState(page);
    }
    return { matched: predicate(state), state };
  } finally {
    await page.keyboard.up(key);
  }
}

export async function holdKeyUntilMoved(
  page: Page,
  key: string,
  minDist = 1.0,
  timeoutMs = 7_000
): Promise<{ startPos: { x: number; z: number }; endPos: { x: number; z: number }; moved: number }> {
  const startState = await getState(page);
  const startPos = { x: startState.playerPos.x, z: startState.playerPos.z };
  const result = await holdKeyUntil(
    page,
    key,
    (s) => distance2D(s.playerPos, startPos) >= minDist,
    { timeoutMs }
  );
  const endPos = { x: result.state.playerPos.x, z: result.state.playerPos.z };
  return { startPos, endPos, moved: distance2D(endPos, startPos) };
}

export async function dragCamera(
  page: Page,
  dx: number,
  dy: number,
  steps = 12
): Promise<void> {
  const canvas = page.getByTestId(TEST_IDS.gameCanvas);
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('Cannot drag camera: game-canvas has no bounding box');
  }
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.5;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  try {
    await page.mouse.move(cx + dx, cy + dy, { steps });
  } finally {
    await page.mouse.up();
  }
  await waitForAnimationFrames(page, 2);
}

/**
 * Pure opaque-box closed-loop steering using ONLY real keyboard events
 * and read-only window.__DNW_STATE__.playerPos.
 */
export async function movePlayerTowards(
  page: Page,
  targetX: number,
  targetZ: number,
  opts?: {
    tolerance?: number;
    maxDurationMs?: number;
    sprint?: boolean;
    stopIfScreenChanges?: boolean;
  }
): Promise<{ reached: boolean; finalPos: { x: number; z: number }; distance: number; steps: number }> {
  const tolerance = opts?.tolerance ?? 4.5;
  const maxDurationMs = opts?.maxDurationMs ?? 20_000;
  const useSprint = opts?.sprint !== false;
  const stopIfScreenChanges = opts?.stopIfScreenChanges !== false;
  const deadline = Date.now() + maxDurationMs;

  const calibrate = async (): Promise<{ fwd: { x: number; z: number }; right: { x: number; z: number } }> => {
    const p0 = (await getState(page)).playerPos;
    await holdKey(page, 'KeyW', 220);
    const p1 = (await getState(page)).playerPos;
    let fx = p1.x - p0.x;
    let fz = p1.z - p0.z;
    const fLen = Math.hypot(fx, fz);
    if (fLen < 0.05) {
      fx = 0;
      fz = 1;
    } else {
      fx /= fLen;
      fz /= fLen;
    }
    // Right-hand perpendicular to forward on XZ plane matching PlayerController: right = (-fz, fx)
    return { fwd: { x: fx, z: fz }, right: { x: -fz, z: fx } };
  };

  await ensureGameFocus(page);
  let basis = await calibrate();
  let steps = 0;
  let stuckCount = 0;

  while (Date.now() < deadline) {
    const state = await getState(page);
    if (stopIfScreenChanges && state.screen !== 'playing') {
      const dist = distance2D(state.playerPos, { x: targetX, z: targetZ });
      return { reached: dist <= tolerance, finalPos: { ...state.playerPos }, distance: dist, steps };
    }

    const dx = targetX - state.playerPos.x;
    const dz = targetZ - state.playerPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= tolerance) {
      return { reached: true, finalPos: { ...state.playerPos }, distance: dist, steps };
    }

    const ux = dx / dist;
    const uz = dz / dist;
    const dotF = ux * basis.fwd.x + uz * basis.fwd.z;
    const dotR = ux * basis.right.x + uz * basis.right.z;

    // If target is behind the chase camera, turn smoothly with A/D (avoiding KeyS 180° camera flip oscillation)
    if (dotF < 0.15) {
      const turnKey = dotR >= 0 ? 'KeyD' : 'KeyA';
      await holdKey(page, turnKey, 480);
      basis = await calibrate();
      steps += 1;
      continue;
    }

    const keys: string[] = ['KeyW'];
    if (dotR > 0.22) keys.push('KeyD');
    else if (dotR < -0.22) keys.push('KeyA');
    if (useSprint && dist > 10) keys.push('ShiftLeft');

    const burstMs = Math.max(180, Math.min(650, Math.round(dist * 42)));
    const before = { ...state.playerPos };
    await holdKeys(page, keys, burstMs);
    steps += 1;

    const afterState = await getState(page);
    const movedX = afterState.playerPos.x - before.x;
    const movedZ = afterState.playerPos.z - before.z;
    const moved = Math.hypot(movedX, movedZ);

    if (moved < 0.35) {
      stuckCount += 1;
      if (stuckCount >= 2) {
        // Sidestep around building AABB and recalibrate
        await holdKey(page, steps % 2 === 0 ? 'KeyD' : 'KeyA', 480);
        await holdKey(page, 'KeyW', 260);
        basis = await calibrate();
        stuckCount = 0;
      }
    } else {
      stuckCount = 0;
      const onlyForward = keys.includes('KeyW') && !keys.includes('KeyA') && !keys.includes('KeyD');
      if (onlyForward && moved >= 0.5) {
        const fx = movedX / moved;
        const fz = movedZ / moved;
        basis = { fwd: { x: fx, z: fz }, right: { x: -fz, z: fx } };
      } else {
        const cosAngle = (movedX * ux + movedZ * uz) / moved;
        if (cosAngle < 0.72) {
          basis = await calibrate();
        }
      }
    }
  }

  const endState = await getState(page);
  const finalDist = distance2D(endState.playerPos, { x: targetX, z: targetZ });
  return {
    reached: finalDist <= tolerance,
    finalPos: { ...endState.playerPos },
    distance: finalDist,
    steps,
  };
}

/**
 * Local real-keyboard expanding sweep around the player's current position,
 * watching hud-prompt and pressing `key` (e.g. KeyF / KeyE) until `predicate` matches.
 */
export async function searchNearbyAndInteract(
  page: Page,
  opts: {
    key: string;
    promptPattern?: RegExp;
    predicate: (s: DnwTelemetrySnapshot) => boolean;
    maxDurationMs?: number;
  }
): Promise<{ matched: boolean; state: DnwTelemetrySnapshot }> {
  const maxDurationMs = opts.maxDurationMs ?? 12_000;
  const deadline = Date.now() + maxDurationMs;
  const promptLoc = page.getByTestId(TEST_IDS.hudPrompt);

  await ensureGameFocus(page);

  const tryInteract = async (): Promise<{ matched: boolean; state: DnwTelemetrySnapshot }> => {
    let state = await getState(page);
    if (opts.predicate(state)) return { matched: true, state };

    const promptVisible = await promptLoc.isVisible().catch(() => false);
    const promptText = promptVisible ? (await promptLoc.innerText().catch(() => '')) : '';
    const promptMatches = !opts.promptPattern || opts.promptPattern.test(promptText);

    if (promptMatches || !opts.promptPattern) {
      await pressKey(page, opts.key, 120);
      await waitForAnimationFrames(page, 2);
      state = await getState(page);
      if (opts.predicate(state)) return { matched: true, state };
    }
    return { matched: false, state };
  };

  // First check right where player stands
  const initial = await tryInteract();
  if (initial.matched) return initial;

  const directions = ['KeyW', 'KeyD', 'KeyS', 'KeyA'] as const;
  let legIndex = 0;

  while (Date.now() < deadline) {
    const dirKey = directions[legIndex % 4];
    const legDuration = 280 + Math.floor(legIndex / 2) * 180;
    const chunks = Math.max(1, Math.ceil(legDuration / 260));

    for (let c = 0; c < chunks && Date.now() < deadline; c++) {
      await holdKey(page, dirKey, 240);
      const attempt = await tryInteract();
      if (attempt.matched) return attempt;
    }
    legIndex += 1;
  }

  const finalState = await getState(page);
  return { matched: opts.predicate(finalState), state: finalState };
}

// ============================================================================
// 6. Resilient Pause Menu, Teacher Tools, Toggles & Reset Save Helpers
// ============================================================================

export async function openPauseMenu(
  page: Page,
  via: 'escape' | 'button' = 'escape'
): Promise<DnwTelemetrySnapshot> {
  const current = await getState(page);
  if (current.screen === 'pause') {
    await expect(page.getByTestId(TEST_IDS.modalPause)).toBeVisible();
    return current;
  }

  if (via === 'button') {
    await page.getByTestId(TEST_IDS.btnOpenPause).click();
  } else {
    await pressKey(page, 'Escape', 110);
  }

  await expect(page.getByTestId(TEST_IDS.modalPause)).toBeVisible({ timeout: 10_000 });
  return pollState(page, (s) => s.screen === 'pause' && s.paused === true, {
    timeoutMs: 10_000,
    label: 'screen === pause && paused === true',
  });
}

export async function closePauseMenu(page: Page): Promise<DnwTelemetrySnapshot> {
  const modal = page.getByTestId(TEST_IDS.modalPause);
  if (await modal.isVisible().catch(() => false)) {
    await page.getByTestId(TEST_IDS.btnResumeGame).click();
    await expect(modal).toBeHidden({ timeout: 10_000 });
  }
  const state = await pollState(page, (s) => s.screen === 'playing' && s.paused === false, {
    timeoutMs: 10_000,
    label: 'screen === playing after closing pause menu',
  });
  await ensureGameFocus(page);
  return state;
}

async function ensureTeacherToolsControlVisible(
  page: Page,
  targetTestId: string
): Promise<Locator> {
  const modal = page.getByTestId(TEST_IDS.modalPause);
  await expect(modal).toBeVisible({ timeout: 10_000 });
  const target = modal.getByTestId(targetTestId);

  if (await target.isVisible().catch(() => false)) {
    return target;
  }

  // Expand collapsible Teacher Tools drawer (<details><summary> or accordion button)
  const drawerTrigger = modal
    .locator('summary, button, [role="button"]')
    .filter({ hasText: /teacher/i })
    .first();

  if (await drawerTrigger.isVisible().catch(() => false)) {
    await drawerTrigger.click();
  }

  await expect(target).toBeVisible({ timeout: 10_000 });
  return target;
}

export async function openTeacherTools(page: Page): Promise<DnwTelemetrySnapshot> {
  const state = await openPauseMenu(page);
  await ensureTeacherToolsControlVisible(page, TEST_IDS.teacherJumpM1);
  return state;
}

/**
 * Toggle a Pause Menu switch cleanly whether M5 rendered <button> or <input type="checkbox">.
 * Always scoped inside modal-pause to avoid strict-mode collisions with Title screen controls.
 */
export async function setToggleState(
  page: Page,
  testId: 'toggle-dyslexia' | 'toggle-mute' | 'toggle-no-arrest' | 'toggle-free-roam',
  desired: boolean,
  readField: (s: DnwTelemetrySnapshot) => boolean
): Promise<DnwTelemetrySnapshot> {
  const startState = await getState(page);
  if (readField(startState) === desired) {
    return startState;
  }

  const wasPlaying = startState.screen === 'playing';
  if (startState.screen !== 'pause') {
    await openPauseMenu(page);
  }

  const toggle = await ensureTeacherToolsControlVisible(page, testId);
  await toggle.click();

  const updated = await pollState(page, (s) => readField(s) === desired, {
    timeoutMs: 10_000,
    label: `${testId} === ${String(desired)}`,
  });

  if (wasPlaying) {
    return closePauseMenu(page);
  }
  return updated;
}

export async function toggleDyslexiaMode(page: Page, enabled?: boolean): Promise<boolean> {
  const current = await getState(page);
  const target = enabled ?? !current.dyslexiaMode;
  if (current.dyslexiaMode === target) {
    return current.dyslexiaMode;
  }

  if (current.screen === 'title') {
    const titleToggle = page.getByTestId(TEST_IDS.titleScreen).getByTestId(TEST_IDS.toggleDyslexia);
    if (await titleToggle.isVisible().catch(() => false)) {
      await titleToggle.click();
      const s = await pollState(page, (st) => st.dyslexiaMode === target, {
        timeoutMs: 10_000,
        label: `title dyslexiaMode === ${String(target)}`,
      });
      return s.dyslexiaMode;
    }
  }

  const updated = await setToggleState(
    page,
    TEST_IDS.toggleDyslexia,
    target,
    (s) => s.dyslexiaMode
  );
  return updated.dyslexiaMode;
}

export async function enableExplorerMode(
  page: Page,
  enabled = true
): Promise<DnwTelemetrySnapshot> {
  return setToggleState(page, TEST_IDS.toggleNoArrest, enabled, (s) => s.noArrestMode);
}

export async function teacherJumpToMission(
  page: Page,
  jumpTestId: TeacherJumpTestId,
  opts?: { acceptBriefing?: boolean; expectedMissionId?: MissionId }
): Promise<DnwTelemetrySnapshot> {
  await openPauseMenu(page);
  const jumpBtn = await ensureTeacherToolsControlVisible(page, jumpTestId);
  await jumpBtn.click();

  const postJump = await pollState(
    page,
    (s) => s.screen === 'briefing' || s.screen === 'playing',
    { timeoutMs: 15_000, label: `teacher jump ${jumpTestId}` }
  );

  expect(postJump.alertStars, `Teacher jump ${jumpTestId} must reset alertStars to 0`).toBe(0);

  if (postJump.screen === 'briefing' && opts?.acceptBriefing !== false) {
    await acceptBriefingIfOpen(page);
  }

  const finalState = await getState(page);
  if (opts?.expectedMissionId && finalState.screen === 'playing') {
    await pollState(page, (s) => s.activeMissionId === opts.expectedMissionId, {
      timeoutMs: 10_000,
      label: `activeMissionId === ${opts.expectedMissionId}`,
    });
  }

  if (finalState.screen === 'playing') {
    await ensureGameFocus(page);
  }
  return getState(page);
}

/**
 * Triggers Teacher Reset Save cleanly across all valid UX confirmation patterns:
 * window.confirm(), separate inline Confirm button, or two-click same-button confirm.
 */
export async function resetSaveViaTeacherTools(page: Page): Promise<void> {
  await openPauseMenu(page);
  const resetBtn = await ensureTeacherToolsControlVisible(page, TEST_IDS.btnTeacherResetSave);

  let dialogHandled = false;
  const dialogHandler = async (dialog: { accept: () => Promise<void> }) => {
    dialogHandled = true;
    await dialog.accept();
  };
  page.once('dialog', dialogHandler);

  try {
    await resetBtn.click();
    await page.waitForTimeout(350);

    // Check if an inline confirm button appeared or button switched to confirmation state
    if (!dialogHandled) {
      const modal = page.getByTestId(TEST_IDS.modalPause);
      if (await modal.isVisible().catch(() => false)) {
        const inlineConfirm = modal
          .locator('button, [role="button"]')
          .filter({ hasText: /confirm|yes|wipe|sure/i })
          .first();
        if (await inlineConfirm.isVisible().catch(() => false)) {
          await inlineConfirm.click();
          await page.waitForTimeout(350);
        }
      }
    }
  } finally {
    page.off('dialog', dialogHandler);
  }

  // Wait briefly for save clearing or transition back to title/fresh state
  await expect
    .poll(
      async () => {
        const raw = await page.evaluate((key) => {
          try {
            return localStorage.getItem(key);
          } catch {
            return null;
          }
        }, SAVE_STORAGE_KEY);
        if (raw === null) return true;
        try {
          const parsed = JSON.parse(raw) as Partial<PersistedSaveV1Seed>;
          return (
            Array.isArray(parsed.completedSlots) &&
            parsed.completedSlots.length === 0 &&
            Array.isArray(parsed.collectedPostcards) &&
            parsed.collectedPostcards.length === 0 &&
            (parsed.arrestCount ?? 0) === 0
          );
        } catch {
          return true;
        }
      },
      { timeout: 10_000, message: 'Teacher Reset Save did not clear saved progress' }
    )
    .toBe(true);
}

// ============================================================================
// 7. Viewport Geometry, Zero-Violence Audit, TTS Spies & Visual QC Screenshots
// ============================================================================

export async function assertViewportFit(
  page: Page,
  requiredTestIds: readonly string[]
): Promise<void> {
  const metrics = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
  }));

  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth + 2);

  for (const testId of requiredTestIds) {
    const loc = page.getByTestId(testId).first();
    await expect(loc, `Expected [data-testid="${testId}"] to be visible`).toBeVisible();
    const box = await loc.boundingBox();
    expect(box, `Expected boundingBox for [data-testid="${testId}"]`).not.toBeNull();
    expect(box!.width, `${testId} width must be > 0`).toBeGreaterThan(0);
    expect(box!.height, `${testId} height must be > 0`).toBeGreaterThan(0);
    expect(box!.x, `${testId} clipped on left`).toBeGreaterThanOrEqual(-2);
    expect(box!.y, `${testId} clipped on top`).toBeGreaterThanOrEqual(-2);
    expect(
      box!.x + box!.width,
      `${testId} clipped on right (${box!.x + box!.width} > ${metrics.innerWidth})`
    ).toBeLessThanOrEqual(metrics.innerWidth + 2);
    expect(
      box!.y + box!.height,
      `${testId} clipped on bottom (${box!.y + box!.height} > ${metrics.innerHeight})`
    ).toBeLessThanOrEqual(metrics.innerHeight + 2);
  }
}

export async function assertZeroViolenceOnPage(
  page: Page,
  surfaceLabel: string
): Promise<void> {
  const { visibleText, badSelectorCount, stateKeys } = await page.evaluate(() => {
    const text = document.body?.innerText ?? '';
    const badEls = document.querySelectorAll(
      '[data-testid*="health"], [data-testid*="weapon"], [data-testid*="ammo"], [data-testid*="damage"], [aria-label*="health" i], [aria-label*="weapon" i]'
    );
    const rawState = (window as unknown as { __DNW_STATE__?: Record<string, unknown> }).__DNW_STATE__;
    return {
      visibleText: text,
      badSelectorCount: badEls.length,
      stateKeys: rawState ? Object.keys(rawState) : [],
    };
  });

  const textMatch = visibleText.match(PROHIBITED_VIOLENCE_RE);
  expect(
    textMatch,
    `Prohibited violent term "${textMatch?.[0] ?? ''}" found on surface "${surfaceLabel}"`
  ).toBeNull();
  expect(
    badSelectorCount,
    `Prohibited health/weapon/ammo UI element found on surface "${surfaceLabel}"`
  ).toBe(0);

  for (const key of stateKeys) {
    const tokens = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
    expect(
      /\b(health|hp|weapon|ammo|damage|kill|blood)\b/.test(tokens),
      `Prohibited violent telemetry key "${key}" on surface "${surfaceLabel}"`
    ).toBe(false);
  }
}

export interface TtsSpyStats {
  speakCount: number;
  cancelCount: number;
  spokenTexts: string[];
  spokenLangs: string[];
}

export async function installTtsSpy(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const spy: {
      speakCount: number;
      cancelCount: number;
      spokenTexts: string[];
      spokenLangs: string[];
    } = {
      speakCount: 0,
      cancelCount: 0,
      spokenTexts: [],
      spokenLangs: [],
    };
    (window as unknown as { __dnwTtsSpy?: typeof spy }).__dnwTtsSpy = spy;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
      const proto = Object.getPrototypeOf(window.speechSynthesis) as SpeechSynthesis;
      const origSpeak = proto.speak;
      const origCancel = proto.cancel;

      proto.speak = function (utterance: SpeechSynthesisUtterance) {
        spy.speakCount += 1;
        spy.spokenTexts.push(utterance?.text ?? '');
        spy.spokenLangs.push(utterance?.lang ?? '');
        return origSpeak.call(this, utterance);
      };

      proto.cancel = function () {
        spy.cancelCount += 1;
        return origCancel.call(this);
      };
    }
  });
}

export async function getTtsSpyStats(page: Page): Promise<TtsSpyStats> {
  return page.evaluate(() => {
    const spy = (window as unknown as { __dnwTtsSpy?: TtsSpyStats }).__dnwTtsSpy;
    return (
      spy ?? {
        speakCount: 0,
        cancelCount: 0,
        spokenTexts: [],
        spokenLangs: [],
      }
    );
  });
}

export async function stubMissingTts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      delete (window as unknown as Record<string, unknown>).speechSynthesis;
    } catch {
      // Ignore non-configurable own property
    }
    try {
      delete (Window.prototype as unknown as Record<string, unknown>).speechSynthesis;
    } catch {
      // Ignore non-configurable prototype property
    }
    if ('speechSynthesis' in window) {
      try {
        Object.defineProperty(window, 'speechSynthesis', {
          get: () => undefined,
          configurable: true,
        });
      } catch {
        // Best effort
      }
    }
  });
}

export function getScreenshotDir(): string {
  return (
    process.env.DNW_SCREENSHOT_DIR?.trim() ||
    path.resolve(process.cwd(), 'test-results', 'qc-screenshots')
  );
}

export async function captureQcScreenshot(
  page: Page,
  name: QcScreenshotName | string,
  opts?: { fullPage?: boolean }
): Promise<string> {
  const dir = getScreenshotDir();
  fs.mkdirSync(dir, { recursive: true });
  const sanitized = name.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/\.png$/i, '');
  const outPath = path.join(dir, `${sanitized}.png`);
  await page.screenshot({ path: outPath, fullPage: opts?.fullPage ?? false });
  const stat = fs.statSync(outPath);
  expect(stat.size, `QC screenshot ${outPath} must be > 1024 bytes`).toBeGreaterThan(1024);
  return outPath;
}
