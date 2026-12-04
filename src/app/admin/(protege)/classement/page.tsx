import type { Metadata } from 'next';
import { EmptyState } from '@/components/admin/EmptyState';
import { SmashModeration } from '@/components/admin/SmashModeration';
import { SMASH_RETENTION } from '@/lib/constants/smash-board';
import { requireAdminPage } from '@/server/auth/guards';
import { ADMIN_PLAYERS_LIMIT, listSmashPlayers } from '@/server/services/smash-admin.service';

export const metadata: Metadata = { title: 'Classement du jeu' };
export const dynamic = 'force-dynamic';

const PATH = '/admin/classement';

interface SmashAdminPageProps {
  searchParams: { q?: string | string[] };
}

export default async function SmashAdminPage({ searchParams }: SmashAdminPageProps) {
  await requireAdminPage();
  const q = typeof searchParams.q === 'string' ? searchParams.q.trim().slice(0, 40) : '';
  const view = await listSmashPlayers(q);

  return (
    <main>
      <div className="page-head">
        <h1>Classement du jeu</h1>
        <span className="help-text">
          {view.total} joueur{view.total > 1 ? 's' : ''}
          {view.hiddenCount > 0 ? ` · ${view.hiddenCount} masqué${view.hiddenCount > 1 ? 's' : ''}` : ''}
        </span>
      </div>
      <p className="help-text">
        Le jeu tourne dans le navigateur : un joueur patient peut y envoyer un faux résultat qui paraît possible. <strong>Masquer</strong> retire un joueur du
        classement sans le prévenir (il peut continuer à jouer) ; <strong>Supprimer</strong> efface son pseudo et toutes ses parties, par exemple quand
        quelqu’un le demande et n’a plus accès à son appareil. Un joueur qui ne joue plus depuis {SMASH_RETENTION.playerInactiveMonths} mois est supprimé tout
        seul.
      </p>

      <div className="toolbar">
        <span />
        <form action={PATH} method="get" role="search" className="search-form">
          <label className="visually-hidden" htmlFor="q">
            Rechercher un pseudo
          </label>
          <input id="q" name="q" type="search" defaultValue={q} placeholder="Pseudo" maxLength={40} />
          <button className="btn btn-quiet" type="submit">
            Chercher
          </button>
        </form>
      </div>

      {view.rows.length === 0 ? (
        q ? (
          <EmptyState title="Aucun pseudo ne correspond" description="Essaie un autre début de pseudo." action={{ href: PATH, label: 'Voir tous les joueurs' }} />
        ) : (
          <EmptyState title="Aucun joueur pour le moment" description="Un joueur apparaît ici dès qu’il choisit un pseudo dans le jeu, au bas des pages." />
        )
      ) : (
        <>
          <SmashModeration
            items={view.rows.map((row) => ({
              id: row.id,
              pseudo: row.pseudo,
              hidden: row.hidden,
              gamesCount: row.gamesCount,
              bestSeconds: row.bestSeconds,
              bestScore: row.bestScore,
              bestAt: row.bestAt ? row.bestAt.toISOString() : null,
              lastSeenAt: row.lastSeenAt.toISOString(),
              rejectedCount: row.rejectedCount,
            }))}
          />
          {view.total > view.rows.length && (
            <p className="help-text">
              Les {ADMIN_PLAYERS_LIMIT} premiers sur {view.total} sont affichés, dans l’ordre du classement. Cherche un pseudo pour retrouver les autres.
            </p>
          )}
        </>
      )}
    </main>
  );
}
