'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { LANDING } from '@/content/landing';
import { ordinal, spoken } from '@/lib/smash/format';
import { Crown } from './RankBadge';
import type { SmashController, SmashHud } from '@/lib/smash/game';
import { InfoIcon, PauseIcon, PlayIcon, RestartIcon, SoundOffIcon, SoundOnIcon } from './SmashIcons';
import { SmashLeaderboard } from './SmashLeaderboard';
import { SmashModal } from './SmashModal';
import { SmashPseudoForm } from './SmashPseudoForm';
import Spaghetti from './Spaghetti';
import { useSmashBoard } from './useSmashBoard';

type GameModule = typeof import('@/lib/smash/game');
type CodeState = 'waiting' | 'loading' | 'ready' | 'failed';

const text = LANDING.smash;
const board_ = LANDING.smash.board;
// 4 s au départ : même valeur que SMASH.startTimeMs (un test le vérifie ; on n'importe pas le moteur ici pour garder le jeu chargé à la demande).
const START_HUD: SmashHud = { status: 'ready', score: 0, seconds: 4, level: 1, elapsed: 0, smashed: 0, delta: null, streak: 0, bestStreak: 0, env: 'classic', milestone: null };
/** Décors du plateau, dans l'ordre d'apparition (le décor en cours est celui du `data-env` de la scène ; les autres restent éteints). */
const ENV_LAYERS = ['crystal', 'galaxy', 'legendary'] as const;
/** La pastille de série n'apparaît qu'à partir de là (avant, elle clignoterait à chaque pot). */
const STREAK_PILL_FROM = 3;

/** « m:ss » : la durée de la partie dans la barre de jeu. */
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Mini-jeu « Cosmetic Smash » du footer (cahier §4.6, D-19). Rien à voir avec le parcours d'achat : il ne bloque
 * ni les liens du footer, ni le défilement.
 *  - Mode « durer » : 4 s au départ, +2 s par pot tranché, −4 s pour le bocal piège ; le jeu accélère avec la durée. Le résultat
 *    est le temps tenu.
 *  - Classement (déc. 2026) : avec un pseudo, chaque partie est annoncée puis envoyée au serveur (qui la contrôle) ; sans pseudo (« Jouer sans
 *    classement »), rien n'est envoyé. Le jeu ne dépend JAMAIS du réseau : voir `useSmashBoard`. Le podium s'ouvre sous le jeu.
 *  - Le code du jeu (`@/lib/smash/game`) est importé À LA DEMANDE quand le footer approche (700 px avant), jamais avant.
 *  - Le jeu ne démarre qu'au clic sur « Jouer » : tant qu'on n'a pas cliqué, aucun canvas, aucune boucle d'animation.
 *  - Moins d'animations demandé (`prefers-reduced-motion`) : le bouton est remplacé par le message validé, et le code n'est pas chargé.
 *  - Commandes (pause / reprise, recommencer, son) : trois boutons ronds à icône de 44 px, nommés par `aria-label` (infobulle au survol).
 *    Une fois le plateau ouvert, le texte d'introduction disparaît pour laisser la place au jeu.
 *  - Plateau ouvert : le jeu occupe TOUT le bloc. Le titre, le temps, la durée, le score et les commandes sont posés DANS le jeu (en marron,
 *    en beige sur les décors sombres) ; les règles sont derrière un bouton « i » (elles mettent la partie en pause le temps de les lire).
 */
