import './styles/main.css';
import * as THREE from 'three';

import type {
  AccessibilitySettings,
  AlertStars,
  DirectorContext,
  IndoorSceneId,
  MinimapFrameData,
  MissionDef,
  MissionId,
  MissionStep,
  NewspaperIssue,
  PlayerCustomization,
  PostcardDef,
  RadioStation,
  SfxName,
  Vec2,
  Vec3,
  VehicleKind,
} from './types/game';

import {
  CITY_LAYOUT,
  findNearestSafePoint,
  getDistrictAt,
} from './world/cityData';
import {
  MINISTRY_WINDOWS,
  MISSIONS,
  getAlternateBranch,
  getMissionById,
} from './data/missions';
import { createMrWilliamsNewspaper } from './data/newspapers';
import { POSTCARDS } from './data/postcards';
import { GameStore } from './state/store';
import { MissionDirector } from './core/missionDirector';

import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createProceduralTextures } from './world/textures';
import { PaintedTextures, setTextureMaxAnisotropy } from './world/paintedTextures';
import { preloadCityModels } from './world/landmarkModels';
import { buildEdwardianCity } from './world/cityBuilder';
import { createWorldMarkers } from './world/markers';
import { ParticleSystem } from './world/particles';
import { StreetEventDirector } from './world/streetEvents';
import { IndoorSceneManager } from './world/interiors';

import { InputManager } from './core/input';
import { PlayerController } from './world/entities/player';
import { VehicleManager } from './world/entities/vehicles';
import { NpcManager } from './world/entities/npcs';

import { SoundEngine, type EnvironmentSnapshot } from './audio/soundEngine';
import { QualityManager } from './core/quality';
import { setOutlinesEnabled, syncOutlineVisibility } from './world/outline';
import { getStepChallenge } from './data/stepChallenges';
import {
  MISSION_QUIZZES,
  POSTCARD_DID_YOU_KNOW,
  REAL_OR_GAME,
  type BranchSlot,
} from './data/learning';
import { UNLOCKS, findNewUnlocks } from './data/unlocks';
import { StepChallengeOverlay } from './ui/stepChallenge';

import { ReadAloudController } from './ui/tts';
import { MinimapRenderer } from './ui/minimap';
import { HudController, type HudMultiplayerBannerData } from './ui/hud';
import { ModalController } from './ui/modals';
import { TimingBarOverlay } from './ui/timingBar';
import { IndoorMiniGameController } from './ui/indoorMiniGame';

import { installReadOnlyTelemetry } from './core/telemetry';
import {
  HIDE_AND_SEEK_RULES,
  MODE_LABELS,
  normalizeRoomCode,
  type MpRoomSnapshot,
} from './multiplayer/protocol';
import {
  MultiplayerClient,
  getSavedServerUrl,
  isDefaultServerUrl,
  saveHostPassword,
  type MpConnectOptions,
} from './multiplayer/client';
import { RemotePlayerRenderer } from './multiplayer/remotePlayers';
import { HostWhiteboardController } from './multiplayer/hostWhiteboard';
import { MultiplayerLobbyModal } from './multiplayer/lobbyModal';

const MAX_DT_SEC = 0.05;
const VEHICLE_INTERACT_RADIUS_M = 5.5;
const MISSION_BEACON_INTERACT_RADIUS_M = 7.0;
const POSTCARD_AUTO_PICKUP_RADIUS_M = 3.2;
const POSTCARD_INTERACT_PICKUP_RADIUS_M = 4.6;

const OUTDOOR_INDOOR_DOORS: readonly {
  id: IndoorSceneId;
  pos: Vec2;
  radius: number;
  prompt: string;
}[] = [
  {
    id: 'parliament',
    pos: { x: 148, z: 132 },
    radius: 9.5,
    prompt: '[E] Enter Houses of Parliament (Commons Chamber)',
  },
  {
    id: 'tea_rooms',
    pos: { x: -150, z: -34 },
    radius: 7.0,
    prompt: '[E] Enter WSPU Tea Rooms Parlor',
  },
  {
    id: 'press_cellar',
    pos: { x: -110, z: 198 },
    radius: 7.0,
    prompt: '[E] Enter Secret Royal Mile Printing Cellar',
  },
];

const MR_WILLIAMS_NEWSSTAND_POS: Vec2 = { x: -186, z: -185 };

// v2.2 Passer-by speech bubbles when citizens are won over
const RALLY_PHRASES: readonly string[] = [
  'Votes for Women!',
  "I'll sign!",
  'Hear, hear!',
  'Count me in!',
  'Quite right!',
  "I'll join you!",
  'Well said!',
  'A gude cause!',
];
const MAX_SPEECH_BUBBLES = 5;

type PostMissionItem =
  | { kind: 'quiz'; missionId: MissionId }
  | { kind: 'reason'; slot: BranchSlot; path: 'suffragist' | 'suffragette' }
  | { kind: 'unlocks' }
  | { kind: 'report' };

const RECKLESS_DRIVING_REMINDERS: readonly string[] = [
  'Emergency brake! Citizen leapt clear! Suffragettes NEVER harmed people — reckless driving costs -3% Public Support!',
  'Mind the pavement! "Watch where you\'re steering!" — Unsafe motoring loses public sympathy (-3% Support, Constable Alert)!',
  'Safe driving matters! Suffragists & suffragettes protected every bystander — steer carefully (-3% Support)!',
];

const RADIO_TOAST_LABELS: Readonly<Record<RadioStation, string>> = {
  march_of_women: 'Gramophone: The March of the Women (1911)',
  edwardian_ragtime: 'Gramophone: Edwardian Ragtime',
  city_ambience: 'Gramophone: Edwardian Street Ambience',
  off: 'Gramophone: Off',
};

const VEHICLE_LABELS: Readonly<Record<VehicleKind, string>> = {
  bicycle: 'Safety Bicycle',
  motorcar: 'WSPU Motorcar',
  delivery_van: 'Press Delivery Van',
  tram: 'Double-Decker Tram',
};

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

function vehicleMountSfx(kind: VehicleKind): SfxName {
  if (kind === 'bicycle') return 'bike_bell';
  if (kind === 'tram') return 'tram_bell';
  return 'car_horn';
}

function resolveMissionBeaconColor(mission: MissionDef): 'green' | 'purple' | 'gold' {
  if (mission.path === 'suffragist') return 'green';
  if (mission.path === 'suffragette') return 'purple';
  return 'gold';
}

function computeMissionLandingPos(mission: MissionDef): Vec2 {
  const firstStep = mission.steps[0];
  if (!firstStep) {
    return findNearestSafePoint(mission.startPos.x, mission.startPos.z, 0.9, 0);
  }
  if (firstStep.kind === 'enter_vehicle') {
    // Land beside the depot vehicle so player is clear of its hull yet well inside [F] range
    return findNearestSafePoint(
      firstStep.interactPos.x + 1.9,
      firstStep.interactPos.z,
      0.9,
      0,
    );
  }
  return findNearestSafePoint(firstStep.interactPos.x, firstStep.interactPos.z, 0.9, 0);
}

