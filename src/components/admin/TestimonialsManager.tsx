'use client';

import { useEffect, useId, useState, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { adminApi } from '@/lib/admin-api';
import { uploadMediaToCloudinary } from '@/lib/cloudinary-client';
import { cloudinaryTransform } from '@/lib/cloudinary-url';
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_TESTIMONIALS } from '@/lib/constants/images';
import { DEFAULT_TESTIMONIAL_ALT } from '@/lib/validation/testimonial.schema';

export interface TestimonialItem {
  id: string;
  url: string;
  alt: string;
  isPublished: boolean;
}

const isAllowedType = (type: string) => (ALLOWED_IMAGE_TYPES as readonly string[]).includes(type);

/** Aperçu entier de la capture (jamais rognée) : les captures d'écran sont en hauteur. */
const preview = (url: string) => cloudinaryTransform(url, 'c_limit,w_480,f_auto,q_auto');

/**
 * Onglet « Témoignages » : la vendeuse dépose des captures d'écran de retours clients (envoyées directement chez Cloudinary),
 * choisit celles qui s'affichent sur la landing (slide automatique avant la FAQ) et leur ordre.
 */
export function TestimonialsManager({ items }: { items: TestimonialItem[] }) {
  const router = useRouter();
  const [list, setList] = useState(items);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => setList(items), [items]);

  async function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    setList(next);
    setBusy(true);
    setProblem(null);
    const result = await adminApi.testimonials.reorder(next.map((item) => item.id));
    setBusy(false);
    if (!result.ok) {
      setProblem(result.error.message);
      setList(items);
    }
    router.refresh();
  }

  return (
    <div className="stack">
      <p className="help-text">
        Dépose ici les captures d’écran de retours clients. Elles défilent toutes seules sur la page d’accueil, juste avant les questions fréquentes ; les clientes
        peuvent aussi les faire glisser avec les flèches. Seules les captures « affichées » apparaissent sur le site.
      </p>
      <Uploader count={list.length} onDone={() => router.refresh()} />
      <div aria-live="polite">
        {problem && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
      </div>

      {list.length === 0 ? (
        <div className="empty-state">
          <h2>Aucun témoignage</h2>
          <p>Ajoute une première capture : elle s’affichera sur la page d’accueil.</p>
        </div>
      ) : (
        <ul className="plain-list testimonial-list">
          {list.map((item, index) => (
            <li key={item.id} className="card">
              <TestimonialRow item={item} index={index} total={list.length} disabled={busy} onMove={move} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Uploader({ count, onDone }: { count: number; onDone: () => void }) {
  const inputId = useId();
  const [isUploading, setIsUploading] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const slotsLeft = MAX_TESTIMONIALS - count;

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = ''; // permet de re-choisir le même fichier
    if (files.length === 0) return;

    const issues: string[] = [];
    const accepted = files.slice(0, Math.max(slotsLeft, 0)).filter((file) => {
      if (!isAllowedType(file.type)) {
        issues.push(`« ${file.name} » : format refusé (JPG, PNG, WebP, GIF ou AVIF uniquement).`);
        return false;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        issues.push(`« ${file.name} » : fichier trop lourd (8 Mo maximum).`);
        return false;
      }
      return true;
    });
    if (files.length > slotsLeft) issues.push(`${MAX_TESTIMONIALS} témoignages au maximum.`);

    if (accepted.length > 0) {
      setIsUploading(true);
      const signature = await adminApi.uploads.sign('testimonial');
      if (!signature.ok) {
        issues.push(signature.error.message);
      } else {
        // Une par une : l'ordre d'ajout est l'ordre d'affichage.
        for (const file of accepted) {
          const uploaded = await uploadMediaToCloudinary(file, signature.data);
          if (!uploaded.ok) {
            issues.push(uploaded.error.message);
            continue;
          }
          const saved = await adminApi.testimonials.create({ ...uploaded.data, alt: DEFAULT_TESTIMONIAL_ALT });
          if (!saved.ok) issues.push(saved.error.message);
        }
      }
      setIsUploading(false);
      onDone();
    }
    setProblems(issues);
  }

  return (
    <div className="card">
      {slotsLeft > 0 ? (
        <div>
          <label className="btn file-button" htmlFor={inputId}>
            {isUploading ? 'Envoi en cours…' : 'Ajouter des captures d’écran'}
          </label>
          <input id={inputId} className="visually-hidden" type="file" accept={ALLOWED_IMAGE_TYPES.join(',')} multiple disabled={isUploading} onChange={handleFiles} />
          <p className="help-text">JPG, PNG, WebP, GIF ou AVIF, 8 Mo maximum chacune. Elles sont envoyées directement chez Cloudinary.</p>
        </div>
      ) : (
        <p className="help-text">{MAX_TESTIMONIALS} témoignages au maximum : supprime-en un pour en ajouter.</p>
      )}
      <div aria-live="polite">
        {isUploading && <p className="help-text">Envoi des captures, ne ferme pas la page…</p>}
        {problems.map((message) => (
          <p key={message} className="field-error" role="alert">
            {message}
          </p>
        ))}
      </div>
    </div>
  );
}

function TestimonialRow({ item, index, total, disabled, onMove }: { item: TestimonialItem; index: number; total: number; disabled: boolean; onMove: (index: number, direction: -1 | 1) => void }) {
  const router = useRouter();
  const id = useId();
  const [alt, setAlt] = useState(item.alt);
  const [isPublished, setIsPublished] = useState(item.isPublished);
  const [isPending, setIsPending] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const isDirty = alt.trim() !== item.alt || isPublished !== item.isPublished;

  async function handleSave() {
    setIsPending(true);
    setMessage(null);
    const result = await adminApi.testimonials.update(item.id, { alt, isPublished });
    setIsPending(false);
    if (!result.ok) {
      setMessage({ kind: 'error', text: result.error.fields?.alt?.[0] ?? result.error.message });
      return;
    }
    setMessage({ kind: 'ok', text: 'Enregistré.' });
    router.refresh();
  }

  async function handleDelete() {
    setIsPending(true);
    const result = await adminApi.testimonials.remove(item.id);
    setIsPending(false);
    setConfirmingDelete(false);
    if (!result.ok) {
      setMessage({ kind: 'error', text: result.error.message });
      return;
    }
    router.refresh();
  }

  return (
    <div className="testimonial-row">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="testimonial-thumb" src={preview(item.url)} alt={item.alt} width={160} height={280} loading="lazy" />
      <div className="testimonial-fields">
        <p className="help-text">
          N° {index + 1} sur {total} · {isPublished ? 'affichée sur le site' : 'masquée'}
        </p>
        <div className="field">
          <label htmlFor={`${id}-alt`}>Description de la capture (lue par les lecteurs d’écran)</label>
          <input id={`${id}-alt`} value={alt} onChange={(event) => setAlt(event.target.value)} maxLength={125} />
        </div>
        <label className="check-row">
          <input type="checkbox" checked={isPublished} onChange={(event) => setIsPublished(event.target.checked)} />
          <span>Affichée sur le site</span>
        </label>
        <div className="form-actions">
          <button type="button" className="btn" onClick={handleSave} disabled={isPending || disabled || !isDirty}>
            Enregistrer
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => onMove(index, -1)} disabled={disabled || isPending || index === 0} aria-label={`Monter le témoignage n°${index + 1}`}>
            ↑ Monter
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => onMove(index, 1)} disabled={disabled || isPending || index === total - 1} aria-label={`Descendre le témoignage n°${index + 1}`}>
            ↓ Descendre
          </button>
          {!confirmingDelete ? (
            <button type="button" className="btn btn-quiet" onClick={() => setConfirmingDelete(true)} disabled={isPending}>
              Supprimer
            </button>
          ) : (
            <span className="confirm-delete" role="group" aria-label="Confirmer la suppression">
              <span>Supprimer cette capture ?</span>
              <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={isPending}>
                Oui, supprimer
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setConfirmingDelete(false)}>
                Annuler
              </button>
            </span>
          )}
        </div>
        {message && (
          <p className={message.kind === 'error' ? 'field-error' : 'help-text'} role={message.kind === 'error' ? 'alert' : 'status'}>
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}
