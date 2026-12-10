import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LANDING } from '@/content/landing';
import { SMASH_BOARD, SMASH_PSEUDO, SMASH_RETENTION } from '@/lib/constants/smash-board';
import type { LeaderboardEntry, PlayerSummary } from '@/lib/smash/board-types';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...(rest as object)}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const { SmashLeaderboard } = await import('@/components/shop/SmashLeaderboard');
const { SmashPseudoForm } = await import('@/components/shop/SmashPseudoForm');
const { SmashGame } = await import('@/components/shop/SmashGame');

const text = LANDING.smash.board;
const plain = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const entry = (rank: number, pseudo: string, seconds: number, score: number): LeaderboardEntry => ({ rank, pseudo, seconds, score });
const ENTRIES = [entry(1, 'Awa', 125, 900), entry(2, 'Koffi', 91, 700), entry(3, 'Fatou2024', 47, 400), entry(4, 'Maëlle-Rose', 30, 250), entry(5, 'Yao', 12, 90)];
const ready = (entries: LeaderboardEntry[], total = entries.length) => ({ status: 'ready' as const, entries, total });
const me = (pseudo: string, rank: number | null): PlayerSummary => ({ pseudo, bestSeconds: 30, bestScore: 250, gamesCount: 5, rank });

describe('classement et podium (rendu)', () => {
  it('affiche le podium des trois premiers dans l’ordre 1-2-3 (lecteurs d’écran), avec durée lisible et score', () => {
    const html = renderToString(<SmashLeaderboard ranking={ready(ENTRIES)} me={null} onRetry={() => {}} />);
    const podium = html.slice(html.indexOf('smash-podium'), html.indexOf('</ol>'));
    expect(podium.match(/data-place="(\d)"/g)).toEqual(['data-place="1"', 'data-place="2"', 'data-place="3"']);
    expect(plain(podium)).toContain('Awa 2 min 5 s 900 score');
    expect(plain(podium)).toContain('Koffi 1 min 31 s 700 score');
    expect(plain(podium)).toContain('Fatou2024 47 s 400 score');
    expect(html).toContain(`aria-label="${text.podium}"`);
    expect(html).toContain('aria-label="1er"');
    expect(html).toContain('aria-label="2e"');
  });

  it('remplace les numéros 1-2-3 par 🥇🥈🥉 et couronne le n°1 ; le rang reste annoncé en toutes lettres, les emoji sont décoratifs', () => {
    const html = renderToString(<SmashLeaderboard ranking={ready(ENTRIES)} me={null} onRetry={() => {}} />);
    const podium = html.slice(html.indexOf('smash-podium'), html.indexOf('</ol>'));
    for (const [place, medal] of [['1', '🥇'], ['2', '🥈'], ['3', '🥉']] as const) {
      const item = podium.slice(podium.indexOf(`data-place="${place}"`));
      expect(item.slice(0, item.indexOf('</li>'))).toContain(`<span aria-hidden="true">${medal}</span>`);
    }
    expect(podium.match(/👑/g)).toHaveLength(1);
    expect(podium.indexOf('👑')).toBeGreaterThan(podium.indexOf('data-place="1"'));
    expect(podium.indexOf('👑')).toBeLessThan(podium.indexOf('data-place="2"'));
    expect(podium).not.toMatch(/<span aria-hidden="true">[123]<\/span>/);
    expect(html).toContain('aria-label="3e"');
    expect(plain(podium)).toContain('Awa 2 min 5 s 900 score'); // la couronne et les médailles ne gênent pas la lecture
  });

  it('au-delà du podium, les rangs restent des numéros (pas de médaille dans le tableau)', () => {
    const html = renderToString(<SmashLeaderboard ranking={ready(ENTRIES)} me={null} onRetry={() => {}} />);
    const table = html.slice(html.indexOf('<table'));
    expect(table).toContain('<th scope="row">4</th>');
    expect(table).not.toMatch(/🥇|🥈|🥉|👑/);
  });

  it('range la suite (4e et plus) dans un vrai tableau accessible, avec la règle de classement et le total', () => {
    const html = renderToString(<SmashLeaderboard ranking={ready(ENTRIES, 57)} me={null} onRetry={() => {}} />);
    expect(html).toContain('<table');
    expect(html).toContain('scope="col"');
    expect(html).toContain('scope="row"');
    expect(plain(html)).toContain('Maëlle-Rose 30 s 250');
    expect(plain(html)).toContain('Yao 12 s 90');
    expect(plain(html)).toContain(`57 ${text.playersMany}`);
    expect(plain(html)).toContain(text.rule);
  });

  it('un classement de moins de quatre joueurs n’a pas de tableau ; un seul joueur s’écrit au singulier', () => {
    const html = renderToString(<SmashLeaderboard ranking={ready([entry(1, 'Awa', 10, 100)])} me={null} onRetry={() => {}} />);
    expect(html).not.toContain('<table');
    expect(plain(html)).toContain(`1 ${text.playersOne}`);
  });

  it('met en valeur la ligne du joueur de cet appareil', () => {
    const html = renderToString(<SmashLeaderboard ranking={ready(ENTRIES)} me={me('Koffi', 2)} onRetry={() => {}} />);
    expect(html).toMatch(/data-place="2" data-me="true"/);
    expect(html).toMatch(/data-place="1" data-me="false"/);
  });

  it('rappelle la place d’un joueur classé au-delà de la liste affichée', () => {
    const html = renderToString(<SmashLeaderboard ranking={ready(ENTRIES, 120)} me={me('Moi', 87)} onRetry={() => {}} />);
    expect(html).toContain('data-beyond="true"');
    expect(plain(html)).toContain('87');
    expect(plain(html)).toMatch(new RegExp(`\\(\\s*${text.yourPlace.toLowerCase()}\\s*\\)`));
  });

  it('chargement, erreur (avec « Réessayer ») et classement vide ont chacun un message en français', () => {
    const loading = renderToString(<SmashLeaderboard ranking={{ status: 'loading', entries: [], total: 0 }} me={null} onRetry={() => {}} />);
    expect(loading).toContain('role="status"');
    expect(plain(loading)).toContain(text.loading);
    const error = renderToString(<SmashLeaderboard ranking={{ status: 'error', entries: [], total: 0 }} me={null} onRetry={() => {}} />);
    expect(error).toContain('role="alert"');
    expect(plain(error)).toContain(text.retry);
    const empty = renderToString(<SmashLeaderboard ranking={ready([])} me={null} onRetry={() => {}} />);
    expect(plain(empty)).toContain(text.empty);
  });

  it('échappe un pseudo malicieux (jamais de HTML venu d’un joueur)', () => {
    const html = renderToString(<SmashLeaderboard ranking={ready([entry(1, '<img src=x onerror=alert(1)>', 10, 100)])} me={null} onRetry={() => {}} />);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});

describe('saisie du pseudo (rendu)', () => {
  const form = (props: Partial<React.ComponentProps<typeof SmashPseudoForm>> = {}) =>
    renderToString(<SmashPseudoForm mode="create" playAfter={false} busy={false} serverError={null} onSubmit={() => {}} {...props} />);

  it('a un libellé relié au champ, une aide, une zone d’erreur annoncée et un lien vers la confidentialité', () => {
    const html = form();
    expect(html).toMatch(/<label[^>]*for="([^"]+)"[^>]*>Pseudo<\/label>/);
    const id = /<label[^>]*for="([^"]+)"/.exec(html)![1]!;
    expect(html).toContain(`id="${id}"`);
    expect(html).toMatch(/autoComplete="nickname"|autocomplete="nickname"/);
    expect(html).toContain('role="alert"');
    expect(html).toContain('href="/politique-de-confidentialite"');
    expect(plain(html)).toContain(text.pseudoIntro);
  });

  it('le bouton dit ce qui va se passer : « Valider et jouer » au premier Jouer, « Valider » sinon', () => {
    expect(plain(form({ playAfter: true }))).toContain(text.pseudoSubmitPlay);
    expect(plain(form({ playAfter: false }))).toContain(text.pseudoSubmit);
    expect(plain(form({ busy: true }))).toContain(text.pseudoChecking);
  });

  it('« Jouer sans classement » n’est proposé que quand le jeu l’autorise ; « Annuler » aussi', () => {
    expect(plain(form())).not.toContain(text.pseudoGuest);
    expect(plain(form({ onGuest: () => {} }))).toContain(text.pseudoGuest);
    expect(plain(form())).not.toContain(text.cancel);
    expect(plain(form({ onCancel: () => {} }))).toContain(text.cancel);
  });

  it('affiche l’erreur du serveur (pseudo déjà pris) et la relie au champ', () => {
    const html = form({ serverError: 'Ce pseudo est déjà pris. Essayez-en un autre.' });
    expect(plain(html)).toContain('Ce pseudo est déjà pris.');
    expect(html).toContain('aria-invalid="true"');
  });

  it('le titre change pour un changement de pseudo, et le champ reprend le pseudo actuel', () => {
    const html = form({ mode: 'rename', initial: 'Koffi' });
    expect(plain(html)).toContain(text.renameTitle);
    expect(html).toContain('value="Koffi"');
  });
});