function bootstrap(): void {
  const canvasWrap = document.getElementById('game-canvas-wrap');
  const hudRoot = document.getElementById('hud-root');
  const modalRoot = document.getElementById('modal-root');

  if (!canvasWrap || !hudRoot || !modalRoot) {
    throw new Error('Missing required #game-canvas-wrap, #hud-root, or #modal-root mount.');
  }

  // 1. Core State, Director, Audio & Read-Aloud TTS
  const store = new GameStore();
  const director = new MissionDirector(store);
  const soundEngine = new SoundEngine();
  const tts = new ReadAloudController();

  // Sync initial accessibility & audio settings from persisted save
  const initialState = store.getState();
  document.body.classList.toggle('dyslexia-mode', initialState.accessibility.dyslexiaMode);
  soundEngine.setMuted(initialState.accessibility.muted);
  soundEngine.setStation(initialState.radioStation);

  // 2. Three.js Scene, Camera & Physically-Based WebGLRenderer (GPU + Software-WebGL Safe)
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe8d5b5);
  // Distance haze: starts well beyond the street you stand in and only thickens near the
  // far plane (340 m), so the city reads clearly while its far edge still melts away.
  const FOG_NEAR = 165;
  const FOG_FAR = 335;
  scene.fog = new THREE.Fog(0xe8d5b5, FOG_NEAR, FOG_FAR);

  const initWidth = Math.max(1, canvasWrap.clientWidth || window.innerWidth || 1280);
  const initHeight = Math.max(1, canvasWrap.clientHeight || window.innerHeight || 720);
  const camera = new THREE.PerspectiveCamera(58, initWidth / initHeight, 0.5, 340);

  // Detect software WebGL (SwiftShader / llvmpipe) up-front so antialiasing, shadowMap,
  // pixelRatio, and frame pacing can adapt without changing any scene content or lighting.
  let isSoftwareGl = false;
  try {
    const probeCanvas = document.createElement('canvas');
    const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (probeGl) {
      const dbg = probeGl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = dbg
        ? String(probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
        : String(probeGl.getParameter(probeGl.RENDERER) ?? '');
      isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(rendererStr);
      probeGl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    isSoftwareGl = false;
  }

  let renderer: THREE.WebGLRenderer | null = null;
  let canvasEl: HTMLCanvasElement;
  let webglOk = false;

  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setSize(initWidth, initHeight, false);

    // Anisotropic texture filtering for sharp cobblestones & architectural masonry at glancing angles
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    setTextureMaxAnisotropy(isSoftwareGl ? 2 : Math.min(8, maxAniso));

    // Image-Based Lighting (RoomEnvironment PMREM) for authentic brass, glass, lacquer & stone reflections
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.62;
      pmrem.dispose();
    } catch {
      // Continue with direct Hemisphere + Directional lighting if PMREM is unavailable
    }

    canvasEl = renderer.domElement;
    canvasEl.setAttribute('data-testid', 'game-canvas');
    canvasWrap.innerHTML = '';
    canvasWrap.appendChild(canvasEl);

    const gl = renderer.getContext();
    webglOk = Boolean(gl && !gl.isContextLost());
  } catch {
    canvasEl = document.createElement('canvas');
    canvasEl.setAttribute('data-testid', 'game-canvas');
    canvasWrap.innerHTML = '';
    canvasWrap.appendChild(canvasEl);
    renderer = null;
    webglOk = false;
  }

  // Kick off background loading of Sketchfab architectural & vehicle GLBs immediately
  preloadCityModels();

  // 3. Build 3D World (M2) & Entities (M3)
  // Note: city.root already contains golden-hour HemisphereLight + shadow-casting Sun + Sky Rim lights
  const textures = createProceduralTextures();
  const painted = new PaintedTextures();
  const city = buildEdwardianCity(CITY_LAYOUT, textures, painted);
  const markers = createWorldMarkers(CITY_LAYOUT);
  const particles = new ParticleSystem(textures.chalkSlogan);

  const player = new PlayerController(CITY_LAYOUT, initialState.customization);
  const vehicles = new VehicleManager(CITY_LAYOUT);
  const npcs = new NpcManager(CITY_LAYOUT);
  const streetEvents = new StreetEventDirector();
  const interiors = new IndoorSceneManager(painted);

  scene.add(
    city.root,
    markers.root,
    particles.root,
    interiors.root,
    player.mesh,
    vehicles.root,
    npcs.root,
  );

  // Dev server only: lets tools/preview scripts inspect the scene (draw-call audits & camera inspection)
  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__dnwDebug = {
      scene,
      camera,
      player,
      vehicles,
      city,
      interiors,
      getRenderer: () => renderer,
      isSoftwareGl,
    };
  }

  const timingBar = new TimingBarOverlay(document.getElementById('app') ?? document.body);
  const stepChallenge = new StepChallengeOverlay(document.getElementById('app') ?? document.body, {
    onSfx: (name) => soundEngine.playSfx(name),
  });

  const toggleFullscreen = (): void => {
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen?.();
      } else {
        const req = document.documentElement.requestFullscreen?.();
        if (req) req.catch(() => undefined);
      }
    } catch {
      // Fullscreen not available (e.g. inside an iframe)
    }
  };

  // 4. Unified Input (Keyboard + Mouse Orbit + Touch Bridge)
  const input = new InputManager();
  input.attach(canvasEl);

  // Runtime tracking state
  let tabHidden = typeof document !== 'undefined' ? document.hidden : false;
  let lastDrawCalls = 0;
  let currentFps = 60;
  // Teacher check on a classroom Chromebook: add ?fps to the address for a frame counter
  const fpsOverlay = new URLSearchParams(window.location.search).has('fps') ? document.createElement('div') : null;
  if (fpsOverlay) {
    fpsOverlay.setAttribute('aria-hidden', 'true');
    fpsOverlay.style.cssText =
      'position:fixed;left:8px;top:8px;z-index:9999;padding:4px 8px;border-radius:6px;background:rgba(20,16,24,.75);color:#fff;font:600 13px/1.2 system-ui,sans-serif;pointer-events:none';
    document.body.appendChild(fpsOverlay);
  }
  // Mr Williams' secret god mode (type GOD_MODE_CODE during play). Never saved: a reload
  // or another Chromebook always starts with it off, and pupils' saves are untouched.
  const godModeBadge = document.createElement('div');
  godModeBadge.setAttribute('aria-hidden', 'true');
  godModeBadge.hidden = true;
  godModeBadge.textContent = 'GOD MODE · Space up · Shift down';
  godModeBadge.style.cssText =
    'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:9999;padding:4px 12px;border-radius:999px;background:rgba(91,31,122,.85);color:#fff;font:700 12px/1.3 system-ui,sans-serif;letter-spacing:.04em;pointer-events:none';
  document.body.appendChild(godModeBadge);
  let fpsFrameCount = 0;
  let fpsWindowStart = performance.now();
  let lastFrameTime = performance.now();
  let titleOrbitAngle = 0.65;
  let needsStaticRender = true;
  let lastTitleRenderTime = 0;
  let lastRenderedScreen: string | null = null;
  let pendingReportAfterNewspaper = false;
  let pendingTeacherJumpOrigin: MissionId | null = null;
  let grandMarchActive = false;

  // V2.0 interactive protest mechanic cooldowns & timing-bar bridge
  let leafletVisualCooldown = 0;
  let leafletRallyCooldown = 0;
  let chalkCooldown = 0;
  let disguiseCooldown = 0;
  let timingBarCompletedThisFrame = false;

  // v2.2 Step challenges, post-mission learning queue & speech bubbles
  let stepChallengeCompletedFor: string | null = null;
  let postMissionQueue: PostMissionItem[] = [];
  let shadersPrecompiled = false;
  let hoorayCooldown = 0;
  const bootTime = performance.now();

  // V2.1 Indoor 3D Mission Rooms, Mr Williams Easter Egg & Respectful Traffic Safety state
  let outdoorReturnPos: Vec2 = { x: CITY_LAYOUT.playerStart.x, z: CITY_LAYOUT.playerStart.z };
  let outdoorReturnHeading = 0;
  let indoorMissionScene: IndoorSceneId | null = null;
  let indoorStepCompletedThisFrame = false;
  let williamsArticleClaimed = false;
  let fenderBumpCooldown = 0;
  let pedestrianSafetyCooldown = 0;
  let recklessDrivingCount = 0;

  // Rich shading (sun shadows, image-based reflections, normal & roughness maps) costs the most
  // per pixel on Chromebook GPUs, so the quality manager can switch it off as a whole.
  let richShadingOn: boolean | null = null;
  let richEnvironment: THREE.Texture | null = scene.environment;
  const applyShadingTier = (rich: boolean): void => {
    if (rich === richShadingOn) return;
    richShadingOn = rich;
    if (scene.environment) richEnvironment = scene.environment;
    scene.environment = rich ? richEnvironment : null;
    if (renderer) renderer.shadowMap.enabled = rich;
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if (!std.isMeshStandardMaterial) continue;
        const ud = std.userData as { richNormal?: THREE.Texture | null; richRough?: THREE.Texture | null };
        if (rich) {
          if (ud.richNormal !== undefined) std.normalMap = ud.richNormal;
          if (ud.richRough !== undefined) std.roughnessMap = ud.richRough;
        } else {
          if (std.normalMap) ud.richNormal = std.normalMap;
          if (std.roughnessMap) ud.richRough = std.roughnessMap;
          std.normalMap = null;
          std.roughnessMap = null;
        }
        std.needsUpdate = true;
      }
    });
    needsStaticRender = true;
  };

  // v2.2 Chromebook graphics quality (adaptive resolution + outline toggle)
  const readCanvasSize = (): { w: number; h: number } => ({
    w: Math.max(1, canvasWrap.clientWidth || window.innerWidth || 1280),
    h: Math.max(1, canvasWrap.clientHeight || window.innerHeight || 720),
  });
  const quality = new QualityManager(
    initialState.accessibility.graphicsQuality ?? 'auto',
    isSoftwareGl ? 1 : window.devicePixelRatio || 1,
    (q) => {
      setOutlinesEnabled(q.outlines);
      applyShadingTier(q.richShading && !isSoftwareGl);
      if (renderer) {
        const { w, h } = readCanvasSize();
        renderer.setPixelRatio(isSoftwareGl ? 1 : q.pixelRatio);
        renderer.setSize(w, h, false);
      }
      needsStaticRender = true;
    },
  );

  let renderedThisTick = false;

  /** Single render entry point: keeps the sky dome & shadow frustum on the camera & outlines in sync. */
  const renderFrame = (): void => {
    if (!renderer || !webglOk) return;
    city.followCamera(camera.position);
    syncOutlineVisibility();
    renderer.render(scene, camera);
    lastDrawCalls = renderer.info.render.calls;
    renderedThisTick = true;
  };

  /**
   * Compile every outdoor shader while the title screen is showing, so the first seconds of
   * play do not stutter on Chromebooks. Hidden objects are shown just for the compile step.
   */
  const precompileShaders = (): void => {
    if (shadersPrecompiled || isSoftwareGl || !renderer || !webglOk) return;
    shadersPrecompiled = true;
    const shown: THREE.Object3D[] = [];
    const reveal = (root: THREE.Object3D): void => {
      root.traverse((o) => {
        if (!o.visible) {
          o.visible = true;
          shown.push(o);
        }
      });
    };
    reveal(city.root);
    reveal(markers.root);
    reveal(particles.root);
    reveal(vehicles.root);
    reveal(npcs.root);
    reveal(player.mesh);
    const interiorsWasVisible = interiors.root.visible;
    interiors.root.visible = false;
    try {
      const r = renderer as THREE.WebGLRenderer & {
        compileAsync?: (s: THREE.Object3D, c: THREE.Camera) => Promise<unknown>;
      };
      if (typeof r.compileAsync === 'function') {
        r.compileAsync(scene, camera).catch(() => undefined);
      } else {
        r.compile(scene, camera);
      }
    } catch {
      // Precompiling is only an optimisation
    }
    for (let i = 0; i < shown.length; i += 1) shown[i].visible = false;
    interiors.root.visible = interiorsWasVisible;
    syncOutlineVisibility();
  };

  // v2.2 Optional cinema vignette (pure CSS, no GPU cost)
  const appRoot = document.getElementById('app') ?? document.body;
  const vignetteEl = document.createElement('div');
  vignetteEl.className = 'dnw-vignette';
  vignetteEl.setAttribute('aria-hidden', 'true');
  canvasWrap.insertAdjacentElement('afterend', vignetteEl);
  const syncVignette = (on: boolean): void => {
    document.body.classList.toggle('no-vignette', !on);
  };
  syncVignette(initialState.accessibility.vignette ?? true);

  // v2.2 Speech bubbles above passers-by who join the cause
  const bubbleLayer = document.createElement('div');
  bubbleLayer.className = 'dnw-bubble-layer';
  bubbleLayer.setAttribute('aria-hidden', 'true');
  canvasWrap.insertAdjacentElement('afterend', bubbleLayer);
  const speechBubbles: { el: HTMLDivElement; citizen: number; life: number }[] = [];
  for (let i = 0; i < MAX_SPEECH_BUBBLES; i += 1) {
    const el = document.createElement('div');
    el.className = 'dnw-speech-bubble';
    el.hidden = true;
    bubbleLayer.appendChild(el);
    speechBubbles.push({ el, citizen: -1, life: 0 });
  }
  const rallyScratch: number[] = [];
  const bubbleXs = new Float32Array(MAX_SPEECH_BUBBLES);
  const bubbleYs = new Float32Array(MAX_SPEECH_BUBBLES);
  const headScratch = { x: 0, y: 0, z: 0 };
  const projectScratch = new THREE.Vector3();
  let phraseCursor = 0;

  const hideSpeechBubbles = (): void => {
    for (let i = 0; i < speechBubbles.length; i += 1) {
      speechBubbles[i].life = 0;
      speechBubbles[i].el.hidden = true;
    }
  };

  const updateSpeechBubbles = (dt: number): void => {
    npcs.consumeRecentRallies(rallyScratch);
    if (rallyScratch.length > 0) {
      if (hoorayCooldown <= 0) {
        soundEngine.playSfx('citizen_hooray');
        hoorayCooldown = 0.9;
      }
      for (let r = 0; r < rallyScratch.length; r += 1) {
        let slot = speechBubbles.find((b) => b.life <= 0);
        if (!slot) break;
        slot.citizen = rallyScratch[r];
        slot.life = 2.4;
        slot.el.textContent = RALLY_PHRASES[phraseCursor % RALLY_PHRASES.length];
        phraseCursor += 1;
        slot.el.hidden = false;
        slot = undefined;
      }
    }
    const { w, h } = readCanvasSize();
    let placed = 0;
    for (let i = 0; i < speechBubbles.length; i += 1) {
      const b = speechBubbles[i];
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0 || !npcs.getCitizenHeadPos(b.citizen, headScratch)) {
        b.life = 0;
        b.el.hidden = true;
        continue;
      }
      projectScratch.set(headScratch.x, headScratch.y + 0.35, headScratch.z).project(camera);
      if (projectScratch.z > 1 || projectScratch.z < -1) {
        b.el.style.opacity = '0';
        continue;
      }
      const sx = (projectScratch.x * 0.5 + 0.5) * w;
      let sy = (-projectScratch.y * 0.5 + 0.5) * h;
      // Nudge bubbles upwards so two neighbours' words never overlap
      for (let k = 0; k < placed; k += 1) {
        if (Math.abs(bubbleXs[k] - sx) < 110 && Math.abs(bubbleYs[k] - sy) < 30) sy = bubbleYs[k] - 32;
      }
      bubbleXs[placed] = sx;
      bubbleYs[placed] = sy;
      placed += 1;
      b.el.style.opacity = b.life < 0.4 ? String(b.life / 0.4) : '1';
      b.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
    }
  };

  // v2.2 Environmental soundscape snapshot (re-used every frame)
  const envSnapshot: EnvironmentSnapshot = {
    district: null,
    indoor: null,
    twilight: false,
    crowd: 0,
    vehicle: null,
    vehicleSpeed: 0,
    active: false,
  };
  let lastCrowdEstimate = 0;

  // Cached postcard collections (updated only when postcards/save change)
  let collectedPostcardSet = new Set<string>(initialState.collectedPostcards);
  let uncollectedPostcards: PostcardDef[] = POSTCARDS.filter(
    (card) => !collectedPostcardSet.has(card.id),
  );

  // Pre-allocated scratch objects to avoid per-frame allocations
  const followTargetScratch: {
    pos: { x: number; z: number };
    heading: number;
    speed: number;
    kind: VehicleKind;
    trickPitch: number;
    trickHop: number;
  } = {
    pos: { x: 0, z: 0 },
    heading: 0,
    speed: 0,
    kind: 'bicycle',
    trickPitch: 0,
    trickHop: 0,
  };
  const directorCtxScratch: DirectorContext = {
    playerPos: player.position,
    activeVehicleKind: null,
    interactPressed: false,
    chantPressed: false,
    nearbyCitizenCount: 0,
    bobbyHasLOS: false,
    dt: 0,
  };
  const promptWorldPosScratch: Vec3 = { x: 0, y: 0, z: 0 };
  const waypointScratch: { x: number; z: number; color: 'green' | 'purple' | 'gold' } = {
    x: 0,
    z: 0,
    color: 'gold',
  };
  const minimapFrameScratch: MinimapFrameData = {
    playerX: 0,
    playerZ: 0,
    playerHeading: 0,
    waypoint: null,
    streetEvent: null,
    vehicles: vehicles.getAllSnapshots(),
    npcs: npcs.getMinimapBlips(),
    uncollectedPostcards,
  };

  // 5. Synchronization & Flow Helpers
  const syncWorldMarkers = (): void => {
    const st = store.getState();
    collectedPostcardSet = new Set<string>(st.collectedPostcards);
    uncollectedPostcards = POSTCARDS.filter((card) => !collectedPostcardSet.has(card.id));

    markers.syncMissions(
      director.getAvailableMissions(),
      director.getActiveStep(),
      st.bannerUnfurledIds,
    );
    markers.syncPostcards(POSTCARDS, collectedPostcardSet);
    city.setAlertBarricades(st.alertStars);
    city.syncBrokenWindows(new Set<string>(st.brokenWindows ?? []));
    city.setCelebrationLevel(st.completedSlots.length);
    if (interiors.getActiveId() === null) {
      const activeMission = director.getActiveMission();
      city.setAtmosphere(activeMission?.atmosphere ?? 'golden_hour', scene);
    }
  };

  const exitVehicleCleanly = (): void => {
    const activeVeh = vehicles.getActiveVehicle();
    if (!activeVeh) return;
    const safePos = vehicles.exitCurrentVehicle(store.getState().alertStars);
    if (safePos) {
      player.teleport(safePos, activeVeh.heading);
    }
    player.setVisible(true);
    store.setActiveVehicle(null, null);
  };

  const enterIndoorRoom = (sceneId: IndoorSceneId, forMissionStep: boolean): void => {
    exitVehicleCleanly();
    timingBar.close();
    outdoorReturnPos = { x: player.position.x, z: player.position.z };
    outdoorReturnHeading = player.heading;
    indoorMissionScene = forMissionStep ? sceneId : null;

    city.root.visible = false;
    vehicles.root.visible = false;
    npcs.root.visible = false;
    markers.root.visible = false;
    particles.root.visible = false;

    const cfg = interiors.enter(sceneId);
    scene.background = new THREE.Color(cfg.backgroundColor);
    scene.fog = null;
    scene.environmentIntensity = 0.42;

    player.setVisible(true);
    player.teleport(cfg.spawnPos, cfg.spawnHeading);
    hideSpeechBubbles();
    soundEngine.playSfx('door_open');
    hud.showToast(cfg.subtitle, 'info');
  };

  const exitIndoorRoom = (completedMissionStep: boolean): void => {
    if (interiors.getActiveId() === null) return;
    indoorMiniGame.close();
    interiors.exit();

    city.root.visible = true;
    vehicles.root.visible = true;
    npcs.root.visible = true;
    markers.root.visible = true;
    particles.root.visible = true;

    scene.fog = new THREE.Fog(city.getFogColor().getHex(), FOG_NEAR, FOG_FAR);
    scene.environmentIntensity = 0.62;
    const activeMission = director.getActiveMission();
    city.setAtmosphere(activeMission?.atmosphere ?? 'golden_hour', scene);
    soundEngine.playSfx('door_open');

    player.teleport(outdoorReturnPos, outdoorReturnHeading);
    player.setVisible(true);
    indoorMissionScene = null;
    if (completedMissionStep) {
      indoorStepCompletedThisFrame = true;
    }
    syncWorldMarkers();
  };

  const openWilliamsArticle = (): void => {
    if (!williamsArticleClaimed) {
      williamsArticleClaimed = true;
      store.adjustMeters(3, 2);
    }
    soundEngine.playSfx('newspaper_press');
    openNewspaperModal(createMrWilliamsNewspaper(store.getState()), false);
  };

  const indoorMiniGame = new IndoorMiniGameController(
    document.getElementById('app') ?? document.body,
    {
      onPlaySfx: (name) => soundEngine.playSfx(name),
      onCancel: () => {
        hud.showToast('Stepped back — press [E] at the golden ring anytime to continue!', 'info');
      },
      onComplete: (sceneId) => {
        const wasMission = indoorMissionScene === sceneId;
        exitIndoorRoom(wasMission);
        if (!wasMission) {
          store.adjustMeters(2, 2);
          soundEngine.playSfx('crowd_cheer');
          hud.showToast('Splendid indoor campaign work! (+2% Support, +2% Press)', 'support');
        }
      },
    },
  );

  const ensureGrandMarchStarted = (): void => {
    if (grandMarchActive) return;
    grandMarchActive = true;
    npcs.startGrandMarch(player.position, Math.max(32, store.getState().marchersRecruited));
  };

  const stopGrandMarchCleanly = (): void => {
    if (!grandMarchActive) return;
    grandMarchActive = false;
    npcs.stopGrandMarch();
  };

  const applyAccessibilitySync = (): void => {
    const acc = store.getState().accessibility;
    document.body.classList.toggle('dyslexia-mode', acc.dyslexiaMode);
    quality.setMode(acc.graphicsQuality ?? 'auto');
    syncVignette(acc.vignette ?? true);
    soundEngine.setMuted(acc.muted);
    if (acc.muted) {
      tts.stop();
    }
  };

  const toggleMute = (): void => {
    const nextMuted = !store.getState().accessibility.muted;
    store.setAccessibility({ muted: nextMuted });
    applyAccessibilitySync();
    hud.showToast(nextMuted ? 'Classroom Mute ON' : 'Sound ON', 'info');
  };

  const cycleRadioStation = (): void => {
    soundEngine.unlock();
    const next = store.cycleRadio();
    soundEngine.setStation(next);
    hud.showToast(RADIO_TOAST_LABELS[next], 'info');
  };

  const openBriefingModal = (missionId: MissionId): void => {
    const mission = getMissionById(missionId);
    const alternate = getAlternateBranch(missionId);
    store.setScreen('briefing');
    modals.showBriefing(mission, alternate);
  };

  const openNewspaperModal = (issue: NewspaperIssue, showReportAfter: boolean): void => {
    pendingReportAfterNewspaper = showReportAfter;
    store.setScreen('newspaper');
    modals.showNewspaper(issue);
  };

  const openScrapbookModal = (): void => {
    const st = store.getState();
    store.setScreen('scrapbook');
    modals.showScrapbook(POSTCARDS, st.collectedPostcards);
  };

  const openReportCardModal = (): void => {
    const st = store.getState();
    store.setScreen('report');
    modals.showReportCard(st, store.getCampaignProfile());
  };

  const openPauseModal = (): void => {
    const st = store.getState();
    store.setScreen('pause');
    modals.showPauseMenu(st, MISSIONS);
  };

  const openCertificateModal = (): void => {
    const st = store.getState();
    store.setScreen('certificate');
    modals.showCertificate(st, store.getCampaignProfile(), () => openReportCardModal());
  };

  const showMissionStamp = (mission: MissionDef): void => {
    const stamp = document.createElement('div');
    stamp.className = `dnw-mission-stamp dnw-mission-stamp--${resolveMissionBeaconColor(mission)}`;
    stamp.setAttribute('aria-hidden', 'true');
    const big = document.createElement('div');
    big.className = 'dnw-mission-stamp-big';
    big.textContent = 'MISSION COMPLETE';
    const small = document.createElement('div');
    small.className = 'dnw-mission-stamp-small';
    small.textContent = mission.title;
    stamp.append(big, small);
    appRoot.appendChild(stamp);
    soundEngine.playSfx('stamp');
    window.setTimeout(() => stamp.remove(), 2600);
  };

  /** Builds the learning screens that follow a finished mission (shown after the newspaper). */
  const queuePostMission = (missionId: MissionId, showReport: boolean): void => {
    const mission = getMissionById(missionId);
    const queue: PostMissionItem[] = [];
    if (MISSION_QUIZZES[missionId]) queue.push({ kind: 'quiz', missionId });
    const slot = mission.slot;
    if (
      (slot === 2 || slot === 4 || slot === 6) &&
      (mission.path === 'suffragist' || mission.path === 'suffragette') &&
      !store.getState().choiceReasons?.[slot]
    ) {
      queue.push({ kind: 'reason', slot, path: mission.path });
    }
    queue.push({ kind: 'unlocks' });
    if (showReport) queue.push({ kind: 'report' });
    postMissionQueue = queue;
  };

  /** Opens the next queued learning screen. Returns false when the queue is empty. */
  const advancePostMissionQueue = (): boolean => {
    while (postMissionQueue.length > 0) {
      const item = postMissionQueue.shift()!;
      if (item.kind === 'quiz') {
        const quiz = MISSION_QUIZZES[item.missionId];
        const mission = getMissionById(item.missionId);
        const answered = typeof store.getState().quizAnswers?.[item.missionId] === 'boolean';
        store.setScreen('quiz');
        modals.showQuiz(mission, quiz, REAL_OR_GAME[item.missionId], answered, (correct) => {
          store.recordQuizAnswer(item.missionId, correct);
        });
        return true;
      }
      if (item.kind === 'reason') {
        store.setScreen('reason');
        modals.showReasonPrompt(item.slot, item.path, (reason) => {
          store.setChoiceReason(item.slot, reason);
        });
        return true;
      }
      if (item.kind === 'unlocks') {
        const fresh = findNewUnlocks(store.getState());
        if (fresh.length === 0) continue;
        const unlock = fresh[0];
        store.markUnlockSeen(unlock.id);
        // Re-check after this one in case several unlocked together
        postMissionQueue.unshift({ kind: 'unlocks' });
        store.setScreen('quiz');
        soundEngine.playSfx('unlock_fanfare');
        modals.showUnlock(unlock, () => {
          const cur = store.getState().customization;
          const next =
            unlock.kind === 'outfit'
              ? { ...cur, outfitStyle: unlock.value as PlayerCustomization['outfitStyle'] }
              : { ...cur, sashColor: unlock.value as PlayerCustomization['sashColor'] };
          store.setCustomization(next);
          player.applyCustomization(store.getState().customization);
          hud.showToast(`Now wearing: ${unlock.label}`, 'support');
        });
        return true;
      }
      if (item.kind === 'report') {
        openReportCardModal();
        return true;
      }
    }
    return false;
  };

  const closeModalToPlaying = (): void => {
    tts.stop();
    const currentScreen = store.getState().screen;
    if (currentScreen === 'newspaper' && pendingReportAfterNewspaper) {
      pendingReportAfterNewspaper = false;
      openReportCardModal();
      return;
    }
    if (currentScreen !== 'pause' && currentScreen !== 'briefing' && advancePostMissionQueue()) {
      return;
    }
    pendingTeacherJumpOrigin = null;
    modals.hideAll();
    store.setScreen('playing');
    syncWorldMarkers();
  };

  // 6. UI Controllers (HUD, Minimap, Modals)
  const hud = new HudController(hudRoot, {
    onToggleMute: () => {
      soundEngine.unlock();
      toggleMute();
    },
    onCycleRadio: () => {
      cycleRadioStation();
    },
    onOpenScrapbook: () => {
      if (store.getState().screen === 'playing') {
        openScrapbookModal();
      }
    },
    onOpenPause: () => {
      if (store.getState().screen === 'playing') {
        openPauseModal();
      }
    },
    onLeaveMultiplayer: () => {
      leaveMultiplayerRoom();
    },
    // Invert vertical touch axis: hud.ts emits z = -1 for Up, while InputManager expects z = +1 for Forward
    onTouchAxis: (x: number, z: number) => {
      input.setTouchAxis(x, -z);
    },
    onTouchAction: (action) => {
      soundEngine.unlock();
      input.triggerTouchAction(action);
    },
  });

  const minimap = new MinimapRenderer(hud.getMinimapCanvas(), CITY_LAYOUT);

  const modals = new ModalController(
    modalRoot,
    {
      onStartNewOrContinue: (customization: PlayerCustomization, reset: boolean) => {
        soundEngine.unlock();
        if (reset) {
          const keepTitleAccessibility: Partial<AccessibilitySettings> = {
            dyslexiaMode: store.getState().accessibility.dyslexiaMode,
            muted: store.getState().accessibility.muted,
          };
          exitIndoorRoom(false);
          exitVehicleCleanly();
          stopGrandMarchCleanly();
          npcs.resetBobbiesAfterBail();
          npcs.resetCitizens();
          streetEvents.reset();
          markers.setStreetEvent(null);
          particles.clearChalk();
          timingBar.close();
          williamsArticleClaimed = false;
          postMissionQueue = [];
          stepChallenge.close();
          hideSpeechBubbles();
          store.resetSave();
          store.setCustomization(customization);
          store.setAccessibility(keepTitleAccessibility);
        } else {
          store.setCustomization(customization);
        }

        const latest = store.getState();
        applyAccessibilitySync();
        soundEngine.setStation(latest.radioStation);
        player.applyCustomization(latest.customization);
        player.setVisible(true);
        player.teleport(CITY_LAYOUT.playerStart, 0);
        store.setLocationContext(getDistrictAt(player.position.x, player.position.z), false);

        pendingReportAfterNewspaper = false;
        pendingTeacherJumpOrigin = null;
        modals.hideAll();
        store.setScreen('playing');
        syncWorldMarkers();
      },

      onAcceptMission: (id: MissionId) => {
        soundEngine.unlock();
        timingBar.close();
        const mission = getMissionById(id);

        // If the player switched branches inside a Teacher Jump briefing, reposition safely to the chosen branch
        if (pendingTeacherJumpOrigin !== null && pendingTeacherJumpOrigin !== id) {
          exitIndoorRoom(false);
          exitVehicleCleanly();
          const landing = computeMissionLandingPos(mission);
          player.teleport(landing, 0);
          player.setVisible(true);
          store.setLocationContext(getDistrictAt(player.position.x, player.position.z), false);
        }
        pendingTeacherJumpOrigin = null;

        store.startMission(id);
        if (id === 'm6_grand_march') {
          ensureGrandMarchStarted();
        } else {
          stopGrandMarchCleanly();
        }

        modals.hideAll();
        store.setScreen('playing');
        syncWorldMarkers();
        hud.showToast(`Mission Active: ${mission.title}`, 'info');
      },

      onCloseModal: () => {
        closeModalToPlaying();
      },

      onSelectBranchMission: (id: MissionId) => {
        openBriefingModal(id);
      },

      onTeacherJumpMission: (id: MissionId) => {
        soundEngine.unlock();
        timingBar.close();
        const mission = getMissionById(id);

        exitIndoorRoom(false);
        exitVehicleCleanly();
        stopGrandMarchCleanly();
        npcs.resetBobbiesAfterBail();
        postMissionQueue = [];
        stepChallenge.close();
        store.startMission(id);

        const landing = computeMissionLandingPos(mission);
        player.teleport(landing, 0);
        player.setVisible(true);
        store.setLocationContext(getDistrictAt(player.position.x, player.position.z), false);

        if (id === 'm6_grand_march') {
          ensureGrandMarchStarted();
        }

        pendingReportAfterNewspaper = false;
        pendingTeacherJumpOrigin = id;
        syncWorldMarkers();
        openBriefingModal(id);
      },

      onTeacherOpenReport: () => {
        openReportCardModal();
      },

      onTeacherResetSave: () => {
        tts.stop();
        timingBar.close();
        particles.clearChalk();
        exitIndoorRoom(false);
        exitVehicleCleanly();
        stopGrandMarchCleanly();
        npcs.resetBobbiesAfterBail();
        npcs.resetCitizens();
        streetEvents.reset();
        markers.setStreetEvent(null);
        williamsArticleClaimed = false;
        postMissionQueue = [];
        stepChallenge.close();
        hideSpeechBubbles();
        store.resetSave();

        const fresh = store.getState();
        applyAccessibilitySync();
        soundEngine.setStation(fresh.radioStation);
        player.applyCustomization(fresh.customization);
        player.setVisible(true);
        player.teleport(CITY_LAYOUT.playerStart, 0);
        pendingReportAfterNewspaper = false;
        pendingTeacherJumpOrigin = null;

        syncWorldMarkers();
        modals.showTitle(fresh, false);
      },

      onUpdateAccessibility: (patch: Partial<AccessibilitySettings>) => {
        store.setAccessibility(patch);
        applyAccessibilitySync();
        syncWorldMarkers();
      },

      onReadAloud: (text: string) => {
        if (store.getState().accessibility.muted) {
          tts.stop();
          return;
        }
        tts.speak(text);
      },

      onStopReadAloud: () => {
        tts.stop();
      },

      onPlaySfx: (name: SfxName) => {
        soundEngine.unlock();
        soundEngine.playSfx(name);
      },

      onSetPupilName: (name: string) => {
        store.setPupilName(name);
      },

      onOpenCertificate: () => {
        openCertificateModal();
      },

      onToggleFullscreen: () => {
        toggleFullscreen();
      },

      onOpenMultiplayer: (customization: PlayerCustomization, pupilName: string) => {
        soundEngine.unlock();
        store.setCustomization(customization);
        if (pupilName.trim()) store.setPupilName(pupilName);
        player.applyCustomization(store.getState().customization);
        openMultiplayerLobby();
      },
    },
    tts.isSupported(),
  );

  // 6b. Classroom Multiplayer Controllers (Room Code, Mini-Games & Host Whiteboard)
  const remotePlayers = new RemotePlayerRenderer(scene);
  let mpReturnScreen: 'title' | 'playing' = 'title';
  let hostSpectatorAngle = 0;
  let hostFollowId: string | null = null;
  let mpLastPhase: string = '';
  let bikeParadeLent = false;

  const formatMpTimer = (sec: number): string => {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  };

  const setHostSpectatorClarity = (enabled: boolean): void => {
    if (enabled) {
      if (scene.fog !== null) {
        scene.fog = null;
      }
      if (camera.far < 1000) {
        camera.far = 1100;
        camera.updateProjectionMatrix();
      }
    } else {
      if (interiors.getActiveId() === null && scene.fog === null) {
        scene.fog = new THREE.Fog(city.getFogColor().getHex(), FOG_NEAR, FOG_FAR);
      }
      if (camera.far !== 340) {
        camera.far = 340;
        camera.updateProjectionMatrix();
      }
    }
  };

  const syncMultiplayerState = (snap: MpRoomSnapshot): void => {
    remotePlayers.syncSnapshot(snap, mpClient.getPlayerId());

    if (mpClient.isHost()) {
      hostWhiteboard.updateSnapshot(snap);
      return;
    }

    const me = snap.players.find((p) => p.id === mpClient.getPlayerId());
    if (me) {
      const isBobby = snap.mode === 'infection_tag' && me.role === 'bobby';
      const isSeeker = snap.mode === 'hide_and_seek' && me.role === 'bobby';
      const carriesPressBag =
        snap.mode === 'stop_the_press' && snap.stopThePress?.carrierId === me.id;
      player.setBobbyDisguise(isBobby);
      player.setSpeedMultiplier(isBobby || isSeeker ? 1.13 : carriesPressBag ? 0.96 : 1.0);
      player.setCarryPlacard(
        (snap.mode === 'grand_march' || carriesPressBag) && !vehicles.getActiveVehicle(),
      );

      // Enforce vehicle policy if host switched to foot_only or bicycles_only mid-session
      const activeVeh = vehicles.getActiveVehicle();
      if (activeVeh) {
        const disallowed =
          snap.settings.vehiclePolicy === 'foot_only' ||
          (snap.settings.vehiclePolicy === 'bicycles_only' && activeVeh.kind !== 'bicycle');
        if (disallowed) {
          exitVehicleCleanly();
          hud.showToast(
            snap.settings.vehiclePolicy === 'foot_only'
              ? 'Host set this round to On Foot Only!'
              : 'Host set this round to Bicycles Only!',
            'info',
          );
        }
      }

      if (
        snap.mode === 'bike_tricks' &&
        (snap.phase === 'countdown' || snap.phase === 'active') &&
        interiors.getActiveId() === null
      ) {
        const ridingNow = vehicles.getActiveVehicle();
        if ((!ridingNow || ridingNow.kind !== 'bicycle') && !bikeParadeLent) {
          const lent = vehicles.lendParadeBicycle(player.position, player.heading);
          bikeParadeLent = true;
          if (lent) {
            player.setVisible(true);
            player.position.x = lent.x;
            player.position.z = lent.z;
            player.heading = lent.heading;
            store.setActiveVehicle(lent.id, lent.kind);
            hud.showToast('A Safety Bicycle is yours for the parade!', 'info');
          }
        }
      } else if (snap.mode !== 'bike_tricks') {
        bikeParadeLent = false;
      }

      // Extra Police Patrols toggle from Host (or Soapbox convergence phase!)
      const soapboxAlert =
        snap.mode === 'king_of_soapbox' && Boolean(snap.soapbox?.policeConverging);
      if ((snap.settings.extraPolice || soapboxAlert) && !isBobby && store.getState().alertStars < 2) {
        store.setAlertStars(2);
      } else if (!snap.settings.extraPolice && !soapboxAlert && store.getState().alertStars > 0) {
        store.setAlertStars(0);
      }

      // Build compact pupil HUD banner
      let timerText = '';
      if (snap.phase === 'countdown') {
        timerText = `START ${Math.ceil(snap.countdownSec)}s`;
      } else if (snap.phase === 'active' && snap.mode !== 'free_roam') {
        timerText = formatMpTimer(snap.remainingSec);
      } else if (snap.phase === 'finished') {
        timerText = 'DONE';
      }

      let roleBadge = '🟣 CAMPAIGNER';
      let roleTone: HudMultiplayerBannerData['roleTone'] = 'campaigner';
      let subText = `${snap.players.length} in city • Press [Space] to chant!`;

      if (snap.mode === 'infection_tag') {
        const remainingCamps = snap.players.filter((p) => p.role === 'campaigner').length;
        if (isBobby) {
          roleBadge = '👮 BOBBY — TAG!';
          roleTone = 'bobby';
          subText = `${remainingCamps} Campaigner${remainingCamps === 1 ? '' : 's'} left • [Space] Whistle`;
        } else {
          roleBadge = '🟣 EVADE BOBBIES!';
          roleTone = 'campaigner';
          subText = `${remainingCamps} surviving • Stay clear of flashing red radar dots!`;
        }
      } else if (snap.mode === 'grand_march' && snap.grandMarch) {
        const gm = snap.grandMarch;
        roleBadge = `🚩 MARCH ${gm.checkpointIndex + 1}/${gm.totalCheckpoints}`;
        roleTone = 'march';
        subText = `${gm.checkpointTitle} • In Zone ${gm.playersInZone}/${gm.playersRequired} • Chants ${gm.chantsCollected}/${gm.chantsRequired}`;
      } else if (snap.mode === 'district_blitz') {
        roleBadge = '⚡ RALLY BLITZ';
        roleTone = 'blitz';
        subText = `Race to the ${snap.blitzNodes.length} glowing beacons & press [E] or [Space]!`;
      } else if (snap.mode === 'turf_war' && snap.turfWar) {
        const tw = snap.turfWar;
        roleBadge = me.team === 'suffragist' ? '🔴 SUFFRAGIST' : '🟣 SUFFRAGETTE';
        roleTone = me.team === 'suffragist' ? 'bobby' : 'march';
        subText = `Districts 🔴 ${tw.suffragistDistricts} – ${tw.suffragetteDistricts} 🟣 • Chalk [C], Flyers [G], Chant [Space]!`;
      } else if (snap.mode === 'stop_the_press' && snap.stopThePress) {
        const stp = snap.stopThePress;
        if (carriesPressBag) {
          roleBadge = '📰 YOU HOLD THE BAG!';
          roleTone = 'march';
          subText = `Keep moving! Earning +16 pts/sec • ${stp.snatches} snatches so far`;
        } else {
          roleBadge = '📰 CHASE THE BAG!';
          roleTone = 'blitz';
          subText = stp.carrierName
            ? `Snatch the Extra Edition from ${stp.carrierName}! Follow the golden pin!`
            : `Sprint to Market Square to grab the Golden Dispatch Bag!`;
        }
      } else if (snap.mode === 'king_of_soapbox' && snap.soapbox) {
        const sb = snap.soapbox;
        roleBadge = sb.policeConverging ? '👮 HOLD STAGE!' : `📣 STAGE #${sb.stageNumber}`;
        roleTone = sb.policeConverging ? 'bobby' : 'blitz';
        subText = `${sb.stageTitle} • Moves in ${Math.ceil(sb.relocateInSec)}s • Chant [Space] inside ring!`;
      } else if (snap.mode === 'bike_tricks') {
        roleBadge = '🚲 BIKE TRICKS';
        roleTone = 'blitz';
        const leader = snap.bikeTricks?.leaderName;
        subText = leader
          ? `Leader: ${leader} • [Shift] Wheelie  [C] 360  [Q] Stoppie  [E] Hop`
          : 'Ride! [Shift] Wheelie  [C] 360  [Q] Stoppie  [E] Hop';
      } else if (snap.mode === 'hide_and_seek' && snap.hideAndSeek) {
        const hs = snap.hideAndSeek;
        if (snap.phase === 'countdown') {
          if (isSeeker) {
            roleBadge = '🔍 SEEKER';
            roleTone = 'blitz';
            subText = 'Cover your eyes — the search begins when the countdown ends!';
          } else {
            roleBadge = '🟣 HIDER';
            roleTone = 'campaigner';
            subText = 'Scatter, then hold [Shift] and stand still before the search begins!';
          }
        } else if (me.found) {
          roleBadge = '✓ FOUND';
          roleTone = 'campaigner';
          subText = `${hs.hidersLeft} still hiding • Seekers ${hs.seekerScore} pts`;
        } else if (isSeeker) {
          roleBadge = '🔍 SEEKER';
          roleTone = 'blitz';
          subText = `${hs.hidersLeft} still hiding • Walk close to find them • ${me.tags} found`;
        } else if (me.hiding) {
          roleBadge = '🙈 TUCKED';
          roleTone = 'campaigner';
          subText = `Stay still! ${hs.seekerCount} seeker${hs.seekerCount === 1 ? '' : 's'} looking`;
        } else {
          roleBadge = '🟣 HIDER';
          roleTone = 'campaigner';
          subText = `Hold [Shift] and stand still to tuck • ${hs.hidersLeft} still hiding`;
        }
      }

      if (snap.phase === 'finished' && snap.summary) {
        subText = `🏆 ${snap.summary.headline}`;
      }

      hud.updateMultiplayerBanner({
        roomCode: snap.roomCode,
        modeLabel: MODE_LABELS[snap.mode].short,
        timerText,
        roleBadge,
        roleTone,
        scoreText: `${me.score} pts`,
        subText,
      });

      if (snap.phase === 'finished' && mpLastPhase !== 'finished' && snap.summary) {
        hud.showToast(`🏆 ${snap.summary.headline}`, 'support');
      }
      mpLastPhase = snap.phase;
    }
  };

  const leaveMultiplayerRoom = (): void => {
    const wasHost = mpClient.isHost();
    mpClient.disconnect(true);
    remotePlayers.clear();
    hostWhiteboard.hide();
    setHostSpectatorClarity(false);
    hostFollowId = null;
    mpLastPhase = '';
    bikeParadeLent = false;
    player.setBobbyDisguise(false);
    player.setTuckPose(false);
    player.setSpeedMultiplier(1.0);
    player.setCarryPlacard(false);
    player.setVisible(true);
    markers.root.visible = true;
    hud.updateMultiplayerBanner(null);

    if (wasHost || mpReturnScreen === 'title') {
      store.setScreen('title');
      modals.showTitle(store.getState(), store.hasExistingSave());
    } else {
      modals.hideAll();
      store.setScreen('playing');
      syncWorldMarkers();
      hud.showToast('Returned to Single-Player Edinburgh.', 'info');
    }
  };

  const hostWhiteboard = new HostWhiteboardController(modalRoot, CITY_LAYOUT, {
    onStartMode: (mode, settings) => mpClient.hostStartMode(mode, settings),
    onUpdateSettings: (settings) => mpClient.hostUpdateSettings(settings),
    onEndRound: () => mpClient.hostEndRound(),
    onAddBots: (count) => mpClient.hostAddBots(count),
    onClearBots: () => mpClient.hostClearBots(),
    onKickPlayer: (pid) => mpClient.hostKick(pid),
    onToggleView3D: () => {
      needsStaticRender = true;
    },
    onFollowPlayer: (pid) => {
      hostFollowId = pid;
    },
    onCopyJoinLink: () => {
      const url = new URL(window.location.href);
      url.searchParams.set('room', mpClient.getRoomCode());
      const srv = getSavedServerUrl();
      if (mpClient.getTransport() === 'ws' && srv && !isDefaultServerUrl(srv)) {
        url.searchParams.set('server', srv);
      } else {
        url.searchParams.delete('server');
      }
      try {
        navigator.clipboard?.writeText(url.toString()).catch(() => undefined);
      } catch {
        // Ignore clipboard errors in non-secure contexts
      }
    },
    onToggleMute: () => {
      soundEngine.unlock();
      toggleMute();
    },
    onLeaveHost: () => leaveMultiplayerRoom(),
  });

  const mpLobby = new MultiplayerLobbyModal(modalRoot, {
    onConnect: (options: MpConnectOptions) => {
      soundEngine.unlock();
      mpClient.connect(options);
    },
    onClose: () => {
      if (mpReturnScreen === 'title') {
        store.setScreen('title');
        modals.showTitle(store.getState(), store.hasExistingSave());
      } else {
        closeModalToPlaying();
      }
    },
  });

  const mpClient = new MultiplayerClient({
    onConnected: (info) => {
      exitIndoorRoom(false);
      exitVehicleCleanly();
      stopGrandMarchCleanly();
      mpLastPhase = info.snapshot.phase;

      if (info.isHost) {
        store.setScreen('host_whiteboard');
        player.setVisible(false);
        markers.root.visible = false;
        hud.updateMultiplayerBanner(null);
        const label =
          info.transport === 'ws' ? '🌐 Live Server' : '💻 Local Practice / Multi-Tab';
        hostWhiteboard.show(info.roomCode, label, info.snapshot);
        remotePlayers.syncSnapshot(info.snapshot, info.playerId);
      } else {
        modals.hideAll();
        store.setScreen('playing');
        player.setVisible(true);
        // Hide single-player story beacons while in multiplayer room
        markers.syncMissions([], null, []);
        syncMultiplayerState(info.snapshot);
        hud.showToast(`Joined Classroom Room ${info.roomCode}!`, 'support');
      }
    },
    onSnapshot: (snapshot) => {
      syncMultiplayerState(snapshot);
    },
    onTeleport: (pos) => {
      if (interiors.getActiveId() !== null) {
        exitIndoorRoom(false);
      }
      exitVehicleCleanly();
      player.teleport({ x: pos.x, z: pos.z }, pos.heading);
      store.setLocationContext(getDistrictAt(pos.x, pos.z), false);
      if (pos.reason) {
        hud.showToast(pos.reason, 'info');
      }
    },
    onSfx: (sfx) => {
      soundEngine.playSfx(sfx);
    },
    onToast: (text, tone) => {
      if (!mpClient.isHost()) {
        hud.showToast(text, tone);
      }
    },
    onError: (message) => {
      // Don't keep offering a password the live server refused.
      if (message.startsWith('Wrong teacher password')) saveHostPassword('');
      if (store.getState().screen === 'multiplayer_lobby') {
        mpLobby.showStatus(message);
      } else {
        hud.showToast(message, 'alert');
      }
    },
    onDisconnected: (reason) => {
      leaveMultiplayerRoom();
      hud.showToast(reason, 'info');
    },
  });

  const openMultiplayerLobby = (prefillRoomCode?: string): void => {
    const curr = store.getState().screen;
    if (curr === 'title' || curr === 'playing' || curr === 'pause') {
      mpReturnScreen = curr === 'title' ? 'title' : 'playing';
    }
    if (mpClient.isConnected()) {
      mpClient.disconnect(true);
      remotePlayers.clear();
      hostWhiteboard.hide();
      hud.updateMultiplayerBanner(null);
    }
    store.setScreen('multiplayer_lobby');
    const st = store.getState();
    mpLobby.show({
      pupilName: st.pupilName ?? '',
      customization: st.customization,
      prefillRoomCode,
    });
  };

  // Sync body dyslexia class and audio mute on every store update
  store.subscribe((nextState) => {
    document.body.classList.toggle('dyslexia-mode', nextState.accessibility.dyslexiaMode);
    syncVignette(nextState.accessibility.vignette ?? true);
    soundEngine.setMuted(nextState.accessibility.muted);
    if (nextState.accessibility.muted) {
      tts.stop();
    }
  });

  // 7. Install Strictly Read-Only Telemetry (Contract H)
  installReadOnlyTelemetry({
    store,
    getPlayerPos: () => player.position,
    getPaused: () => store.getState().screen !== 'playing' || !webglOk || tabHidden,
    getFps: () => currentFps,
    getDrawCalls: () => lastDrawCalls,
    getWebglOk: () => webglOk,
  });

  // 8. Browser Lifecycle & Chromebook Safeguard Listeners
  const handleFirstGestureUnlock = (): void => {
    soundEngine.unlock();
  };
  window.addEventListener('pointerdown', handleFirstGestureUnlock, { passive: true });
  window.addEventListener('keydown', handleFirstGestureUnlock, { passive: true });

  // v2.2 Soft click on every menu button
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest?.('button');
      if (btn && !btn.disabled && !btn.closest('.dnw-quiz-options, .dnw-hud')) {
        soundEngine.playSfx('ui_click');
      }
    },
    true,
  );

  const handleResize = (): void => {
    const { w, h } = readCanvasSize();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (renderer) {
      renderer.setPixelRatio(quality.getState().pixelRatio);
      renderer.setSize(w, h, false);
    }
    needsStaticRender = true;
  };
  window.addEventListener('resize', handleResize);

  const handleVisibilityChange = (): void => {
    tabHidden = document.hidden;
    soundEngine.setPaused(tabHidden);
    if (!tabHidden) {
      lastFrameTime = performance.now();
      needsStaticRender = true;
    }
  };
  document.addEventListener('visibilitychange', handleVisibilityChange);

  canvasEl.addEventListener('webglcontextlost', (e: Event) => {
    e.preventDefault();
    webglOk = false;
  });

  canvasEl.addEventListener('webglcontextrestored', () => {
    webglOk = true;
    handleResize();
    lastFrameTime = performance.now();
    needsStaticRender = true;
  });

  // Initial sync & Title screen mount (or ?room=XXXX / ?autostart=1)
  syncWorldMarkers();
  const urlParams = new URLSearchParams(window.location.search);
  const urlRoomParam = normalizeRoomCode(urlParams.get('room') ?? '');
  if (urlRoomParam.length >= 3) {
    openMultiplayerLobby(urlRoomParam);
  } else if (urlParams.get('autostart') === '1') {
    modals.hideAll();
    store.setScreen('playing');
  } else {
    modals.showTitle(store.getState(), store.hasExistingSave());
  }
  hud.update(store.getState(), null, null, 0);

  if (import.meta.env.DEV) {
    const dbg = (window as unknown as Record<string, Record<string, unknown>>).__dnwDebug;
    if (dbg) {
      dbg.enterIndoorRoom = enterIndoorRoom;
      dbg.exitIndoorRoom = exitIndoorRoom;
      dbg.teleport = (x: number, z: number, heading = 0) => {
        if (interiors.getActiveId() !== null) exitIndoorRoom(false);
        exitVehicleCleanly();
        player.teleport({ x, z }, heading);
        store.setLocationContext(getDistrictAt(x, z), false);
      };
    }
  }

  // 9. Contextual Interaction Prompt Helper
  const updateInteractionPrompt = (
    activeStep: MissionStep | null,
    availableMissions: readonly MissionDef[],
    nearbyUnralliedCitizens: number,
  ): string | null => {
    const st = store.getState();
    const px = player.position.x;
    const pz = player.position.z;
    const activeVeh = vehicles.getActiveVehicle();

    // Priority 0: Classroom Multiplayer active mini-game prompts
    if (mpClient.isConnected() && !mpClient.isHost()) {
      const mpSnap = mpClient.getSnapshot();
      if (mpSnap?.mode === 'grand_march' && mpSnap.grandMarch && !mpSnap.grandMarch.completed) {
        const gm = mpSnap.grandMarch;
        const d = dist2D(px, pz, gm.checkpointPos.x, gm.checkpointPos.z);
        if (d <= gm.checkpointRadius) {
          markers.setPrompt(null, '');
          return `[Space / E] Chant Together at ${gm.checkpointTitle}! (${gm.chantsCollected}/${gm.chantsRequired})`;
        }
        markers.setPrompt(null, '');
        return `March to ${gm.checkpointTitle} (${Math.round(d)}m) — follow the golden beam!`;
      }
      if (mpSnap?.mode === 'district_blitz' && mpSnap.phase === 'active') {
        for (let i = 0; i < mpSnap.blitzNodes.length; i += 1) {
          const n = mpSnap.blitzNodes[i];
          if (dist2D(px, pz, n.x, n.z) <= n.radius) {
            promptWorldPosScratch.x = n.x;
            promptWorldPosScratch.y = 3.1;
            promptWorldPosScratch.z = n.z;
            markers.setPrompt(promptWorldPosScratch, n.action === 'chant' ? '[Space]' : '[E]');
            return n.action === 'chant'
              ? `[Space / E] ${n.title} (+${n.points} pts)!`
              : `[E] Complete ${n.title} (+${n.points} pts)!`;
          }
        }
      }
      if (mpSnap?.mode === 'turf_war' && mpSnap.phase === 'active') {
        markers.setPrompt(null, '');
        return '[C] Chalk Slogan (+15% Turf)  •  [G] Toss Flyers (+12%)  •  [Space] Chant (+10%)';
      }
      if (mpSnap?.mode === 'stop_the_press' && mpSnap.stopThePress && mpSnap.phase === 'active') {
        const stp = mpSnap.stopThePress;
        markers.setPrompt(null, '');
        if (stp.carrierId === mpClient.getPlayerId()) {
          return '📰 YOU HOLD THE EXTRA EDITION! Keep moving so classmates cannot snatch it!';
        }
        const d = Math.round(dist2D(px, pz, stp.x, stp.z));
        return stp.carrierName
          ? `Chase ${stp.carrierName} (${d}m) and run close to snatch the Extra Edition!`
          : `Sprint to the Golden Dispatch Bag in Market Square (${d}m)!`;
      }
      if (mpSnap?.mode === 'king_of_soapbox' && mpSnap.soapbox && mpSnap.phase === 'active') {
        const sb = mpSnap.soapbox;
        const d = dist2D(px, pz, sb.x, sb.z);
        markers.setPrompt(null, '');
        if (d <= sb.radius) {
          return `[Space / E] Chant on the ${sb.stageTitle} Soapbox (+25 pts)! Moves in ${Math.ceil(sb.relocateInSec)}s`;
        }
        return `Race to ${sb.stageTitle} Soapbox (${Math.round(d)}m) — follow the golden beam!`;
      }
      if (mpSnap?.mode === 'hide_and_seek' && mpSnap.phase !== 'finished') {
        const me = mpSnap.players.find((p) => p.id === mpClient.getPlayerId());
        markers.setPrompt(null, '');
        if (mpSnap.phase === 'countdown' && me?.role === 'bobby') {
          return 'Wait for the countdown, then walk the streets to find tucked classmates!';
        }
        if (me?.role === 'bobby') {
          return 'Walk right up to a classmate to find them. Tucked hiders are much harder to spot!';
        }
        if (me?.found) {
          return 'You have been found! Cheer the hiders who are still tucked away.';
        }
        return 'Hold [Shift] and stand still to tuck away. Walking in the open is easier to find!';
      }
    }

    // Priority 1: Active mission step prompts
    if (activeStep) {
      const dist = dist2D(px, pz, activeStep.interactPos.x, activeStep.interactPos.z);
      if (activeStep.kind === 'interact_point' && dist <= activeStep.radius) {
        let label = '[E] Act — Complete Step';
        let badge = '[E]';
        if (activeStep.indoorScene === 'parliament') {
          label = '[E] Enter Houses of Parliament (Commons Chamber)!';
        } else if (activeStep.indoorScene === 'press_cellar') {
          label = '[E] Enter Secret Royal Mile Printing Cellar!';
        } else if (activeStep.indoorScene === 'tea_rooms') {
          label = '[E] Enter WSPU Tea Rooms Parlor!';
        } else if (activeStep.windowTargetId) {
          label = '[Q / E] Toss Paper-Wrapped Stone at Empty Ministry Window';
          badge = '[Q]';
        } else if (activeStep.chalkAction) {
          label = '[C / E] Chalk "VOTES FOR WOMEN!" on Flagstones';
          badge = '[C]';
        } else if (activeStep.leafletAction) {
          label = '[G / E] Shower Fluttering Leaflets Over Princes Parade!';
          badge = '[G]';
        } else if (activeStep.requiresTimingBar) {
          label = `[E] ${activeStep.timingLabel ?? 'Start Action'}`;
        }
        promptWorldPosScratch.x = activeStep.interactPos.x;
        promptWorldPosScratch.y = 3.1;
        promptWorldPosScratch.z = activeStep.interactPos.z;
        markers.setPrompt(promptWorldPosScratch, badge);
        return label;
      }
      if (
        activeStep.kind === 'rally_citizens' &&
        dist <= activeStep.radius &&
        nearbyUnralliedCitizens > 0
      ) {
        const req = activeStep.requiredCount ?? 1;
        const label = `[E] Rally Citizen (${st.stepProgress}/${req})`;
        promptWorldPosScratch.x = px;
        promptWorldPosScratch.y = 3.0;
        promptWorldPosScratch.z = pz;
        markers.setPrompt(promptWorldPosScratch, '[E]');
        return label;
      }
      if (activeStep.kind === 'chant_challenge' && dist <= activeStep.radius) {
        const req = activeStep.requiredCount ?? 5;
        const label = `[Space] Chant in Rhythm (${st.stepProgress}/${req})`;
        promptWorldPosScratch.x = activeStep.interactPos.x;
        promptWorldPosScratch.y = 3.2;
        promptWorldPosScratch.z = activeStep.interactPos.z;
        markers.setPrompt(promptWorldPosScratch, '[Space]');
        return label;
      }
      if (activeStep.kind === 'grand_march_checkpoint') {
        const label =
          nearbyUnralliedCitizens > 0
            ? '[Space] Chant to Recruit Onlookers to the Grand March!'
            : '[Space] Lead Grand March Chant!';
        markers.setPrompt(null, '');
        return label;
      }
    }

    // Priority 1.5: Newspaper Kiosk Disguise when under Constable Alert
    if (st.alertStars >= 1 && !activeVeh && disguiseCooldown <= 0) {
      for (let i = 0; i < city.kioskPositions.length; i += 1) {
        const k = city.kioskPositions[i];
        if (dist2D(px, pz, k.x, k.z) <= 6.5) {
          promptWorldPosScratch.x = k.x;
          promptWorldPosScratch.y = 3.2;
          promptWorldPosScratch.z = k.z;
          markers.setPrompt(promptWorldPosScratch, '[E]');
          return '[E] Swap Hat at Newspaper Kiosk (-1★ Constable Alert)';
        }
      }
    }

    // Priority 2: Available mission start beacon (when no active mission)
    if (st.activeMissionId === null && availableMissions.length > 0) {
      let nearestMission: MissionDef | null = null;
      let nearestDist = Infinity;
      for (let i = 0; i < availableMissions.length; i += 1) {
        const m = availableMissions[i];
        const d = dist2D(px, pz, m.startPos.x, m.startPos.z);
        if (d <= MISSION_BEACON_INTERACT_RADIUS_M && d < nearestDist) {
          nearestDist = d;
          nearestMission = m;
        }
      }
      if (nearestMission) {
        const label = `[E] Talk to ${nearestMission.giverName} — ${nearestMission.title}`;
        promptWorldPosScratch.x = nearestMission.startPos.x;
        promptWorldPosScratch.y = 3.1;
        promptWorldPosScratch.z = nearestMission.startPos.z;
        markers.setPrompt(promptWorldPosScratch, '[E]');
        return label;
      }
    }

    // Priority 2.5: Live Street Event interaction prompt
    const activeEvent = streetEvents.getActive();
    if (activeEvent) {
      const evDist = dist2D(px, pz, activeEvent.def.pos.x, activeEvent.def.pos.z);
      if (evDist <= activeEvent.def.radius) {
        promptWorldPosScratch.x = activeEvent.def.pos.x;
        promptWorldPosScratch.y = 3.1;
        promptWorldPosScratch.z = activeEvent.def.pos.z;
        markers.setPrompt(
          promptWorldPosScratch,
          activeEvent.def.action === 'chant' ? '[Space]' : '[E]',
        );
        return activeEvent.def.prompt;
      }
    }

    // Priority 2.7: Unlocked Free-Roam Empty Ministry Windows ([Q])
    if (st.windowSmashingUnlocked && !activeVeh) {
      const broken = st.brokenWindows ?? [];
      for (let i = 0; i < MINISTRY_WINDOWS.length; i += 1) {
        const mw = MINISTRY_WINDOWS[i];
        if (broken.includes(mw.id)) continue;
        if (dist2D(px, pz, mw.interactPos.x, mw.interactPos.z) <= 8.5) {
          promptWorldPosScratch.x = mw.panePos.x;
          promptWorldPosScratch.y = 4.2;
          promptWorldPosScratch.z = mw.panePos.z;
          markers.setPrompt(promptWorldPosScratch, '[Q]');
          return `[Q] Toss Paper-Wrapped Stone — ${mw.label} (+Press, -Support)`;
        }
      }
    }

    // Priority 2.8: Anytime 3D Indoor Landmarks & Hidden Mr Williams Newsstand Extra Edition
    if (!activeVeh) {
      for (let i = 0; i < OUTDOOR_INDOOR_DOORS.length; i += 1) {
        const door = OUTDOOR_INDOOR_DOORS[i];
        if (dist2D(px, pz, door.pos.x, door.pos.z) <= door.radius) {
          promptWorldPosScratch.x = door.pos.x;
          promptWorldPosScratch.y = 3.2;
          promptWorldPosScratch.z = door.pos.z;
          markers.setPrompt(promptWorldPosScratch, '[E]');
          return door.prompt;
        }
      }
      if (
        st.alertStars === 0 &&
        dist2D(px, pz, MR_WILLIAMS_NEWSSTAND_POS.x, MR_WILLIAMS_NEWSSTAND_POS.z) <= 6.8
      ) {
        promptWorldPosScratch.x = MR_WILLIAMS_NEWSSTAND_POS.x;
        promptWorldPosScratch.y = 3.2;
        promptWorldPosScratch.z = MR_WILLIAMS_NEWSSTAND_POS.z;
        markers.setPrompt(promptWorldPosScratch, '[E]');
        return '[E] Read Extra Edition: "Local Teacher Mr Williams Supports Suffragists!"';
      }
    }

    // Priority 3: Nearby borrowable vehicle or tram when on foot
    if (!activeVeh) {
      const nearestVeh = vehicles.findNearestInteractable(
        player.position,
        VEHICLE_INTERACT_RADIUS_M,
      );
      if (nearestVeh) {
        const verb = nearestVeh.kind === 'tram' ? 'Board' : 'Borrow';
        const label = `[F] ${verb} ${VEHICLE_LABELS[nearestVeh.kind]}`;
        promptWorldPosScratch.x = nearestVeh.x;
        promptWorldPosScratch.y = nearestVeh.kind === 'tram' ? 4.4 : 2.6;
        promptWorldPosScratch.z = nearestVeh.z;
        markers.setPrompt(promptWorldPosScratch, '[F]');
        return label;
      }
    } else {
      const hornLabel =
        activeVeh.kind === 'bicycle'
          ? 'Ring Bell'
          : activeVeh.kind === 'tram'
            ? 'Tram Bell'
            : 'Horn';
      const exitVerb = activeVeh.kind === 'tram' ? 'Alight from' : 'Exit';
      markers.setPrompt(null, '');
      const parade = mpClient.getSnapshot();
      if (parade?.mode === 'bike_tricks' && activeVeh.kind === 'bicycle' && parade.phase !== 'finished') {
        return '[Shift] Wheelie • [C] 360 • [Q] Stoppie • [E] Hop • [F] Exit • [Space] Bell';
      }
      return `[F] ${exitVerb} ${VEHICLE_LABELS[activeVeh.kind]} • [G] Toss Leaflets • [Space] ${hornLabel}`;
    }

    markers.setPrompt(null, '');
    return null;
  };

  // Software-WebGL frame pacing: wait for the current WebGL2 draw to complete plus a short
  // breathing pause so CPU renderers (SwiftShader) stay responsive to UI & automation input.
  const afterSoftwareDraw = (cb: () => void): void => {
    const gl = renderer?.getContext() as WebGL2RenderingContext | null;
    const sync = gl && 'fenceSync' in gl ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync || !gl) {
      window.setTimeout(cb, 16);
      return;
    }
    gl.flush();
    const poll = (): void => {
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) {
        window.setTimeout(poll, 16);
      } else {
        gl.deleteSync(sync);
        window.setTimeout(cb, 16);
      }
    };
    window.setTimeout(poll, 0);
  };

  // 10. Main Fixed-Step Clamped Animation Loop
  const tickBody = (now: number): void => {
    renderedThisTick = false;

    const rawDt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, MAX_DT_SEC) : 0;

    // Measure live FPS over 0.5s sliding window
    fpsFrameCount += 1;
    const fpsElapsed = (now - fpsWindowStart) / 1000;
    if (fpsElapsed >= 0.5) {
      currentFps = Math.round(fpsFrameCount / fpsElapsed);
      fpsFrameCount = 0;
      fpsWindowStart = now;
      if (fpsOverlay) {
        fpsOverlay.textContent = `${currentFps} fps · ${lastDrawCalls} draws · ×${(renderer?.getPixelRatio() ?? 1).toFixed(2)}`;
      }
    }

    // Always poll input every frame to drain edge flags cleanly even during modals
    const snap = input.poll();

    if (tabHidden) {
      return;
    }

    // v2.2 Environmental soundscape (wind, crowds, birds, bells, engines, room tone)
    {
      const st = store.getState();
      const indoorId = interiors.getActiveId();
      const veh = vehicles.getActiveVehicle();
      envSnapshot.active = st.screen === 'playing' && !stepChallenge.isOpen();
      envSnapshot.indoor = indoorId;
      envSnapshot.district = indoorId ? null : st.currentDistrict;
      envSnapshot.twilight = director.getActiveMission()?.atmosphere === 'twilight';
      envSnapshot.crowd = lastCrowdEstimate;
      envSnapshot.vehicle = indoorId ? null : (veh?.kind ?? null);
      if (veh) {
        const top =
          veh.kind === 'bicycle' ? 9 : veh.kind === 'tram' ? 11 : veh.kind === 'delivery_van' ? 16 : 20;
        envSnapshot.vehicleSpeed = Math.min(1, Math.abs(veh.speed) / top);
      } else {
        envSnapshot.vehicleSpeed = 0;
      }
      soundEngine.updateEnvironment(dt, envSnapshot);
    }
    if (hoorayCooldown > 0) hoorayCooldown = Math.max(0, hoorayCooldown - dt);

    const screenBefore = store.getState().screen;

    // Global Mute hotkey (M) works on every screen
    if (snap.muteJustPressed) {
      soundEngine.unlock();
      toggleMute();
      if (store.getState().screen === 'pause') {
        modals.syncMuteState(store.getState().accessibility.muted);
      }
    }

    // Screen-specific modal hotkeys & frozen simulation when not playing
    if (screenBefore !== 'playing') {
      if (snap.pauseJustPressed) {
        if (
          screenBefore === 'pause' ||
          screenBefore === 'scrapbook' ||
          screenBefore === 'briefing' ||
          screenBefore === 'postcard'
        ) {
          closeModalToPlaying();
        }
      } else if (snap.scrapbookJustPressed && screenBefore === 'scrapbook') {
        closeModalToPlaying();
      }

      const activeScreen = store.getState().screen;
      const screenChanged = activeScreen !== lastRenderedScreen;
      lastRenderedScreen = activeScreen;

      // Gentle live 3D Edwardian skyline orbit on Title screen (throttled ~12 FPS to keep GPU light)
      if (activeScreen === 'title') {
        titleOrbitAngle += dt * 0.14;
        if (needsStaticRender || screenChanged || now - lastTitleRenderTime >= 80) {
          const focusX = -165;
          const focusZ = -175;
          camera.position.set(
            focusX + Math.cos(titleOrbitAngle) * 48,
            24,
            focusZ + Math.sin(titleOrbitAngle) * 48,
          );
          camera.lookAt(focusX, 5, focusZ);
          city.update(dt);
          markers.update(dt);
          hud.update(store.getState(), director.getActiveStep(), null, 0);
          renderFrame();
          lastTitleRenderTime = now;
          needsStaticRender = false;
          if (!shadersPrecompiled && now - bootTime > 600) {
            precompileShaders();
          }
        }
        return;
      }

      // Live Teacher Host Whiteboard Mode (2D Overview Map or fog-free 3D Spectator View)
      if (activeScreen === 'host_whiteboard') {
        remotePlayers.update(dt);
        hostWhiteboard.renderMapFrame(dt);
        hud.update(store.getState(), null, null, 0);

        if (hostWhiteboard.isView3D()) {
          setHostSpectatorClarity(true);
          hostSpectatorAngle += dt * 0.24;
          const mpSnap = mpClient.getSnapshot();
          const smoothLerp = Math.min(1, dt * 3.8);

          // Resolve camera target: specific pupil, smart Action Cam, or crisp high aerial overview
          let focusTarget: { x: number; z: number; heading?: number; dist: number; height: number } | null = null;

          if (hostFollowId && hostFollowId !== '__action__') {
            const pPos = remotePlayers.getAvatarPosition(hostFollowId);
            if (pPos) {
              focusTarget = { x: pPos.x, z: pPos.z, heading: pPos.heading, dist: 18, height: 12 };
            }
          } else if (hostFollowId === '__action__' && mpSnap) {
            if (mpSnap.mode === 'stop_the_press' && mpSnap.stopThePress) {
              const stp = mpSnap.stopThePress;
              const carrierPos = stp.carrierId ? remotePlayers.getAvatarPosition(stp.carrierId) : null;
              focusTarget = {
                x: carrierPos?.x ?? stp.x,
                z: carrierPos?.z ?? stp.z,
                dist: 34,
                height: 24,
              };
            } else if (mpSnap.mode === 'king_of_soapbox' && mpSnap.soapbox) {
              focusTarget = {
                x: mpSnap.soapbox.x,
                z: mpSnap.soapbox.z,
                dist: 42,
                height: 28,
              };
            } else if (mpSnap.mode === 'bike_tricks' && mpSnap.bikeTricks?.leaderId) {
              const leaderPos = remotePlayers.getAvatarPosition(mpSnap.bikeTricks.leaderId);
              if (leaderPos) {
                focusTarget = {
                  x: leaderPos.x,
                  z: leaderPos.z,
                  heading: leaderPos.heading,
                  dist: 22,
                  height: 12,
                };
              }
            } else if (mpSnap.mode === 'grand_march' && mpSnap.grandMarch) {
              focusTarget = {
                x: mpSnap.grandMarch.checkpointPos.x,
                z: mpSnap.grandMarch.checkpointPos.z,
                dist: 46,
                height: 30,
              };
            } else if (mpSnap.mode === 'hide_and_seek') {
              const seeker = mpSnap.players.find((p) => p.role === 'bobby');
              const leader = mpSnap.hideAndSeek?.leaderId
                ? mpSnap.players.find((p) => p.id === mpSnap.hideAndSeek?.leaderId)
                : undefined;
              const focus = seeker ?? leader;
              const sPos = focus ? remotePlayers.getAvatarPosition(focus.id) : null;
              if (sPos) {
                focusTarget = { x: sPos.x, z: sPos.z, dist: 32, height: 22 };
              }
            } else if (mpSnap.mode === 'infection_tag') {
              const bobby = mpSnap.players.find((p) => p.role === 'bobby');
              const bPos = bobby ? remotePlayers.getAvatarPosition(bobby.id) : null;
              if (bPos) {
                focusTarget = { x: bPos.x, z: bPos.z, dist: 32, height: 22 };
              }
            } else if (mpSnap.players.length > 0) {
              // Orbit the centroid of active pupils so the whiteboard always frames the crowd!
              let sumX = 0;
              let sumZ = 0;
              for (const p of mpSnap.players) {
                sumX += p.x;
                sumZ += p.z;
              }
              focusTarget = {
                x: sumX / mpSnap.players.length,
                z: sumZ / mpSnap.players.length,
                dist: 62,
                height: 44,
              };
            }
          }

          if (focusTarget) {
            let desiredX =
              focusTarget.heading !== undefined
                ? focusTarget.x - Math.sin(focusTarget.heading) * focusTarget.dist
                : focusTarget.x + Math.cos(hostSpectatorAngle) * focusTarget.dist;
            let desiredZ =
              focusTarget.heading !== undefined
                ? focusTarget.z - Math.cos(focusTarget.heading) * focusTarget.dist
                : focusTarget.z + Math.sin(hostSpectatorAngle) * focusTarget.dist;
            let desiredY = focusTarget.height;
            // Keep the camera out of buildings and monuments. Wide orbiting shots rise above
            // the rooftops first; otherwise the camera stops short of the first building on
            // the line from the target to the camera.
            let clear = 1;
            if (focusTarget.heading === undefined) {
              // A wide shot's target (e.g. the middle of the class) can sit inside a block,
              // so only the camera itself must be clear of buildings.
              for (const lift of [1, 1.4, 1.9, 2.6]) {
                desiredY = focusTarget.height * lift;
                if (!isInsideBuildingVolume(desiredX, desiredY, desiredZ)) break;
              }
            } else {
              clear = hostCameraClearFraction(focusTarget.x, focusTarget.z, desiredX, desiredY, desiredZ);
            }
            if (clear < 1) {
              desiredX = focusTarget.x + (desiredX - focusTarget.x) * clear;
              desiredZ = focusTarget.z + (desiredZ - focusTarget.z) * clear;
              desiredY = HOST_CAM_LOOK_HEIGHT + (desiredY - HOST_CAM_LOOK_HEIGHT) * clear;
              // Snap in rather than glide through the wall
              camera.position.set(desiredX, desiredY, desiredZ);
            }
            camera.position.x += (desiredX - camera.position.x) * smoothLerp;
            camera.position.y += (desiredY - camera.position.y) * smoothLerp;
            camera.position.z += (desiredZ - camera.position.z) * smoothLerp;
            camera.lookAt(focusTarget.x, HOST_CAM_LOOK_HEIGHT, focusTarget.z);
          } else {
            const radius = 165;
            const desiredX = Math.cos(hostSpectatorAngle) * radius;
            const desiredZ = Math.sin(hostSpectatorAngle) * radius;
            camera.position.x += (desiredX - camera.position.x) * smoothLerp;
            camera.position.y += (92 - camera.position.y) * smoothLerp;
            camera.position.z += (desiredZ - camera.position.z) * smoothLerp;
            camera.lookAt(0, 0, 0);
          }
          city.update(dt);
          particles.update(dt, city.chimneyTops);
          renderFrame();
        } else {
          setHostSpectatorClarity(false);
          if (needsStaticRender || screenChanged) {
            renderFrame();
            needsStaticRender = false;
          }
        }
        return;
      }

      // Static modals (pause, briefing, newspaper, scrapbook, report, multiplayer_lobby): render once on transition/resize only
      if (screenChanged) hideSpeechBubbles();
      if (needsStaticRender || screenChanged) {
        hud.update(store.getState(), director.getActiveStep(), null, 0);
        renderFrame();
        needsStaticRender = false;
      }
      return;
    }

    // === PLAYING STATE ===
    lastRenderedScreen = 'playing';

    if (snap.godModeToggled) {
      const on = !player.isGodMode();
      player.setGodMode(on, store.getState().alertStars);
      godModeBadge.hidden = !on;
      hud.showToast(on ? 'God mode on: fly with WASD, Space to climb, Shift to descend.' : 'God mode off.', 'info');
    }
    if (player.isGodMode() && store.getState().alertStars > 0) {
      // Untouchable: the police lose interest at once
      store.setAlertStars(0);
      city.setAlertBarricades(0);
    }

    if (leafletVisualCooldown > 0) leafletVisualCooldown = Math.max(0, leafletVisualCooldown - dt);
    if (leafletRallyCooldown > 0) leafletRallyCooldown = Math.max(0, leafletRallyCooldown - dt);
    if (chalkCooldown > 0) chalkCooldown = Math.max(0, chalkCooldown - dt);
    if (disguiseCooldown > 0) disguiseCooldown = Math.max(0, disguiseCooldown - dt);
    if (fenderBumpCooldown > 0) fenderBumpCooldown = Math.max(0, fenderBumpCooldown - dt);
    if (pedestrianSafetyCooldown > 0) {
      pedestrianSafetyCooldown = Math.max(0, pedestrianSafetyCooldown - dt);
    }

    // v2.2 Step Challenge mini-games (pause movement until finished; [Esc] steps back)
    if (stepChallenge.isOpen()) {
      stepChallenge.update(dt);
      if (snap.pauseJustPressed) {
        stepChallenge.cancel();
      } else if (snap.jumpOrAction || snap.interactJustPressed) {
        stepChallenge.handleActionKey();
      }
      if (stepChallenge.isOpen() || stepChallengeCompletedFor === null) {
        city.update(dt);
        particles.update(dt, city.chimneyTops);
        markers.update(dt);
        updateSpeechBubbles(dt);
        renderFrame();
        return;
      }
    }

    // Interactive Timing Mini-Bar Overlay (pauses movement cleanly until struck or cancelled)
    if (timingBar.isOpen()) {
      timingBar.update(dt);
      if (snap.pauseJustPressed) {
        timingBar.cancel();
      } else if (snap.jumpOrAction || snap.interactJustPressed) {
        timingBar.triggerStrike();
      }
      if (!timingBarCompletedThisFrame) {
        city.update(dt);
        particles.update(dt, city.chimneyTops);
        markers.update(dt);
        renderFrame();
        return;
      }
    }

    // Interactive Indoor Mini-Game Overlay (pauses movement cleanly; [Esc] cancels mini-game)
    if (indoorMiniGame.isOpen()) {
      indoorMiniGame.update(dt);
      interiors.update(dt);
      if (snap.pauseJustPressed) {
        indoorMiniGame.cancel();
      } else if (snap.jumpOrAction || snap.interactJustPressed) {
        indoorMiniGame.handleActionKey();
      }
      if (interiors.getActiveId() !== null) {
        renderFrame();
        return;
      }
    }

    // Hotkeys transitioning out of playing
    if (snap.pauseJustPressed) {
      openPauseModal();
      hud.update(store.getState(), director.getActiveStep(), null, 0);
      lastRenderedScreen = store.getState().screen;
      needsStaticRender = false;
      renderFrame();
      return;
    }

    if (snap.scrapbookJustPressed) {
      openScrapbookModal();
      hud.update(store.getState(), director.getActiveStep(), null, 0);
      lastRenderedScreen = store.getState().screen;
      needsStaticRender = false;
      renderFrame();
      return;
    }

    if (snap.radioJustPressed) {
      cycleRadioStation();
    }

    // === V2.1 INDOOR 3D MISSION ROOM LOOP (Parliament / Press Cellar / Tea Rooms) ===
    const activeInteriorId = interiors.getActiveId();
    if (activeInteriorId !== null) {
      const roomCfg = interiors.getActiveConfig()!;
      interiors.update(dt);
      player.updateIndoor(dt, snap, camera, roomCfg);
      const indoorStep = player.consumeFootstep();
      if (indoorStep.step) soundEngine.footstep(true, indoorStep.running);

      const hotspot = interiors.findNearbyHotspot(player.position);
      if (hotspot && snap.interactJustPressed) {
        if (hotspot.id === 'primary_game') {
          player.triggerWave(activeInteriorId === 'parliament' ? 'megaphone' : 'placard');
          indoorMiniGame.open(activeInteriorId);
        } else if (hotspot.id === 'williams_article') {
          openWilliamsArticle();
        } else if (hotspot.id === 'exit_door') {
          exitIndoorRoom(false);
          hud.showToast('Stepped back outside into Edwardian Edinburgh.', 'info');
          renderFrame();
          return;
        }
      }

      const indoorPrompt = hotspot
        ? hotspot.prompt
        : 'Explore with WASD • Stand in a glowing golden ring and press [E]!';
      hud.update(
        store.getState(),
        director.getActiveStep(),
        indoorPrompt,
        0,
        `🏛 INDOORS • ${roomCfg.title}`,
      );
      renderFrame();
      return;
    }

    // Vehicle Boarding / Dismounting ([F])
    if (snap.vehicleJustPressed) {
      const currentVeh = vehicles.getActiveVehicle();
      if (currentVeh) {
        const safePos = vehicles.exitCurrentVehicle(store.getState().alertStars);
        if (safePos) {
          player.teleport(safePos, currentVeh.heading);
        }
        player.setVisible(true);
        store.setActiveVehicle(null, null);
        hud.showToast('Stepped safely onto the pavement.', 'info');
      } else {
        const nearestVeh = vehicles.findNearestInteractable(
          player.position,
          VEHICLE_INTERACT_RADIUS_M,
        );
        if (nearestVeh) {
          const mpSnap = mpClient.isConnected() ? mpClient.getSnapshot() : null;
          const vehPolicy = mpSnap?.settings.vehiclePolicy ?? 'all';
          if (
            vehPolicy === 'foot_only' ||
            (vehPolicy === 'bicycles_only' && nearestVeh.kind !== 'bicycle')
          ) {
            hud.showToast(
              vehPolicy === 'foot_only'
                ? 'This classroom round is On Foot Only!'
                : 'This classroom round is Bicycles Only!',
              'info',
            );
          } else {
            const entered = vehicles.enterVehicle(nearestVeh.id);
            if (entered) {
              // Keep character visibly riding on Bicycle, open-top Motorcar, and open-top Tram upper deck!
              player.setVisible(entered.kind !== 'delivery_van');
              player.position.x = entered.x;
              player.position.z = entered.z;
              player.heading = entered.heading;
              store.setActiveVehicle(entered.id, entered.kind);
              soundEngine.playSfx(vehicleMountSfx(entered.kind));
              const verb = entered.kind === 'tram' ? 'Aboard' : 'Borrowed';
              hud.showToast(`${verb} ${VEHICLE_LABELS[entered.kind]}!`, 'info');
            }
          }
        }
      }
    }

    // Safety Bicycle Display: Shift wheelie, C 360, Q stoppie, E hop. Other rounds leave riding unchanged.
    const paradeSnap = mpClient.isConnected() ? mpClient.getSnapshot() : null;
    const paradeBike =
      paradeSnap?.mode === 'bike_tricks' &&
      paradeSnap.phase !== 'finished' &&
      vehicles.getActiveVehicle()?.kind === 'bicycle';
    if (paradeBike) {
      vehicles.setBicycleTrickCommands({
        wheelie: snap.sprint && snap.moveZ > 0.15,
        stoppie: snap.stoneJustPressed,
        hop: snap.interactJustPressed,
        spin: snap.chalkJustPressed,
      });
    } else {
      vehicles.setBicycleTrickCommands(null);
    }

    // Update Vehicles, Trams & 12 Ambient Cruising Cars (passing player.position so traffic brakes politely!)
    const vehRes = vehicles.update(dt, snap, store.getState().alertStars, player.position);
    const landedTricks = vehicles.consumeCompletedTricks();
    if (vehRes.hornTriggered) {
      soundEngine.playSfx(vehRes.hornTriggered);
    }
    if (vehRes.fenderBump && fenderBumpCooldown <= 0) {
      fenderBumpCooldown = 2.6;
      soundEngine.playSfx('car_horn');
      hud.showToast(
        'Fender bump! "Mind the brass headlamp, driver!" — Keep a steady speed in Edwardian traffic!',
        'info',
      );
    }

    // Update Player Controller & Chase Camera
    const activeVeh = vehicles.getActiveVehicle();
    if (activeVeh && activeVeh.kind !== 'tram') {
      const vehRadius = activeVeh.kind === 'bicycle' ? 0.65 : activeVeh.kind === 'delivery_van' ? 1.5 : 1.4;
      const pedCol = npcs.checkVehicleCitizenCollisions(
        { x: activeVeh.x, z: activeVeh.z },
        activeVeh.heading,
        activeVeh.speed,
        vehRadius,
      );
      if (pedCol.collided) {
        // Auto-brake safety governor: physically impossible to squash or drive through any citizen!
        vehicles.applyEmergencyBrake();
        if (pedestrianSafetyCooldown <= 0) {
          pedestrianSafetyCooldown = 3.5;
          const msg =
            RECKLESS_DRIVING_REMINDERS[recklessDrivingCount % RECKLESS_DRIVING_REMINDERS.length];
          recklessDrivingCount += 1;
          soundEngine.playSfx('car_horn');
          soundEngine.playSfx('whistle');
          store.adjustMeters(-3, 0);
          const stNow = store.getState();
          if (!stNow.accessibility.noArrestMode) {
            const targetStars = (recklessDrivingCount >= 2 ? 2 : 1) as AlertStars;
            if (stNow.alertStars < targetStars) {
              store.setAlertStars(targetStars);
              city.setAlertBarricades(targetStars);
            }
          }
          hud.showToast(msg, 'alert');
        }
      }
    }

    player.setCameraZoom(grandMarchActive ? 1.55 : 1);
    const activeVehAfterSafety = vehicles.getActiveVehicle();
    let moveSnap = snap;
    if (mpClient.isConnected() && !mpClient.isHost() && !activeVehAfterSafety && !player.isGodMode()) {
      const hideSnap = mpClient.getSnapshot();
      const hideMe = hideSnap?.players.find((p) => p.id === mpClient.getPlayerId());
      const hidingRound =
        hideSnap?.mode === 'hide_and_seek' &&
        (hideSnap.phase === 'countdown' || hideSnap.phase === 'active') &&
        hideMe?.role === 'campaigner' &&
        !hideMe.found;
      if (hidingRound && snap.sprint) {
        moveSnap = { ...snap, sprint: false };
        player.setTuckPose(true);
      } else {
        player.setTuckPose(false);
      }
    } else {
      player.setTuckPose(false);
    }
    if (activeVehAfterSafety) {
      followTargetScratch.pos.x = activeVehAfterSafety.x;
      followTargetScratch.pos.z = activeVehAfterSafety.z;
      followTargetScratch.heading = activeVehAfterSafety.heading;
      followTargetScratch.speed = activeVehAfterSafety.speed;
      followTargetScratch.kind = activeVehAfterSafety.kind;
      const trickPose = vehicles.getBicycleTrickPose();
      followTargetScratch.trickPitch = trickPose.pitch;
      followTargetScratch.trickHop = trickPose.hop;
      player.update(dt, moveSnap, camera, store.getState().alertStars, followTargetScratch);
    } else {
      player.update(dt, moveSnap, camera, store.getState().alertStars);
    }
    const outdoorStep = player.consumeFootstep();
    if (outdoorStep.step && !activeVehAfterSafety) soundEngine.footstep(false, outdoorStep.running);

    // Update NPCs (140 Citizens, Bobbies, Inspector MacLeod, Black Marias, Grand March)
    const stateBeforeNpcs = store.getState();
    npcs.setViewCamera(camera);
    const npcRes = npcs.update(
      dt,
      player.position,
      player.heading,
      stateBeforeNpcs.alertStars,
      stateBeforeNpcs.accessibility.noArrestMode,
      stateBeforeNpcs.inSafeHouse,
    );
    if (npcRes.whistleBlown) {
      soundEngine.playSfx('whistle');
    }
    lastCrowdEstimate = Math.min(
      1,
      (npcRes.nearbyUnralliedCitizens + (grandMarchActive ? 8 : 0)) / 8,
    );

    // Subtle placard wave when chanting on foot during M6 or chant steps
    if (snap.jumpOrAction && !activeVeh) {
      const currentStep = director.getActiveStep();
      if (
        currentStep &&
        (currentStep.kind === 'chant_challenge' ||
          currentStep.kind === 'grand_march_checkpoint')
      ) {
        player.triggerWave('placard');
      }
    }

    // --- V2.0 Mechanic: Fluttering Leaflet Toss ([G] — on foot, bike, motorcar, or open-top tram!) ---
    if (snap.leafletJustPressed && leafletVisualCooldown <= 0) {
      leafletVisualCooldown = 0.65;
      const launchY =
        activeVeh?.kind === 'tram' ? 4.35 : activeVeh?.kind === 'bicycle' ? 2.15 : 1.75;
      particles.spawnLeafletBurst(
        { x: player.position.x, y: launchY, z: player.position.z },
        player.heading,
      );
      soundEngine.playSfx('leaflet');
      if (!activeVeh) {
        player.triggerWave('placard');
      }
      if (mpClient.isConnected() && !mpClient.isHost()) {
        mpClient.sendDeed('leaflet');
      }
      if (leafletRallyCooldown <= 0) {
        leafletRallyCooldown = 4.0;
        npcs.rallyNearbyCitizens(player.position, 15.0, 2);
        hud.showToast('Fluttering "Votes for Women" leaflets tossed into the breeze!', 'support');
      }
    }

    // --- V2.0 Mechanic: Pavement Chalking ([C] — drop persistent "VOTES FOR WOMEN!" chalk slogan) ---
    if (snap.chalkJustPressed && !activeVeh && chalkCooldown <= 0) {
      chalkCooldown = 1.6;
      particles.addChalkSlogan(player.position, player.heading);
      particles.spawnCheerSparkles({ x: player.position.x, y: 0.4, z: player.position.z });
      soundEngine.playSfx('chalk_scrape');
      npcs.gatherCrowdAround(player.position, 24, 4);
      player.triggerWave('placard');
      if (mpClient.isConnected() && !mpClient.isHost()) {
        mpClient.sendDeed('chalk');
      }
      hud.showToast('Chalked "VOTES FOR WOMEN!" on the Edinburgh flagstones!', 'support');
    }

    // --- V2.0 Mechanic: Newspaper Kiosk Disguise ([E] while alertStars >= 1) ---
    let disguiseUsedThisFrame = false;
    if (
      snap.interactJustPressed &&
      !activeVeh &&
      store.getState().alertStars >= 1 &&
      disguiseCooldown <= 0
    ) {
      for (let i = 0; i < city.kioskPositions.length; i += 1) {
        const k = city.kioskPositions[i];
        if (dist2D(player.position.x, player.position.z, k.x, k.z) <= 6.5) {
          disguiseUsedThisFrame = true;
          disguiseCooldown = 15.0;
          const prevStars = store.getState().alertStars;
          const nextStars = Math.max(0, prevStars - 1) as AlertStars;
          store.setAlertStars(nextStars);
          city.setAlertBarricades(nextStars);
          npcs.resetBobbiesAfterBail();
          particles.spawnCheerSparkles({ x: k.x, y: 2.2, z: k.z });
          soundEngine.playSfx('disguise_swap');
          hud.showToast(
            nextStars === 0
              ? 'Hat swapped at Newspaper Kiosk — Constable Alert cleared!'
              : `Hat swapped at Newspaper Kiosk! Alert lowered to ${nextStars}★!`,
            'support',
          );
          break;
        }
      }
    }

    // Check 12 Hidden History Postcards (auto-pickup within 3.2m or [E] within 4.6m)
    let postcardCollected = false;
    let postcardPopup: PostcardDef | null = null;
    for (let i = 0; i < uncollectedPostcards.length; i += 1) {
      const card = uncollectedPostcards[i];
      const d = dist2D(player.position.x, player.position.z, card.position.x, card.position.z);
      if (
        d <= POSTCARD_AUTO_PICKUP_RADIUS_M ||
        (snap.interactJustPressed && d <= POSTCARD_INTERACT_PICKUP_RADIUS_M)
      ) {
        if (store.collectPostcard(card.id)) {
          postcardCollected = true;
          soundEngine.playSfx('postcard_pickup');
          particles.spawnCheerSparkles({ x: card.position.x, y: 1.4, z: card.position.z });
          const count = store.getState().collectedPostcards.length;
          hud.showToast(
            `History Postcard #${card.number}: ${card.title} (${count}/12)`,
            'support',
          );
          if (!postcardPopup) postcardPopup = card;
        }
      }
    }
    if (postcardCollected) {
      syncWorldMarkers();
    }
    if (postcardPopup && !timingBar.isOpen() && !stepChallenge.isOpen()) {
      const stNow = store.getState();
      const count = stNow.collectedPostcards.length;
      const nextReward = UNLOCKS.find(
        (u) => !u.isUnlocked(stNow) && /postcard/i.test(u.requirement),
      );
      const hint = nextReward
        ? `Next reward: ${nextReward.label} — ${nextReward.requirement} (you have ${count}).`
        : null;
      postMissionQueue = [{ kind: 'unlocks' }, ...postMissionQueue];
      store.setScreen('postcard');
      modals.showPostcardPopup(postcardPopup, POSTCARD_DID_YOU_KNOW[postcardPopup.id], count, hint);
      hideSpeechBubbles();
      lastRenderedScreen = 'postcard';
      renderFrame();
      return;
    }

    // Check Available Mission Start Beacons ([E] when no mission active)
    let openedBriefingThisFrame = false;
    const availableMissions = director.getAvailableMissions();
    if (
      store.getState().activeMissionId === null &&
      snap.interactJustPressed &&
      !disguiseUsedThisFrame &&
      availableMissions.length > 0
    ) {
      let nearestMission: MissionDef | null = null;
      let nearestDist = Infinity;
      for (let i = 0; i < availableMissions.length; i += 1) {
        const m = availableMissions[i];
        const d = dist2D(player.position.x, player.position.z, m.startPos.x, m.startPos.z);
        if (d <= MISSION_BEACON_INTERACT_RADIUS_M && d < nearestDist) {
          nearestDist = d;
          nearestMission = m;
        }
      }
      if (nearestMission) {
        openedBriefingThisFrame = true;
        pendingTeacherJumpOrigin = null;
        openBriefingModal(nearestMission.id);
      }
    }

    // Update MissionDirector (Safe Houses, Heat Decay, Active Mission Steps, Rewards)
    let missionConsumedWindowAction = false;
    let enteredIndoorThisFrame = false;
    let missionConsumedInteract = false;
    if (!openedBriefingThisFrame && store.getState().screen === 'playing') {
      const stepBeforeUpdate = director.getActiveStep();
      let effectiveInteract = snap.interactJustPressed && !disguiseUsedThisFrame;

      if (stepBeforeUpdate && stepBeforeUpdate.kind === 'interact_point') {
        const stepDist = dist2D(
          player.position.x,
          player.position.z,
          stepBeforeUpdate.interactPos.x,
          stepBeforeUpdate.interactPos.z,
        );
        const inRange = stepDist <= stepBeforeUpdate.radius;

        if (inRange && stepBeforeUpdate.indoorScene) {
          if (indoorStepCompletedThisFrame) {
            effectiveInteract = true;
            indoorStepCompletedThisFrame = false;
          } else if (effectiveInteract) {
            effectiveInteract = false;
            enteredIndoorThisFrame = true;
            enterIndoorRoom(stepBeforeUpdate.indoorScene, true);
          }
        } else if (inRange && stepBeforeUpdate.windowTargetId && (snap.stoneJustPressed || effectiveInteract)) {
          effectiveInteract = true;
          missionConsumedWindowAction = true;
        } else if (inRange && stepBeforeUpdate.chalkAction && (snap.chalkJustPressed || effectiveInteract)) {
          effectiveInteract = true;
        } else if (inRange && stepBeforeUpdate.leafletAction && (snap.leafletJustPressed || effectiveInteract)) {
          effectiveInteract = true;
        }

        // v2.2 Step Challenge mini-game (takes the place of the timing bar where one exists)
        const challengeSpec = inRange ? getStepChallenge(stepBeforeUpdate.id) : null;
        if (challengeSpec) {
          if (stepChallengeCompletedFor === stepBeforeUpdate.id) {
            effectiveInteract = true;
            stepChallengeCompletedFor = null;
          } else if (effectiveInteract) {
            effectiveInteract = false;
            missionConsumedInteract = true;
            const stepId = stepBeforeUpdate.id;
            markers.setPrompt(null, '');
            stepChallenge.open(
              challengeSpec,
              () => {
                stepChallengeCompletedFor = stepId;
                particles.spawnCheerSparkles({
                  x: player.position.x,
                  y: 2.2,
                  z: player.position.z,
                });
              },
              () => {
                hud.showToast('Stepped back — press [E] at the beacon to try again.', 'info');
              },
            );
          }
        } else if (inRange && stepBeforeUpdate.requiresTimingBar) {
          if (timingBarCompletedThisFrame) {
            effectiveInteract = true;
            timingBarCompletedThisFrame = false;
          } else if (effectiveInteract) {
            effectiveInteract = false;
            missionConsumedInteract = true;
            timingBar.open(stepBeforeUpdate.timingLabel ?? 'Steady Hands!', () => {
              timingBarCompletedThisFrame = true;
              particles.spawnCheerSparkles({
                x: player.position.x,
                y: 2.2,
                z: player.position.z,
              });
            });
          }
        }
      }

      if (enteredIndoorThisFrame) {
        const roomCfg = interiors.getActiveConfig()!;
        player.updateIndoor(0, snap, camera, roomCfg);
        hud.update(
          store.getState(),
          director.getActiveStep(),
          'Explore with WASD • Stand in a glowing golden ring and press [E]!',
          0,
          `🏛 INDOORS • ${roomCfg.title}`,
        );
        renderFrame();
        return;
      }

      directorCtxScratch.playerPos = player.position;
      directorCtxScratch.activeVehicleKind = store.getState().activeVehicleKind;
      directorCtxScratch.interactPressed = effectiveInteract;
      directorCtxScratch.chantPressed = snap.jumpOrAction;
      directorCtxScratch.nearbyCitizenCount = npcRes.nearbyUnralliedCitizens;
      directorCtxScratch.bobbyHasLOS = npcRes.bobbyHasLOS;
      directorCtxScratch.dt = dt;

      const events = director.update(directorCtxScratch);
      if (events.length > 0 && effectiveInteract) {
        missionConsumedInteract = true;
      }
      let markersDirty = false;

      for (let i = 0; i < events.length; i += 1) {
        const ev = events[i];
        if (ev.sfx) {
          soundEngine.playSfx(ev.sfx);
        }

        switch (ev.type) {
          case 'citizen_rallied': {
            const activeMission = director.getActiveMission();
            const convertMax = activeMission?.id === 'm6_grand_march' ? 5 : 1;
            npcs.rallyNearbyCitizens(player.position, 13.0, convertMax);
            player.triggerWave('placard');
            if (stepBeforeUpdate?.chalkAction) {
              particles.addChalkSlogan(stepBeforeUpdate.interactPos, player.heading);
              particles.spawnCheerSparkles({ x: player.position.x, y: 0.6, z: player.position.z });
            } else if (stepBeforeUpdate?.leafletAction) {
              particles.spawnLeafletBurst(
                { x: player.position.x, y: 4.35, z: player.position.z },
                player.heading,
              );
            }
            if (ev.toast) hud.showToast(ev.toast, 'support');
            break;
          }
          case 'chant_pulse': {
            player.triggerWave('megaphone');
            particles.spawnCheerSparkles({ x: player.position.x, y: 2.2, z: player.position.z });
            break;
          }
          case 'banner_unfurled': {
            player.triggerWave('placard');
            particles.spawnCheerSparkles({ x: player.position.x, y: 2.5, z: player.position.z });
            markersDirty = true;
            if (ev.toast) hud.showToast(ev.toast, 'press');
            break;
          }
          case 'alert_escalated': {
            city.setAlertBarricades(store.getState().alertStars);
            if (ev.toast) hud.showToast(ev.toast, 'alert');
            break;
          }
          case 'alert_cleared': {
            city.setAlertBarricades(0);
            npcs.resetBobbiesAfterBail();
            if (ev.toast) hud.showToast(ev.toast, 'support');
            break;
          }
          case 'step_complete': {
            if (stepBeforeUpdate?.windowTargetId) {
              const targetWin = MINISTRY_WINDOWS.find((w) => w.id === stepBeforeUpdate.windowTargetId);
              if (targetWin) {
                particles.spawnGlassShatter(targetWin.panePos);
              }
              city.syncBrokenWindows(new Set<string>(store.getState().brokenWindows ?? []));
            }
            if (ev.missionId === 'm6_grand_march') {
              ensureGrandMarchStarted();
            }
            markersDirty = true;
            break;
          }
          case 'mission_complete': {
            if (ev.missionId === 'm6_grand_march') {
              stopGrandMarchCleanly();
            }
            city.setAlertBarricades(0);
            markersDirty = true;
            if (ev.toast) hud.showToast(ev.toast, 'support');
            if (ev.missionId) {
              showMissionStamp(getMissionById(ev.missionId));
              queuePostMission(ev.missionId, ev.missionId === 'm6_grand_march');
            }
            if (ev.newspaper) {
              soundEngine.playSfx('newspaper_press');
              openNewspaperModal(ev.newspaper, false);
            } else if (ev.missionId) {
              advancePostMissionQueue();
            }
            break;
          }
          case 'step_progress': {
            if (ev.toast) hud.showToast(ev.toast, 'support');
            break;
          }
          case 'sfx': {
            if (ev.toast) hud.showToast(ev.toast, 'info');
            break;
          }
        }
      }

      if (markersDirty) {
        syncWorldMarkers();
      }
    }

    // --- V2.1 Mechanic: Anytime 3D Indoor Doors & Hidden Princes Parade Mr Williams Extra Edition ---
    if (
      !openedBriefingThisFrame &&
      !enteredIndoorThisFrame &&
      !missionConsumedInteract &&
      !disguiseUsedThisFrame &&
      snap.interactJustPressed &&
      !activeVeh &&
      store.getState().screen === 'playing'
    ) {
      let handledIndoorOrPaper = false;
      for (let i = 0; i < OUTDOOR_INDOOR_DOORS.length; i += 1) {
        const door = OUTDOOR_INDOOR_DOORS[i];
        if (dist2D(player.position.x, player.position.z, door.pos.x, door.pos.z) <= door.radius) {
          handledIndoorOrPaper = true;
          const doorSnap = mpClient.isConnected() ? mpClient.getSnapshot() : null;
          if (
            doorSnap?.mode === 'hide_and_seek' &&
            (doorSnap.phase === 'countdown' || doorSnap.phase === 'active')
          ) {
            hud.showToast('Stay out on the streets — the secret meeting is a hide and seek round!', 'info');
            break;
          }
          enterIndoorRoom(door.id, false);
          const roomCfg = interiors.getActiveConfig()!;
          player.updateIndoor(0, snap, camera, roomCfg);
          hud.update(
            store.getState(),
            director.getActiveStep(),
            'Explore with WASD • Stand in a glowing golden ring and press [E]!',
            0,
            `🏛 INDOORS • ${roomCfg.title}`,
          );
          renderFrame();
          return;
        }
      }
      if (
        !handledIndoorOrPaper &&
        store.getState().alertStars === 0 &&
        dist2D(
          player.position.x,
          player.position.z,
          MR_WILLIAMS_NEWSSTAND_POS.x,
          MR_WILLIAMS_NEWSSTAND_POS.z,
        ) <= 6.8
      ) {
        openWilliamsArticle();
      }
    }

    // --- V2.0 Mechanic: Post-1912 Unlocked Free-Roam Empty Ministry Window-Smashing ([Q]) ---
    if (
      !openedBriefingThisFrame &&
      !missionConsumedWindowAction &&
      snap.stoneJustPressed &&
      !activeVeh &&
      store.getState().screen === 'playing' &&
      store.getState().windowSmashingUnlocked
    ) {
      const broken = store.getState().brokenWindows ?? [];
      for (let i = 0; i < MINISTRY_WINDOWS.length; i += 1) {
        const mw = MINISTRY_WINDOWS[i];
        if (broken.includes(mw.id)) continue;
        if (dist2D(player.position.x, player.position.z, mw.interactPos.x, mw.interactPos.z) <= 8.5) {
          if (store.recordBrokenWindow(mw.id)) {
            particles.spawnGlassShatter(mw.panePos);
            soundEngine.playSfx('glass_shatter');
            player.triggerWave('placard');
            store.adjustMeters(-2, 4);
            city.syncBrokenWindows(new Set<string>(store.getState().brokenWindows ?? []));
            if (!store.getState().accessibility.noArrestMode && store.getState().alertStars < 2) {
              store.setAlertStars(2);
              city.setAlertBarricades(2);
              soundEngine.playSfx('whistle');
            }
            hud.showToast(
              `Shattered ${mw.label} with a paper-wrapped stone! (+4% Press, -2% Support)`,
              'press',
            );
          }
          break;
        }
      }
    }

    // Classroom Multiplayer: Update remote classmates & send local pupil state/actions
    if (mpClient.isConnected() && !mpClient.isHost()) {
      remotePlayers.update(dt);
      const activeMpVeh = vehicles.getActiveVehicle();
      const playerSpeed = activeMpVeh ? Math.abs(activeMpVeh.speed) : player.getHorizontalSpeed();
      const curDistrict = getDistrictAt(player.position.x, player.position.z);
      const sentPose = vehicles.getBicycleTrickPose();
      const trickLanded = landedTricks.length > 0;
      const hideSnap = mpClient.getSnapshot();
      const hideMe = hideSnap?.players.find((p) => p.id === mpClient.getPlayerId());
      const wantHide =
        hideSnap?.mode === 'hide_and_seek' &&
        (hideSnap.phase === 'countdown' || hideSnap.phase === 'active') &&
        hideMe?.role === 'campaigner' &&
        !hideMe.found &&
        !activeMpVeh &&
        !player.isGodMode() &&
        snap.sprint &&
        playerSpeed <= HIDE_AND_SEEK_RULES.tuckMaxSpeed;
      mpClient.sendPlayerState(
        player.position.x,
        player.position.z,
        player.heading,
        playerSpeed,
        activeMpVeh ? activeMpVeh.kind : null,
        curDistrict,
        now,
        sentPose.trick,
        sentPose.amount,
        trickLanded,
        wantHide,
      );
      if (trickLanded && activeMpVeh?.kind === 'bicycle') {
        for (const kind of landedTricks) {
          mpClient.sendTrick(kind, playerSpeed);
        }
      }

      if (snap.jumpOrAction) {
        mpClient.sendChant();
        const mpSnap = mpClient.getSnapshot();
        const me = mpSnap?.players.find((p) => p.id === mpClient.getPlayerId());
        if (mpSnap?.mode === 'infection_tag' && me?.role === 'bobby') {
          soundEngine.playSfx('whistle');
        } else {
          soundEngine.playSfx('chant');
          if (!activeMpVeh) player.triggerWave('placard');
          particles.spawnCheerSparkles({ x: player.position.x, y: 1.7, z: player.position.z });
        }
      }
      if (snap.interactJustPressed) {
        mpClient.sendInteract();
      }
    }

    // Non-Violent Arrest & Spinning Bail Newspaper Flow (single-player only; in MP Extra Police resets cleanly)
    const stateAfterDirector = store.getState();
    if (
      stateAfterDirector.screen === 'playing' &&
      npcRes.caughtPlayer &&
      !stateAfterDirector.accessibility.noArrestMode &&
      !player.isGodMode() &&
      !stateAfterDirector.inSafeHouse &&
      stateAfterDirector.alertStars > 0
    ) {
      if (mpClient.isConnected()) {
        exitVehicleCleanly();
        player.teleport(CITY_LAYOUT.bailHouseRespawn, 0);
        npcs.resetBobbiesAfterBail();
        hud.showToast('Caught by an Edwardian patrol! Escorted back to Calton Bail House!', 'alert');
        soundEngine.playSfx('whistle');
      } else {
        exitVehicleCleanly();
        timingBar.close();
        player.teleport(CITY_LAYOUT.bailHouseRespawn, 0);
        player.setVisible(true);
        npcs.resetBobbiesAfterBail();
        city.setAlertBarricades(0);

        const arrestIssue = store.recordArrest();
        store.setLocationContext(getDistrictAt(player.position.x, player.position.z), false);
        syncWorldMarkers();
        soundEngine.playSfx('newspaper_press');
        openNewspaperModal(arrestIssue, false);
      }
    }

    // Update Live Edwardian Street Events (Soapbox Debates, Newsboy Rushes, Flash Banners, Bandstand Sing-Alongs)
    const stateBeforeEvents = store.getState();
    if (stateBeforeEvents.screen === 'playing') {
      const newlySpawned = streetEvents.update(dt, player.position, !grandMarchActive);
      if (newlySpawned) {
        npcs.gatherCrowdAround(newlySpawned.pos, 60, 10);
        markers.setStreetEvent(newlySpawned.pos);
        hud.showToast(newlySpawned.announceToast, 'info');
      }

      const activeEv = streetEvents.getActive();
      if (activeEv) {
        markers.setStreetEvent(activeEv.def.pos);
        const evDist = dist2D(
          player.position.x,
          player.position.z,
          activeEv.def.pos.x,
          activeEv.def.pos.z,
        );
        const triggered =
          evDist <= activeEv.def.radius &&
          !openedBriefingThisFrame &&
          ((activeEv.def.action === 'interact' && snap.interactJustPressed) ||
            (activeEv.def.action === 'chant' && snap.jumpOrAction));

        if (triggered) {
          const done = streetEvents.completeActive();
          if (done) {
            markers.setStreetEvent(null);
            store.adjustMeters(done.supportDelta, done.pressDelta);
            npcs.rallyNearbyCitizens(done.pos, 18.0, 6);
            particles.spawnCheerSparkles({ x: done.pos.x, y: 1.6, z: done.pos.z });
            player.triggerWave(done.action === 'chant' ? 'megaphone' : 'placard');
            soundEngine.playSfx(done.action === 'chant' ? 'megaphone' : 'crowd_cheer');
            if (
              done.triggersOneStarAlert &&
              !store.getState().accessibility.noArrestMode &&
              store.getState().alertStars < 1
            ) {
              store.setAlertStars(1);
              soundEngine.playSfx('whistle');
            }
            hud.showToast(done.completeToast, done.pressDelta > done.supportDelta ? 'press' : 'support');
          }
        }
      } else {
        markers.setStreetEvent(null);
      }
    }

    // Update 3D City Bunting, Clouds, Particles, Barricades & Markers
    const latestState = store.getState();
    const activeStep = director.getActiveStep();
    const currentAvailable = director.getAvailableMissions();

    city.setAlertBarricades(latestState.alertStars);
    city.update(dt);
    particles.update(dt, city.chimneyTops);

    const promptText =
      latestState.screen === 'playing'
        ? updateInteractionPrompt(activeStep, currentAvailable, npcRes.nearbyUnralliedCitizens)
        : null;
    markers.setViewerPos(player.position.x, player.position.z);
    markers.update(dt);
    if (latestState.screen === 'playing') {
      updateSpeechBubbles(dt);
    } else {
      hideSpeechBubbles();
    }

    // Update HUD & Live Rotating 2D GTA Minimap
    const activeStreetEv = streetEvents.getActive();
    let liveEventLabel: string | null = null;
    if (activeStreetEv && latestState.screen === 'playing') {
      const distM = Math.round(
        dist2D(
          player.position.x,
          player.position.z,
          activeStreetEv.def.pos.x,
          activeStreetEv.def.pos.z,
        ),
      );
      liveEventLabel = `★ LIVE EVENT • ${activeStreetEv.def.districtLabel} (${distM}m)`;
    }

    const latestVeh = vehicles.getActiveVehicle();
    const speedKmh = latestVeh ? Math.abs(latestVeh.speed) * 3.6 : 0;
    hud.update(latestState, activeStep, promptText, speedKmh, liveEventLabel);

    if (activeStep) {
      waypointScratch.x = activeStep.interactPos.x;
      waypointScratch.z = activeStep.interactPos.z;
      waypointScratch.color = activeStep.beaconColor;
      minimapFrameScratch.waypoint = waypointScratch;
    } else if (currentAvailable.length > 0) {
      let nearest = currentAvailable[0];
      let bestDist = dist2D(
        player.position.x,
        player.position.z,
        nearest.startPos.x,
        nearest.startPos.z,
      );
      for (let i = 1; i < currentAvailable.length; i += 1) {
        const candidate = currentAvailable[i];
        const d = dist2D(
          player.position.x,
          player.position.z,
          candidate.startPos.x,
          candidate.startPos.z,
        );
        if (d < bestDist) {
          bestDist = d;
          nearest = candidate;
        }
      }
      waypointScratch.x = nearest.startPos.x;
      waypointScratch.z = nearest.startPos.z;
      waypointScratch.color = resolveMissionBeaconColor(nearest);
      minimapFrameScratch.waypoint = waypointScratch;
    } else {
      minimapFrameScratch.waypoint = null;
    }

    if (mpClient.isConnected() && !mpClient.isHost()) {
      const mpSnap = mpClient.getSnapshot();
      const myId = mpClient.getPlayerId();
      if (mpSnap) {
        const iAmSeeker =
          mpSnap.mode === 'hide_and_seek' &&
          mpSnap.players.some((p) => p.id === myId && p.role === 'bobby');
        minimapFrameScratch.remotePlayers = mpSnap.players
          .filter((p) => p.id !== myId)
          .filter((p) => !(iAmSeeker && p.role === 'campaigner' && !p.found))
          .map((p) => ({
            x: p.x,
            z: p.z,
            name: p.name,
            isBobby: p.role === 'bobby',
          }));

        if (mpSnap.mode === 'grand_march' && mpSnap.grandMarch && !mpSnap.grandMarch.completed) {
          waypointScratch.x = mpSnap.grandMarch.checkpointPos.x;
          waypointScratch.z = mpSnap.grandMarch.checkpointPos.z;
          waypointScratch.color = 'gold';
          minimapFrameScratch.waypoint = waypointScratch;
          minimapFrameScratch.mpObjectives = [
            {
              x: mpSnap.grandMarch.checkpointPos.x,
              z: mpSnap.grandMarch.checkpointPos.z,
              color: 'gold',
            },
          ];
        } else if (mpSnap.mode === 'district_blitz' && mpSnap.blitzNodes.length > 0) {
          let nearestNode = mpSnap.blitzNodes[0];
          let bestD = dist2D(player.position.x, player.position.z, nearestNode.x, nearestNode.z);
          for (let i = 1; i < mpSnap.blitzNodes.length; i += 1) {
            const d = dist2D(
              player.position.x,
              player.position.z,
              mpSnap.blitzNodes[i].x,
              mpSnap.blitzNodes[i].z,
            );
            if (d < bestD) {
              bestD = d;
              nearestNode = mpSnap.blitzNodes[i];
            }
          }
          waypointScratch.x = nearestNode.x;
          waypointScratch.z = nearestNode.z;
          waypointScratch.color = nearestNode.action === 'chant' ? 'purple' : 'green';
          minimapFrameScratch.waypoint = waypointScratch;
          minimapFrameScratch.mpObjectives = mpSnap.blitzNodes.map((n) => ({
            x: n.x,
            z: n.z,
            color: n.action === 'chant' ? 'purple' : 'green',
          }));
        } else if (mpSnap.mode === 'stop_the_press' && mpSnap.stopThePress) {
          const stp = mpSnap.stopThePress;
          waypointScratch.x = stp.x;
          waypointScratch.z = stp.z;
          waypointScratch.color = 'gold';
          minimapFrameScratch.waypoint = stp.carrierId === myId ? null : waypointScratch;
          minimapFrameScratch.mpObjectives = [{ x: stp.x, z: stp.z, color: 'gold' }];
        } else if (mpSnap.mode === 'king_of_soapbox' && mpSnap.soapbox) {
          const sb = mpSnap.soapbox;
          waypointScratch.x = sb.x;
          waypointScratch.z = sb.z;
          waypointScratch.color = sb.policeConverging ? 'purple' : 'gold';
          minimapFrameScratch.waypoint = waypointScratch;
          minimapFrameScratch.mpObjectives = [
            { x: sb.x, z: sb.z, color: sb.policeConverging ? 'purple' : 'gold' },
          ];
        } else {
          minimapFrameScratch.waypoint = null;
          minimapFrameScratch.mpObjectives = undefined;
        }
      }
    } else {
      minimapFrameScratch.remotePlayers = undefined;
      minimapFrameScratch.mpObjectives = undefined;
    }

    minimapFrameScratch.streetEvent = activeStreetEv ? activeStreetEv.def.pos : null;
    minimapFrameScratch.playerX = player.position.x;
    minimapFrameScratch.playerZ = player.position.z;
    minimapFrameScratch.playerHeading = player.heading;
    minimapFrameScratch.vehicles = vehicles.getAllSnapshots();
    minimapFrameScratch.npcs = npcs.getMinimapBlips();
    minimapFrameScratch.uncollectedPostcards = uncollectedPostcards;
    minimap.render(minimapFrameScratch);

    // Render 3D WebGL Frame
    renderFrame();
    if (store.getState().screen === 'playing' && !isSoftwareGl) {
      quality.sample(rawDt * 1000, dt);
    }
  };

  const tick = (now: number): void => {
    try {
      tickBody(now);
    } finally {
      if (isSoftwareGl && renderedThisTick) {
        afterSoftwareDraw(() => requestAnimationFrame(tick));
      } else if (isSoftwareGl) {
        window.setTimeout(() => requestAnimationFrame(tick), 60);
      } else {
        requestAnimationFrame(tick);
      }
    }
  };

  requestAnimationFrame(tick);
}

