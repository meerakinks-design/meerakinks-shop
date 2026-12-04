import { SmashAudio } from './audio';
import { Effects, QUALITY } from './effects';
import { ALL_KINDS, SMASH, SmashEngine, secondsLeft, type EngineStatus, type EnvironmentId, type SmashEvent, type StreakMilestone } from './engine';
import { Pots3D } from './gl3d';
import { buildPalettes } from './palette';
import { POT_MATERIAL } from './pots';
import { SmashRenderer } from './render';
import { SlashTrail } from './trail';

// Chef d'orchestre du mini-jeu : relie le moteur (logique), le rendu (dessin) et les gestes du visiteur.
// C'est CE fichier que la page importe à la demande, quand le footer approche (aucun poids avant).
// Il ne bloque le défilement que sous le doigt, sur le plateau, pendant la partie (`touch-action: none` côté CSS, voir smash.css) : aucun
// `preventDefault` sur les gestes, aucun verrou sur la page ; hors du plateau, ou à l'arrêt, la page défile comme partout ailleurs.

export interface SmashHud {
  status: EngineStatus;
  score: number;
  /** Secondes restantes au chronomètre (arrondies au-dessus). */
  seconds: number;
  /** Niveau de vitesse (1, 2, 3…). */
  level: number;
  /** Durée de la partie, en secondes entières : le résultat du mode « durer ». */
  elapsed: number;
  /** Pots (hors piège) cassés. */
  smashed: number;
  /** Dernière variation du chronomètre (+2 s, −4 s) : `id` change à chaque variation, pour relancer l'animation de l'affichage. */
  delta: { id: number; ms: number } | null;
  /** Pots d'affilée sans piège ni pot raté. */
  streak: number;
  /** Plus longue série de la partie. */
  bestStreak: number;
  /** Décor en cours (selon le niveau). */
  env: EnvironmentId;
  /** Dernier palier de série franchi (5 pots, COMBO) : `id` change à chaque palier, pour l'annonce aux lecteurs d'écran. */
  milestone: { id: number; kind: StreakMilestone; streak: number } | null;
}

/** Ce que le jeu sait de la partie qui vient de finir : ce que le classement envoie au serveur (qui le contrôle avant de l'enregistrer). */
export interface SmashResult {
  /** Durée de la partie, en millisecondes de jeu (hors pauses), arrondie. */
  durationMs: number;
  score: number;
  /** Pots (hors piège) tranchés. */
  smashed: number;
  /** Fois où le bocal piège a été tranché. */
  trapsHit: number;
  /** Plus longue série de la partie. */
  bestStreak: number;
}

/** Textes dessinés DANS le plateau. */
export interface SmashLabels {
  level: string;
  /** Annonce du palier de 5 pots : « SÉRIE ×5 ». */
  streak: string;
  /** Annonce du palier de 8 pots. */
  combo: string;
  /** Nom de chaque décor, annoncé à l'entrée dans le niveau. */
  modes: Record<Exclude<EnvironmentId, 'classic'>, string>;
}

const DEFAULT_LABELS: SmashLabels = {
  level: 'Niveau',
  streak: 'SÉRIE',
  combo: 'COMBO !',
  modes: { crystal: 'Crystal Mode', galaxy: 'Galaxy Mode', legendary: 'Legendary Smash' },
};

export interface SmashOptions {
  canvas: HTMLCanvasElement;
  /** Couleurs des catégories de la boutique (les pots les reprennent). */
  accents: readonly (string | null | undefined)[];
  /** Appelé quand le score, la seconde affichée ou l'état changent (pas à chaque image). */
  onChange: (hud: SmashHud) => void;
  /** Appelé au départ de CHAQUE partie (« Jouer », « Recommencer », « Rejouer ») : le classement y annonce la partie au serveur. */
  onStart?: () => void;
  /** Appelé UNE fois à la fin de chaque partie, que la fin vienne du chronomètre ou du bocal piège (jamais pour une partie recommencée en cours de route). */
  onGameOver?: (result: SmashResult) => void;
  random?: () => number;
  /** Textes affichés DANS le plateau (annonce de niveau : « Niveau 3 », paliers de série, noms des décors). */
  labels?: Partial<SmashLabels>;
  /** Dossier des pots 3D (.glb). Défaut : `/assets/smash`. `null` : pas de 3D, uniquement les pots dessinés. */
  modelsUrl?: string | null;
}

