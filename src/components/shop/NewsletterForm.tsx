'use client';

import { useId, useState, type FormEvent } from 'react';
import { NEWSLETTER_TEXT } from '@/content/newsletter';
import { postJson } from '@/lib/api-client';
import { NEWSLETTER_API_PATH } from '@/lib/constants/newsletter';
import { newsletterEmailSchema } from '@/lib/validation/newsletter.schema';

type State = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'error'; message: string };

/**
 * Inscription aux offres (pied de page). Double opt-in : la personne reçoit un e-mail et doit CONFIRMER ; rien n'est actif avant.
 * La réponse est la même que l'adresse soit déjà connue ou non. Un champ piège invisible attrape les robots.
 */
export function NewsletterForm({ hideHeading = false }: { hideHeading?: boolean } = {}) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [trap, setTrap] = useState('');
  const [state, setState] = useState<State>({ kind: 'idle' });
  const t = NEWSLETTER_TEXT.footer;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = newsletterEmailSchema.safeParse(email);
    if (!parsed.success) {
      setState({ kind: 'error', message: parsed.error.issues[0]?.message ?? t.generic });
      return;
    }
    setState({ kind: 'sending' });
    const result = await postJson<{ sent: boolean }>(NEWSLETTER_API_PATH, { email: parsed.data, companyFax: trap });
    if (!result.ok) {
      const message = result.error.code === 'RATE_LIMITED' ? t.rateLimited : result.error.code === 'SERVICE_UNAVAILABLE' ? t.unavailable : result.error.fields?.email?.[0] ?? t.generic;
      setState({ kind: 'error', message });
      return;
    }
    setEmail('');
    setState({ kind: 'sent' });
  }

  return (
    <section className="footer-newsletter" aria-labelledby={`${id}-title`}>
      {hideHeading ? (
        <span id={`${id}-title`} className="visually-hidden">
          {t.title}
        </span>
      ) : (
        <h2 id={`${id}-title`} className="footer-heading">
          {t.title}
        </h2>
      )}
      <p className="footer-newsletter-intro">{t.intro}</p>
      <form onSubmit={handleSubmit} noValidate className="newsletter-form">
        <label htmlFor={`${id}-email`} className="visually-hidden">
          {t.emailLabel}
        </label>
        <input
          id={`${id}-email`}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          placeholder={t.emailLabel}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={state.kind === 'error'}
          aria-describedby={`${id}-status`}
          disabled={state.kind === 'sending'}
        />
        {/* Champ piège : un humain ne le voit ni ne l'atteint au clavier. */}
        <input type="text" name="companyFax" tabIndex={-1} autoComplete="off" aria-hidden="true" className="newsletter-trap" value={trap} onChange={(event) => setTrap(event.target.value)} />
        <button type="submit" className="btn newsletter-button" disabled={state.kind === 'sending'}>
          {state.kind === 'sending' ? t.sending : t.button}
        </button>
      </form>
      <p id={`${id}-status`} className={state.kind === 'error' ? 'newsletter-status newsletter-status-error' : 'newsletter-status'} role="status" aria-live="polite">
        {state.kind === 'sent' ? t.sent : state.kind === 'error' ? state.message : ''}
      </p>
    </section>
  );
}