/** Height the host's 3D camera looks at above a pupil or objective. */
const HOST_CAM_LOOK_HEIGHT = 2.2;

/**
 * How far along the line from a target (at look height) to a camera position the view
 * stays clear of buildings, as a fraction (1 = all clear). Roofs count, so a camera
 * above the rooftops is never pulled in. Never returns less than ~5 m from the target.
 */
const HOST_CAM_WALL_MARGIN = 1.2;
const HOST_CAM_ROOF_MARGIN = 2.5;

/** True when a point is inside a building or monument (including just above its roof). */
function isInsideBuildingVolume(x: number, y: number, z: number): boolean {
  for (const b of CITY_LAYOUT.buildings) {
    if (
      y < b.height + HOST_CAM_ROOF_MARGIN &&
      x > b.minX - HOST_CAM_WALL_MARGIN &&
      x < b.maxX + HOST_CAM_WALL_MARGIN &&
      z > b.minZ - HOST_CAM_WALL_MARGIN &&
      z < b.maxZ + HOST_CAM_WALL_MARGIN
    ) {
      return true;
    }
  }
  return false;
}

function hostCameraClearFraction(tx: number, tz: number, cx: number, cy: number, cz: number): number {
  const SAMPLES = 24;
  const len = Math.hypot(cx - tx, cy - HOST_CAM_LOOK_HEIGHT, cz - tz);
  const minFrac = Math.min(1, 5 / Math.max(0.01, len));
  for (let i = 1; i <= SAMPLES; i += 1) {
    const f = i / SAMPLES;
    const x = tx + (cx - tx) * f;
    const y = HOST_CAM_LOOK_HEIGHT + (cy - HOST_CAM_LOOK_HEIGHT) * f;
    const z = tz + (cz - tz) * f;
    if (isInsideBuildingVolume(x, y, z)) return Math.max(minFrac, (i - 1) / SAMPLES);
  }
  return 1;
}

// v2.2 Offline play: cache the game on the Chromebook after the first visit (production builds only)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener(
    'load',
    () => {
      navigator.serviceWorker.register('./sw.js').catch(() => undefined);
    },
    { once: true },
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