export interface SmashController {
  /** Nouvelle partie : « Jouer », « Recommencer » et « Rejouer » appellent la même chose. */
  start(): void;
  pause(): void;
  resume(): void;
  focus(): void;
  /** Coupe ou rétablit le son (aucune préférence n'est mémorisée). */
  setMuted(muted: boolean): void;
  destroy(): void;
}

const MAX_DPR = 2;
/** Deux coupes séparées de moins que cela comptent dans le même enchaînement (la hauteur du son monte). */
const COMBO_WINDOW_MS = 450;
const MODELS_URL = '/assets/smash';
/** Qualité des effets : on mesure le temps moyen d'une image ; au-delà de SLOW_FRAME_MS les particules diminuent, en deçà de FAST_FRAME_MS elles reviennent. */
const SLOW_FRAME_MS = 26;
const FAST_FRAME_MS = 19;
const QUALITY_CHECK_FRAMES = 40;
const QUALITY_DOWN = 0.15;
const QUALITY_UP = 0.05;

export function createSmash({ canvas, accents, onChange, onStart, onGameOver, random = Math.random, modelsUrl = MODELS_URL, labels: customLabels }: SmashOptions): SmashController {
  const labels: SmashLabels = { ...DEFAULT_LABELS, ...customLabels, modes: { ...DEFAULT_LABELS.modes, ...customLabels?.modes } };
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    // Navigateur sans canvas 2D : le jeu ne peut pas démarrer, la page reste intacte.
    return { start() {}, pause() {}, resume() {}, focus() {}, setMuted() {}, destroy() {} };
  }
  const palettes = buildPalettes(accents);
  const makeCanvas = (width: number, height: number) => {
    const sprite = document.createElement('canvas');
    sprite.width = width;
    sprite.height = height;
    return sprite;
  };
  const font = getComputedStyle(canvas).fontFamily || 'system-ui, sans-serif';
  const rect = canvas.getBoundingClientRect();
  const engine = new SmashEngine({ width: rect.width || 640, height: rect.height || 400, paletteCount: palettes.length, random });
  const effects = new Effects(random);
  const renderer = new SmashRenderer(ctx, palettes, makeCanvas, font);
  const audio = new SmashAudio();
  const trail = new SlashTrail();
  let pots3d: Pots3D | null = null;
  let combo = 0;
  let lastCutAt = -Infinity;
  let lastPointerAt = 0;

  let frame = 0;
  let lastTime = 0;
  let lastHud: SmashHud | null = null;
  let lastLevel = 1;
  let lastEnv: EnvironmentId = 'classic';
  let endPlayed = false;
  let deltaId = 0;
  let delta: SmashHud['delta'] = null;
  let milestoneId = 0;
  let milestone: SmashHud['milestone'] = null;
  let frameMs = 0;
  let framesSinceCheck = 0;
  let destroyed = false;
  let pointer: { id: number; x: number; y: number } | null = null;

  const emit = () => {
    const hud: SmashHud = {
      status: engine.status,
      score: engine.score,
      seconds: secondsLeft(engine.timeLeftMs),
      level: engine.level,
      elapsed: Math.floor(engine.elapsedMs / 1000),
      smashed: engine.smashed,
      delta,
      streak: engine.streak,
      bestStreak: engine.bestStreak,
      env: engine.environment,
      milestone,
    };
    if (
      lastHud &&
      lastHud.status === hud.status &&
      lastHud.score === hud.score &&
      lastHud.seconds === hud.seconds &&
      lastHud.level === hud.level &&
      lastHud.elapsed === hud.elapsed &&
      lastHud.delta?.id === hud.delta?.id &&
      lastHud.streak === hud.streak &&
      lastHud.bestStreak === hud.bestStreak &&
      lastHud.env === hud.env &&
      lastHud.milestone?.id === hud.milestone?.id
    )
      return;
    lastHud = hud;
    onChange(hud);
  };

  /** Le jingle de fin ne joue qu'une fois par partie, que la fin vienne du chronomètre ou d'un pot piège ; le résultat est annoncé en même temps. */
  const checkEnd = () => {
    if (engine.status === 'over' && !endPlayed) {
      endPlayed = true;
      audio.end();
      onGameOver?.({ durationMs: Math.round(engine.elapsedMs), score: engine.score, smashed: engine.smashed, trapsHit: engine.trapsHit, bestStreak: engine.bestStreak });
    }
  };

  const burst = (events: readonly SmashEvent[]) => {
    const now = performance.now();
    if (events.length > 0 && now - lastCutAt > COMBO_WINDOW_MS) combo = 0;
    let timeChange = 0;
    for (const event of events) {
      effects.burst(event, POT_MATERIAL[event.kind]);
      timeChange += event.timeDeltaMs;
      if (event.trap) {
        audio.trap(event.radius);
        combo = 0; // le piège casse l'enchaînement
      } else {
        audio.cut({ material: POT_MATERIAL[event.kind], combo, radius: event.radius });
        combo += 1;
        if (event.milestone) {
          // 5 pots : explosion de particules ; 8 pots (puis tous les 4) : « COMBO ! ». Décor et son seulement : le score ne bouge pas.
          const text = event.milestone === 'combo' ? labels.combo : `${labels.streak} ×${event.streak}`;
          effects.celebrate(event.milestone, event.x, event.y, event.paletteIndex, text, event.milestone === 'combo' ? `×${event.streak}` : undefined);
          audio.milestone(event.milestone);
          milestoneId += 1;
          milestone = { id: milestoneId, kind: event.milestone, streak: event.streak };
        }
      }
    }
    if (events.length > 0) {
      lastCutAt = now;
      deltaId += 1;
      delta = { id: deltaId, ms: timeChange };
      checkEnd();
      emit();
      ensureLoop();
    }
  };

  // Pots 3D (GLB) : chargés en tâche de fond. Tant qu'ils ne sont pas prêts, ou si WebGL est indisponible, les pots
  // dessinés en 2D font le jeu ; le jeu ne dépend jamais de ce chargement.
  if (modelsUrl) {
    void Pots3D.create({ baseUrl: modelsUrl, kinds: ALL_KINDS }).then((loaded) => {
      if (!loaded) return;
      if (destroyed) {
        loaded.dispose();
        return;
      }
      pots3d = loaded;
      renderer.setThree(loaded);
      renderer.draw(engine, effects, trail, performance.now());
    });
  }

  const resizeCanvas = () => {
    const box = canvas.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.round(box.width * dpr);
    canvas.height = Math.round(box.height * dpr);
    engine.resize(box.width, box.height);
    effects.setField(box.width, box.height);
    renderer.resize(box.width, box.height, dpr);
    renderer.draw(engine, effects, trail, performance.now());
  };

  /** Si l'écran rame (téléphone d'entrée de gamme), les particules diminuent ; elles reviennent doucement quand tout est fluide. */
  const adaptQuality = (dt: number) => {
    if (engine.status !== 'running') return;
    frameMs = frameMs === 0 ? dt : frameMs * 0.9 + Math.min(dt, 100) * 0.1;
    framesSinceCheck += 1;
    if (framesSinceCheck < QUALITY_CHECK_FRAMES) return;
    framesSinceCheck = 0;
    if (frameMs > SLOW_FRAME_MS) effects.setQuality(effects.quality - QUALITY_DOWN);
    else if (frameMs < FAST_FRAME_MS && effects.quality < QUALITY.max) effects.setQuality(effects.quality + QUALITY_UP);
  };

  const tick = (time: number) => {
    frame = 0;
    if (destroyed) return;
    const dt = lastTime === 0 ? 16 : time - lastTime;
    lastTime = time;
    engine.step(dt);
    checkEnd();
    if (engine.status === 'running' && engine.level > lastLevel) {
      lastLevel = engine.level;
      const env = engine.environment;
      if (env !== lastEnv) {
        // Nouveau décor : le nom du mode remplace l'annonce du niveau (le niveau reste en petit dessous).
        lastEnv = env;
        if (env !== 'classic') effects.announce(labels.modes[env], engine.width / 2, engine.height * 0.3, 'mode', `${labels.level} ${engine.level}`);
        audio.mode();
      } else {
        effects.announce(`${labels.level} ${engine.level}`, engine.width / 2, engine.height * 0.3);
        audio.levelUp();
      }
    }
    adaptQuality(dt);
    effects.update(dt, engine.height, engine.width);
    trail.prune(time);
    renderer.draw(engine, effects, trail, time);
    emit();
    const animating = engine.status === 'running' || engine.pots.length > 0 || effects.active || trail.isActive(time);
    if (animating && engine.status !== 'paused') frame = requestAnimationFrame(tick);
    else lastTime = 0;
  };

  const ensureLoop = () => {
    if (!frame && !destroyed) {
      lastTime = 0;
      frame = requestAnimationFrame(tick);
    }
  };

  const pause = () => {
    if (engine.status !== 'running') return;
    engine.pause();
    emit();
  };

  // Gestes : un toucher casse un pot, un balayage en casse plusieurs. Le doigt a une marge plus généreuse que la souris.
  const position = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const padFor = (event: PointerEvent) => (event.pointerType === 'mouse' ? 0 : SMASH.touchPad);
  const onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const { x, y } = position(event);
    pointer = { id: event.pointerId, x, y };
    audio.unlock();
    lastPointerAt = performance.now();
    if (engine.status === 'running') {
      trail.begin(x, y, lastPointerAt);
      ensureLoop();
    }
    burst(engine.slash(x, y, x, y, padFor(event)));
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* pas bloquant */
    }
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const { x, y } = position(event);
    const now = performance.now();
    if (engine.status === 'running') {
      trail.add(x, y, now);
      audio.swish(Math.hypot(x - pointer.x, y - pointer.y) / Math.max(1, now - lastPointerAt), now);
      ensureLoop();
    }
    lastPointerAt = now;
    burst(engine.slash(pointer.x, pointer.y, x, y, padFor(event)));
    pointer = { id: event.pointerId, x, y };
  };
  const onPointerEnd = (event: PointerEvent) => {
    if (pointer?.id === event.pointerId) pointer = null;
  };
  // Clavier : Espace ou Entrée casse le pot le plus bas. On ne retient la touche que pendant la partie : le reste du temps, Espace défile la page.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (engine.status !== 'running') return;
    event.preventDefault();
    if (!event.repeat) {
      audio.unlock();
      burst(engine.smashLowest());
    }
  };

  const onVisibility = () => {
    if (document.hidden) pause();
  };
  // Hors de l'écran (le visiteur a fait défiler la page) : pause automatique, sans reprise surprise.
  const watcher =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver(
          (entries) => {
            for (const entry of entries) if (!entry.isIntersecting) pause();
          },
          { threshold: 0.25 },
        );
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const onMotion = () => {
    if (motion.matches) pause();
  };
  const resizer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resizeCanvas);

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', onVisibility);
  motion.addEventListener('change', onMotion);
  watcher?.observe(canvas);
  resizer?.observe(canvas);
  resizeCanvas();

  return {
    start() {
      if (motion.matches) return; // moins d'animations demandé : le jeu ne se lance pas
      audio.unlock(); // le clic sur « Jouer » est le geste qui autorise le son
      audio.start();
      renderer.warmUp();
      effects.clear();
      trail.clear();
      combo = 0;
      lastLevel = 1;
      lastEnv = 'classic';
      endPlayed = false;
      delta = null;
      milestone = null;
      frameMs = 0;
      framesSinceCheck = 0;
      engine.start();
      onStart?.();
      emit();
      ensureLoop();
    },
    pause,
    resume() {
      if (engine.status !== 'paused' || motion.matches) return;
      engine.resume();
      emit();
      ensureLoop();
    },
    focus() {
      canvas.focus({ preventScroll: true });
    },
    setMuted(muted: boolean) {
      audio.setMuted(muted);
    },
    destroy() {
      destroyed = true;
      if (frame) cancelAnimationFrame(frame);
      audio.destroy();
      renderer.setThree(null);
      pots3d?.dispose();
      pots3d = null;
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibility);
      motion.removeEventListener('change', onMotion);
      watcher?.disconnect();
      resizer?.disconnect();
    },
  };
}