export function SmashGame({ accents }: { accents: readonly string[] }) {
  const titleId = useId();
  const hintId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const replayRef = useRef<HTMLButtonElement>(null);
  const moduleRef = useRef<GameModule | null>(null);
  const loadingRef = useRef<Promise<GameModule | null> | null>(null);
  const controllerRef = useRef<SmashController | null>(null);
  const accentsRef = useRef(accents);
  accentsRef.current = accents;

  const [hydrated, setHydrated] = useState(false);
  const [code, setCode] = useState<CodeState>('waiting');
  const [open, setOpen] = useState(false);
  // Règles (bouton « i ») : ouvertes, elles mettent en pause une partie en cours ; `infoPausedRef` retient que c'est elles qui l'ont fait (pour ne reprendre que dans ce cas).
  const [infoOpen, setInfoOpen] = useState(false);
  const infoPausedRef = useRef(false);
  const infoButtonRef = useRef<HTMLButtonElement>(null);
  const [hud, setHud] = useState<SmashHud>(START_HUD);
  const [announcement, setAnnouncement] = useState('');
  // Le son se coupe à tout moment ; le choix n'est mémorisé nulle part (aucun cookie ni stockage de plus).
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  const previousStatus = useRef(hud.status);
  // Meilleure durée de la visite, en mémoire de la page : elle sert aux joueurs sans pseudo (avec un pseudo, le record vient du serveur).
  const [best, setBest] = useState(0);
  // Classement : joueur, partie annoncée au serveur, résultat envoyé, podium. Les gestionnaires passent par une référence : le jeu est créé une seule fois.
  const board = useSmashBoard();
  const boardRef = useRef(board);
  boardRef.current = board;
  // Le pseudo est demandé au premier « Jouer » : la partie démarre dès qu'il est validé. Demandé depuis l'écran de fin, il ne lance rien.
  const [playAfterPseudo, setPlayAfterPseudo] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => setHydrated(true), []);

  const loadCode = useCallback((): Promise<GameModule | null> => {
    if (moduleRef.current) return Promise.resolve(moduleRef.current);
    if (!loadingRef.current) {
      setCode('loading');
      loadingRef.current = import(/* webpackChunkName: "smash" */ '@/lib/smash/game')
        .then((module_) => {
          moduleRef.current = module_;
          setCode('ready');
          return module_;
        })
        .catch(() => {
          loadingRef.current = null;
          setCode('failed');
          return null;
        });
    }
    return loadingRef.current;
  }, []);

  // Chargement différé : quand le footer approche. Pas de préchargement en mode « économie de données » ni si moins d'animations est demandé.
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          void loadCode();
        }
      },
      { rootMargin: '700px 0px 700px 0px' },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, [loadCode]);

  // Le contrôleur est créé à l'ouverture du plateau (premier « Jouer ») et détruit au démontage.
  const accentsKey = accents.join(',');
  useEffect(() => {
    if (!open) return;
    const module_ = moduleRef.current;
    const canvas = canvasRef.current;
    if (!module_ || !canvas) return;
    const controller = module_.createSmash({ canvas, accents: accentsRef.current, onChange: setHud, onStart: () => boardRef.current.beginGame(), onGameOver: (result) => boardRef.current.finishGame(result), labels: { level: text.level, streak: text.streakLabel, combo: text.combo, modes: text.modes } });
    controllerRef.current = controller;
    controller.setMuted(mutedRef.current);
    controller.start();
    controller.focus();
    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, [open, accentsKey]);

  // Annonces pour les lecteurs d'écran : pause, reprise et fin de partie (jamais à chaque point marqué).
  useEffect(() => {
    const before = previousStatus.current;
    previousStatus.current = hud.status;
    if (hud.status === before) return;
    if (hud.status === 'paused') setAnnouncement(text.livePaused);
    else if (hud.status === 'running' && before === 'paused') setAnnouncement(text.liveResumed);
    else if (hud.status === 'over') setAnnouncement(`${text.over} ${text.held} ${spoken(hud.elapsed)}. ${text.score} : ${hud.score}.${hud.bestStreak >= 2 ? ` ${text.streakMax} : ${hud.bestStreak}.` : ''}`);
    else setAnnouncement('');
  }, [hud.status, hud.score, hud.elapsed, hud.bestStreak]);

  // Les événements qui comptent pour une personne qui ne voit pas le plateau : le bocal piège (−4 s) et chaque nouveau niveau.
  const trapId = hud.delta && hud.delta.ms < 0 ? hud.delta.id : 0;
  useEffect(() => {
    if (trapId > 0) setAnnouncement(text.liveTrap);
  }, [trapId]);
  useEffect(() => {
    if (hud.status === 'running' && hud.level > 1) setAnnouncement(hud.env === 'classic' ? `${text.liveLevel} ${hud.level}.` : `${text.liveMode} ${text.modes[hud.env]}. ${text.liveLevel} ${hud.level}.`);
  }, [hud.level, hud.status, hud.env]);
  // Paliers de série (5 pots, COMBO) : rares, donc annoncés ; jamais à chaque pot. Un palier n'est annoncé qu'une fois (pas de rappel à la reprise).
  const announcedMilestone = useRef(0);
  useEffect(() => {
    const { milestone } = hud;
    if (!milestone) {
      announcedMilestone.current = 0;
      return;
    }
    if (milestone.id === announcedMilestone.current) return;
    announcedMilestone.current = milestone.id;
    setAnnouncement(`${milestone.kind === 'combo' ? text.liveCombo : text.liveStreak} ${milestone.streak}.`);
  }, [hud]);

  useEffect(() => {
    if (hud.status === 'over') setBest((current) => Math.max(current, hud.elapsed));
  }, [hud.status, hud.elapsed]);

  // Fin de partie : le focus va sur « Rejouer » pour les utilisateurs du clavier.
  useEffect(() => {
    if (hud.status === 'over') replayRef.current?.focus({ preventScroll: true });
  }, [hud.status]);

  const closeInfo = useCallback(() => {
    infoPausedRef.current = false;
    setInfoOpen(false);
  }, []);

  const startGame = () => {
    closeInfo();
    board.closePanel();
    setConfirmDelete(false);
    if (open) controllerRef.current?.start();
    else setOpen(true);
    controllerRef.current?.focus();
  };

  const play = async () => {
    const [module_, identity] = await Promise.all([loadCode(), board.ensureIdentity()]);
    if (!module_) return;
    // Ni pseudo ni choix de jouer sans classement : on le demande d'abord (le jeu démarre dès qu'il est validé).
    if (!identity && !board.guest) {
      setPlayAfterPseudo(true);
      board.askPseudo('create');
      return;
    }
    startGame();
  };

  const submitPseudo = async (pseudo: string) => {
    const ok = await board.submitPseudo(pseudo);
    if (ok && playAfterPseudo) startGame();
    if (ok) setPlayAfterPseudo(false);
  };

  const playAsGuest = () => {
    board.playAsGuest();
    setPlayAfterPseudo(false);
    if (playAfterPseudo) startGame();
  };

  const askPseudoFromEnd = (mode: 'create' | 'rename') => {
    setPlayAfterPseudo(false);
    board.askPseudo(mode);
  };

  const removePlayer = async () => {
    setConfirmDelete(false);
    await board.removePlayer();
  };

  // Classement et pseudo s'ouvrent dans une fenêtre posée sur le jeu ; Échap, le fond et l'icône ✕ la ferment (et annulent « jouer après le pseudo »).
  const dismissPanel = useCallback(() => {
    setPlayAfterPseudo(false);
    board.closePanel();
  }, [board.closePanel]);

  const toggleSound = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    controllerRef.current?.setMuted(next);
    setAnnouncement(next ? text.soundOff : text.soundOn);
  }, []);

  const togglePause = () => {
    if (hud.status === 'paused') {
      closeInfo();
      controllerRef.current?.resume();
    } else controllerRef.current?.pause();
  };

  const toggleInfo = () => {
    if (!infoOpen) {
      setInfoOpen(true);
      if (hud.status === 'running') {
        infoPausedRef.current = true;
        controllerRef.current?.pause();
      }
      return;
    }
    const resume = infoPausedRef.current && hud.status === 'paused';
    closeInfo();
    if (resume) controllerRef.current?.resume();
  };

  const paused = hud.status === 'paused';
  const over = hud.status === 'over';
  // Les 2 dernières secondes : le chronomètre devient orange et pulse (4 s au départ : 5 s serait « alerte » dès le premier instant).
  const lowTime = hud.status === 'running' && hud.seconds <= 2;
  const delta = hud.status === 'running' ? hud.delta : null;

  return (
    <section ref={sectionRef} className="smash" aria-labelledby={titleId} data-smash={open ? hud.status : 'idle'} data-code={code}>
      {!open && (
        <>
          <Spaghetti as="h2" id={titleId} className="smash-title">
            {text.title}
          </Spaghetti>
          <Spaghetti as="p" className="smash-text">
            {text.text}
          </Spaghetti>
          <p className="smash-rules">{text.rules}</p>
          <p className="smash-rules">{text.streakRules}</p>
          <div className="smash-cta">
            <button type="button" className="btn smash-play" data-track="game_play" onClick={play} disabled={!hydrated}>
              {text.play}
            </button>
            <button type="button" className="btn smash-btn-ghost" onClick={board.openRanking} disabled={!hydrated} aria-haspopup="dialog" aria-expanded={board.panel === 'ranking'}>
              {board_.open}
            </button>
          </div>
          {board.player && (
            <p className="smash-player">
              {board_.playingAs} <strong>{board.player.rank === 1 && <Crown />}{board.player.pseudo}</strong>
            </p>
          )}
          <p className="smash-reduced">{text.reducedMotion}</p>
        </>
      )}

      {open && (
        <div className="smash-board">
          <div className="smash-stage" data-env={hud.env}>
            {/* Décors (CSS seul, derrière le canvas) : les trois restent montés pour se fondre l'un dans l'autre ; seul celui du niveau est allumé. */}
            {ENV_LAYERS.map((id) => (
              <div key={id} className="smash-env" data-layer={id} data-on={hud.env === id} aria-hidden="true" />
            ))}
            <canvas ref={canvasRef} tabIndex={0} role="group" aria-label={text.boardLabel} aria-describedby={hintId} />
            {/* Titre, temps, durée, score et commandes : DANS le jeu, par-dessus le plateau. Le bloc laisse passer les doigts (le plateau reste tranchable dessous) ; seuls les boutons les captent. */}
            <div className="smash-top">
              <Spaghetti as="h2" id={titleId} className="smash-title">
                {text.title}
              </Spaghetti>
              <div className="smash-hud">
                <div className="smash-stats">
                  <p className="smash-stat" data-low={lowTime}>
                    <span className="smash-stat-label">{text.time}</span>
                    <strong>{hud.seconds} s</strong>
                    {/* +2 s / −4 s : s'envole du chronomètre à chaque variation (la clé relance l'animation). */}
                    {delta && (
                      <span key={delta.id} className="smash-delta" data-sign={delta.ms < 0 ? 'minus' : 'plus'} aria-hidden="true">
                        {delta.ms < 0 ? '−' : '+'}
                        {Math.abs(delta.ms) / 1000} s
                      </span>
                    )}
                  </p>
                  <p className="smash-stat">
                    <span className="smash-stat-label">{text.duration}</span>
                    <strong>{clock(hud.elapsed)}</strong>
                  </p>
                  <p className="smash-stat">
                    <span className="smash-stat-label">{text.score}</span>
                    <strong>{hud.score}</strong>
                  </p>
                </div>
                <div className="smash-actions" role="group" aria-label={text.controls}>
                  <button
                    type="button"
                    className="smash-icon-btn"
                    data-primary="true"
                    onClick={togglePause}
                    disabled={over}
                    aria-label={paused ? text.resume : text.pause}
                    title={paused ? text.resume : text.pause}
                  >
                    {paused ? <PlayIcon /> : <PauseIcon />}
                  </button>
                  <button type="button" className="smash-icon-btn" onClick={() => void play()} aria-label={text.restart} title={text.restart}>
                    <RestartIcon />
                  </button>
                  <button
                    type="button"
                    className="smash-icon-btn"
                    onClick={toggleSound}
                    aria-label={muted ? text.unmuteAction : text.muteAction}
                    title={muted ? text.unmuteAction : text.muteAction}
                  >
                    {muted ? <SoundOffIcon /> : <SoundOnIcon />}
                  </button>
                </div>
              </div>
            </div>
            {hud.status !== 'over' && (
              <p className="smash-level" aria-hidden="true">
                {text.level} {hud.level}
                {hud.env !== 'classic' && <span className="smash-level-mode"> · {text.modes[hud.env]}</span>}
              </p>
            )}
            {hud.status === 'running' && hud.streak >= STREAK_PILL_FROM && (
              <p key={hud.streak} className="smash-streak" data-tier={hud.streak >= 8 ? 'combo' : hud.streak >= 5 ? 'hot' : 'warm'} aria-hidden="true">
                {text.streak} ×{hud.streak}
              </p>
            )}
            {/* Règles : le texte d'aide du jeu, derrière un bouton « i ». Il reste dans le HTML (masqué) : le plateau le déclare comme description. */}
            <div
              className="smash-info"
              data-open={infoOpen}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || !infoOpen) return;
                event.stopPropagation();
                toggleInfo();
                infoButtonRef.current?.focus();
              }}
            >
              <button
                ref={infoButtonRef}
                type="button"
                className="smash-info-btn"
                aria-expanded={infoOpen}
                aria-controls={hintId}
                aria-label={infoOpen ? text.infoClose : text.infoLabel}
                title={infoOpen ? text.infoClose : text.infoLabel}
                onClick={toggleInfo}
              >
                <InfoIcon />
              </button>
              <p id={hintId} className="smash-info-panel" hidden={!infoOpen}>
                {text.hint}
              </p>
            </div>
            {/* Pause : toucher le plateau reprend la partie (confort tactile). Pour le clavier et les lecteurs d'écran, le bouton de la barre reste LA commande. */}
            {paused && (
              <div className="smash-overlay smash-paused" aria-hidden="true" onClick={togglePause}>
                <span className="smash-paused-icon">
                  <PlayIcon size={34} />
                </span>
                <span className="smash-paused-label">{text.livePaused}</span>
              </div>
            )}
            {over && (
              <div className="smash-overlay smash-over">
                <div className="smash-final">
                  <span>{text.held}</span>
                  <strong>{spoken(hud.elapsed)}</strong>
                </div>
                <p className="smash-recap">
                  <span>
                    {text.score} : <b>{hud.score}</b>
                  </span>
                  <span>
                    {text.best} : <b>{spoken(board.save.status === 'saved' ? board.save.player.bestSeconds : Math.max(best, hud.elapsed))}</b>
                  </span>
                  {hud.bestStreak >= 2 && (
                    <span>
                      {text.streakMax} : <b>{hud.bestStreak}</b>
                    </span>
                  )}
                </p>
                <div className="smash-save" role="status">
                  {board.save.status === 'saving' && <p>{board_.saving}</p>}
                  {board.save.status === 'saved' && (
                    <p>
                      {board.save.player.rank ? `${board_.youAre} ${ordinal(board.save.player.rank)} ${board_.ofBoard}.` : `${board_.savedUnranked}`}
                      {board.save.isRecord && <strong className="smash-record"> {board_.newRecord}</strong>} {board_.again}
                    </p>
                  )}
                  {board.save.status === 'failed' && <p>{board.save.message}</p>}
                  {board.save.status === 'guest' && <p>{board_.guestInvite}</p>}
                  {board.save.status === 'none' && <p>{text.over}</p>}
                </div>
                <div className="smash-over-actions">
                  <button ref={replayRef} type="button" className="btn" onClick={() => void play()}>
                    <RestartIcon size={20} />
                    {text.replay}
                  </button>
                  {board.save.status === 'failed' && board.save.canRetry && (
                    <button type="button" className="btn smash-btn-ghost" onClick={() => void board.retry()}>
                      {board_.retry}
                    </button>
                  )}
                  {(board.save.status === 'guest' || (board.save.status === 'failed' && !board.player)) && (
                    <button type="button" className="btn smash-btn-ghost" onClick={() => askPseudoFromEnd('create')}>
                      {board_.choose}
                    </button>
                  )}
                  <button type="button" className="btn smash-btn-ghost" onClick={board.openRanking} aria-haspopup="dialog" aria-expanded={board.panel === 'ranking'}>
                    {board_.open}
                  </button>
                </div>
              </div>
            )}
          </div>
          <p className="visually-hidden" aria-live="polite">
            {announcement}
          </p>
        </div>
      )}

      {board.notice && board.panel === 'none' && (
        <p className="smash-notice" role="status">
          {board.notice}
        </p>
      )}

      <SmashModal open={board.panel !== 'none'} label={board.panel === 'ranking' ? board_.title : board_.pseudoTitle} onClose={dismissPanel}>
        <div className="smash-panel">
          {board.panel === 'pseudo' ? (
            <SmashPseudoForm
              mode={board.pseudoMode}
              initial={board.pseudoMode === 'rename' ? board.player?.pseudo : ''}
              playAfter={playAfterPseudo}
              busy={board.pseudoBusy}
              serverError={board.pseudoError}
              onSubmit={(pseudo) => void submitPseudo(pseudo)}
              onGuest={playAfterPseudo ? playAsGuest : undefined}
              onCancel={playAfterPseudo ? undefined : board.cancelPseudo}
            />
          ) : (
            <>
              <div className="smash-panel-head">
                <h3 className="smash-panel-title">{board_.title}</h3>
                <button type="button" className="smash-close" onClick={dismissPanel} aria-label={board_.close} title={board_.close}>
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" focusable="false">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
              <SmashLeaderboard ranking={board.ranking} me={board.player} onRetry={() => void board.loadRanking()} />
              <div className="smash-profile">
                {board.player ? (
                  <>
                    <p className="smash-profile-line">
                      {board_.playingAs} <strong>{board.player.rank === 1 && <Crown />}{board.player.pseudo}</strong> ·{' '}
                      {board.player.gamesCount > 0 ? `${board_.record} : ${spoken(board.player.bestSeconds)}` : board_.noRecord}
                    </p>
                    {confirmDelete ? (
                      <div className="smash-profile-confirm" role="alert">
                        <p>{board_.deleteAsk}</p>
                        <div className="smash-panel-actions">
                          <button type="button" className="btn" onClick={() => void removePlayer()}>
                            {board_.deleteConfirm}
                          </button>
                          <button type="button" className="btn smash-btn-ghost" onClick={() => setConfirmDelete(false)}>
                            {board_.cancel}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="smash-panel-actions">
                        <button type="button" className="btn smash-btn-ghost" onClick={() => askPseudoFromEnd('rename')}>
                          {board_.change}
                        </button>
                        <button type="button" className="btn smash-btn-ghost" onClick={() => setConfirmDelete(true)}>
                          {board_.deleteAction}
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="smash-panel-actions">
                    <button type="button" className="btn" onClick={() => askPseudoFromEnd('create')}>
                      {board_.choose}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </SmashModal>
    </section>
  );
}
