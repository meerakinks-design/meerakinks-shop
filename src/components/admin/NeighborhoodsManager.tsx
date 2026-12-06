'use client';

import { useId, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { adminApi } from '@/lib/admin-api';
import type { AdminCommune, AdminNeighborhood } from '@/server/services/neighborhoods.service';

// Quartiers des communes d'Abidjan (page Livraison). Deux choses à faire ici :
//  1. valider ou écarter ce que les clients ont saisi avec « Autre » (rien n'est public tant que ce n'est pas validé : une saisie peut contenir
//     un nom ou un numéro de maison, on peut donc corriger le texte avant de l'ajouter à la liste) ;
//  2. ajouter un quartier à une commune, ou en retirer un de la liste.

interface PendingItem extends AdminNeighborhood {
  commune: string;
}

function usePendingAction() {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(id: string, action: () => Promise<{ ok: true } | { ok: false; error: { message: string; fields?: Record<string, string[] | undefined> } }>) {
    setBusyId(id);
    setError(null);
    const result = await action();
    setBusyId(null);
    if (!result.ok) {
      setError(result.error.fields?.name?.[0] ?? result.error.message);
      return false;
    }
    router.refresh();
    return true;
  }
  return { busyId, error, run };
}

export function NeighborhoodsManager({ communes }: { communes: AdminCommune[] }) {
  const pending: PendingItem[] = communes.flatMap((commune) =>
    commune.neighborhoods.filter((item) => item.source === 'CUSTOMER' && !item.isActive).map((item) => ({ ...item, commune: commune.name })),
  );
  pending.sort((a, b) => b.timesTyped - a.timesTyped || a.name.localeCompare(b.name, 'fr'));

  return (
    <section className="card zone-section" aria-labelledby="neighborhoods-title">
      <h2 id="neighborhoods-title">Quartiers des communes</h2>
      <p className="help-text">
        Le client choisit sa commune, puis son quartier dans la liste ci-dessous. S’il choisit « Autre », ce qu’il saisit est gardé ici pour être réutilisé : rien
        n’apparaît chez les autres clients tant que vous ne l’avez pas ajouté à la liste.
      </p>
      <PendingList items={pending} />
      <NewNeighborhoodForm communes={communes} />
      <ul className="plain-list">
        {communes.map((commune) => (
          <li key={commune.id} className="zone-item">
            <CommuneList commune={commune} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function PendingList({ items }: { items: PendingItem[] }) {
  const { busyId, error, run } = usePendingAction();
  const [names, setNames] = useState<Record<string, string>>({});
  if (items.length === 0) return <p className="help-text">Aucune saisie de cliente à valider.</p>;
  return (
    <div className="stack">
      <h3>Saisies des clients à valider ({items.length})</h3>
      <ul className="plain-list">
        {items.map((item) => {
          const name = names[item.id] ?? item.name;
          return (
            <li key={item.id} className="category-row">
              <div className="field">
                <label htmlFor={`pending-${item.id}`}>
                  {item.commune} — saisi {item.timesTyped} fois, {item.orderCount} commande{item.orderCount > 1 ? 's' : ''}
                </label>
                <input id={`pending-${item.id}`} value={name} maxLength={60} onChange={(event) => setNames((current) => ({ ...current, [item.id]: event.target.value }))} />
              </div>
              <div className="form-actions">
                <button
                  className="btn"
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => run(item.id, () => adminApi.neighborhoods.update(item.id, { isActive: true, name }))}
                >
                  Ajouter à la liste
                </button>
                <button className="btn btn-secondary" type="button" disabled={busyId === item.id} onClick={() => run(item.id, () => adminApi.neighborhoods.remove(item.id))}>
                  Écarter
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function NewNeighborhoodForm({ communes }: { communes: AdminCommune[] }) {
  const router = useRouter();
  const id = useId();
  const [zoneId, setZoneId] = useState(communes[0]?.id ?? '');
  const [name, setName] = useState('');
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsPending(true);
    setError(null);
    const result = await adminApi.neighborhoods.create({ zoneId, name });
    setIsPending(false);
    if (!result.ok) {
      setError(result.error.fields?.name?.[0] ?? result.error.fields?.zoneId?.[0] ?? result.error.message);
      return;
    }
    setName('');
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="category-row" noValidate>
      <h3>Ajouter un quartier</h3>
      <div className="field">
        <label htmlFor={`${id}-zone`}>Commune</label>
        <select id={`${id}-zone`} value={zoneId} onChange={(event) => setZoneId(event.target.value)}>
          {communes.map((commune) => (
            <option key={commune.id} value={commune.id}>
              {commune.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-name`}>Nom du quartier</label>
        <input id={`${id}-name`} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="form-actions">
        <button className="btn" type="submit" disabled={isPending || name.trim().length < 2}>
          {isPending ? 'Ajout…' : 'Ajouter'}
        </button>
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function CommuneList({ commune }: { commune: AdminCommune }) {
  const { busyId, error, run } = usePendingAction();
  const proposed = commune.neighborhoods.filter((item) => item.isActive);
  const retired = commune.neighborhoods.filter((item) => !item.isActive && item.source === 'CATALOGUE');
  return (
    <details>
      <summary>
        {commune.name} — {proposed.length} quartier{proposed.length > 1 ? 's' : ''} proposé{proposed.length > 1 ? 's' : ''}
        {retired.length > 0 ? `, ${retired.length} retiré${retired.length > 1 ? 's' : ''}` : ''}
      </summary>
      {proposed.length === 0 && retired.length === 0 ? (
        <p className="help-text">Aucun quartier : le client saisit son adresse à la main.</p>
      ) : (
        <ul className="plain-list">
          {[...proposed, ...retired].map((item) => (
            <li key={item.id} className="zone-item">
              <span>
                {item.name}
                {!item.isActive ? ' (retiré de la liste)' : ''}
              </span>{' '}
              <button
                className="btn btn-secondary"
                type="button"
                disabled={busyId === item.id}
                onClick={() => run(item.id, () => adminApi.neighborhoods.update(item.id, { isActive: !item.isActive }))}
              >
                {item.isActive ? 'Retirer' : 'Remettre'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </details>
  );
}