describe('textes du classement', () => {
  const all = Object.values(text);

  it('n’ont aucun marqueur à compléter ni accolade de modèle oubliée', () => {
    for (const value of all) expect(value).not.toMatch(/[{}]|TODO|undefined|lorem/i);
  });

  it('annoncent les VRAIES règles du pseudo et la VRAIE durée de conservation (texte et code ne divergent pas)', () => {
    expect(text.pseudoHelp).toContain(`${SMASH_PSEUDO.minLength} à ${SMASH_PSEUDO.maxLength} caractères`);
    expect(SMASH_RETENTION.playerInactiveMonths % 12).toBe(0);
    expect(text.pseudoNote).toContain(`${SMASH_RETENTION.playerInactiveMonths / 12} ans sans jouer`);
    expect(SMASH_BOARD.podiumSize).toBe(3);
  });

  it('avertissent de ne pas mettre son vrai nom ni son téléphone dans un pseudo', () => {
    expect(text.pseudoIntro).toMatch(/vrai nom/);
    expect(text.pseudoIntro).toMatch(/téléphone/);
  });

  it('expliquent l’ordre du classement tel que demandé : durée, puis score, puis date', () => {
    expect(text.rule).toMatch(/durée tenue, puis par score, puis par date/);
  });
});

describe('bloc du jeu avec classement (rendu serveur)', () => {
  const html = renderToString(<SmashGame accents={['#f4a6c0']} />);

  it('propose « Jouer » et « Classement » dès l’introduction, sans rien charger tant qu’on ne clique pas', () => {
    expect(plain(html)).toContain(LANDING.smash.play);
    expect(plain(html)).toContain(text.open);
    expect(html).not.toContain('smash-podium'); // le classement n'est demandé qu'à l'ouverture
    expect(html).not.toContain('smash-pseudo"'); // ni le formulaire
  });

  it('garde le suivi de mesure fermé : « Jouer » est le seul bouton suivi', () => {
    expect(html).toContain('data-track="game_play"');
    expect(html.match(/data-track="[^"]+"/g)).toEqual(['data-track="game_play"']);
  });
});
