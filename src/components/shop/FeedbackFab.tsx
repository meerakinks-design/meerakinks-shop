'use client';

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FEEDBACK_TEXT as T } from '@/content/feedback';
import { postJson } from '@/lib/api-client';
import { FEEDBACK_API_PATH, FEEDBACK_LIMITS, FEEDBACK_ORDER_PARAM, FEEDBACK_TOPICS, FEEDBACK_TOPIC_LABELS, type FeedbackTopic } from '@/lib/constants/feedback';
import { ORDER_REFERENCE_PATTERN } from '@/lib/constants/order';
import { createIdempotencyKey } from '@/lib/shop/checkout-form';
import { OPEN_FEEDBACK_EVENT } from '@/lib/shop/feedback-events';
import { DEFAULT_DIAL_CODE } from '@/lib/shop/phone';
import { feedbackInputSchema } from '@/lib/validation/feedback.schema';
import { PhoneInput } from './PhoneInput';
import { StarRating } from './StarRating';

interface Values {
  siteRating: number | null;
  serviceRating: number | null;
  topics: FeedbackTopic[];
  message: string;
  orderReference: string;
  wantsReply: boolean;
  email: string;
  dialCode: string;
  phone: string;
  publishConsent: boolean;
  firstName: string;
  companyFax: string;
}
type FieldName = 'siteRating' | 'serviceRating' | 'message' | 'orderReference' | 'email' | 'phone' | 'firstName';
type Errors = Partial<Record<FieldName, string>>;
type Status = 'idle' | 'sending' | 'done';

const emptyValues = (orderReference = ''): Values => ({
  siteRating: null,
  serviceRating: null,
  topics: [],
  message: '',
  orderReference,
  wantsReply: false,
  email: '',
  dialCode: DEFAULT_DIAL_CODE,
  phone: '',
  publishConsent: false,
  firstName: '',
  companyFax: '',
});

const FIELD_ORDER: FieldName[] = ['siteRating', 'serviceRating', 'message', 'orderReference', 'email', 'phone', 'firstName'];
const SEND_TIMEOUT_MS = 15_000;

/** Bouton flottant « Avis » (au-dessus de WhatsApp) et sa fenêtre. Adresse `?avis=CMD-XXXXXXXX` : la fenêtre s'ouvre avec la référence. */
export function FeedbackFab() {
  const [open, setOpen] = useState(false);
  const [initialOrder, setInitialOrder] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const show = useCallback((orderReference?: string) => {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setInitialOrder(orderReference && ORDER_REFERENCE_PATTERN.test(orderReference.toUpperCase()) ? orderReference.toUpperCase() : '');
    setOpen(true);
  }, []);

  useEffect(() => {
    const onOpen = (event: Event) => show((event as CustomEvent<{ orderReference?: string }>).detail?.orderReference);
    window.addEventListener(OPEN_FEEDBACK_EVENT, onOpen);
    // Lien reçu par e-mail : la fenêtre s'ouvre toute seule, une fois.
    try {
      const reference = new URLSearchParams(window.location.search).get(FEEDBACK_ORDER_PARAM);
      if (reference) {
        show(reference);
        const url = new URL(window.location.href);
        url.searchParams.delete(FEEDBACK_ORDER_PARAM);
        window.history.replaceState(null, '', url.toString());
      }
    } catch {
      /* adresse illisible : on n'ouvre rien */
    }
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, onOpen);
  }, [show]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    openerRef.current?.focus();
  }, []);

  return (
    <>
      <button type="button" className="fb-fab" onClick={() => show()} aria-label={T.fabLabel} aria-haspopup="dialog">
        <span className="fb-fab-mark" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" focusable="false">
            {/* Bulle de message avec une étoile : « donner son avis ». Plus de trois points, qu'on prenait pour Messenger. */}
            <path d="M20.5 11.5a8 8 0 0 1-8 8H6l-3 1.5 1.4-4.1a8 8 0 1 1 16.1-5.4Z" />
            <polygon points="12.00,7.80 12.88,10.19 15.42,10.29 13.43,11.86 14.12,14.31 12.00,12.90 9.88,14.31 10.57,11.86 8.58,10.29 11.12,10.19" fill="currentColor" strokeWidth="1" />
          </svg>
        </span>
        <span className="fb-fab-label" aria-hidden="true">
          {T.fabShort}
        </span>
      </button>
      <dialog
        ref={dialogRef}
        className="fb-modal"
        aria-label={T.title}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) close();
        }}
      >
        {open && <FeedbackForm initialOrder={initialOrder} onClose={close} />}
      </dialog>
    </>
  );
}

function FeedbackForm({ initialOrder, onClose }: { initialOrder: string; onClose: () => void }) {
  const ids = useId();
  const [values, setValues] = useState<Values>(() => emptyValues(initialOrder));
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  // Une clé par ouverture : un double clic ou un renvoi ne crée pas deux avis.
  const keyRef = useRef<string>('');
  if (!keyRef.current) keyRef.current = createIdempotencyKey();
  const set = <K extends keyof Values>(field: K, value: Values[K]) => setValues((current) => ({ ...current, [field]: value }));

  function payload() {
    return {
      siteRating: values.siteRating ?? undefined,
      serviceRating: values.serviceRating ?? undefined,
      topics: values.topics,
      message: values.message,
      orderReference: values.orderReference,
      wantsReply: values.wantsReply,
      email: values.wantsReply ? values.email : '',
      dialCode: values.dialCode,
      phone: values.wantsReply ? values.phone : '',
      publishConsent: values.publishConsent,
      firstName: values.publishConsent ? values.firstName : '',
      idempotencyKey: keyRef.current,
      companyFax: values.companyFax,
    };
  }

  function focusFirst(errorsFound: Errors) {
    const first = FIELD_ORDER.find((field) => errorsFound[field]);
    if (first) document.getElementById(`${ids}-${first}`)?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (status === 'sending') return;
    setProblem(null);
    const parsed = feedbackInputSchema.safeParse(payload());
    if (!parsed.success) {
      const found: Errors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as FieldName | undefined;
        if (field && FIELD_ORDER.includes(field) && !found[field]) found[field] = issue.message;
      }
      setErrors(found);
      focusFirst(found);
      return;
    }
    setErrors({});
    setStatus('sending');
    const result = await postJson<{ saved: true }>(FEEDBACK_API_PATH, payload(), { timeoutMs: SEND_TIMEOUT_MS });
    if (result.ok) {
      setStatus('done');
      return;
    }
    setStatus('idle');
    if (result.error.fields) {
      const found: Errors = {};
      for (const [field, messages] of Object.entries(result.error.fields)) if (FIELD_ORDER.includes(field as FieldName) && messages?.[0]) found[field as FieldName] = messages[0];
      if (Object.keys(found).length > 0) {
        setErrors(found);
        focusFirst(found);
        return;
      }
    }
    setProblem(result.error.message || T.error);
  }

  if (status === 'done') {
    return (
      <div className="fb-panel" role="status">
        <h2 className="fb-title">{T.thanksTitle}</h2>
        <p>{T.thanksBody}</p>
        {values.wantsReply && <p>{T.thanksReply}</p>}
        <button type="button" className="btn" onClick={onClose} autoFocus>
          {T.close}
        </button>
      </div>
    );
  }

  const fieldId = (field: FieldName) => `${ids}-${field}`;
  const err = (field: FieldName) => errors[field];
  const invalid = (field: FieldName) => (errors[field] ? true : undefined);
  const describe = (field: FieldName) => (errors[field] ? `${fieldId(field)}-error` : undefined);
  const Error_ = ({ field }: { field: FieldName }) =>
    errors[field] ? (
      <p id={`${fieldId(field)}-error`} className="field-error" role="alert">
        {errors[field]}
      </p>
    ) : null;

  return (
    <form className="fb-panel" onSubmit={submit} noValidate>
      <div className="fb-head">
        <h2 className="fb-title">{T.title}</h2>
        <button type="button" className="fb-close" onClick={onClose} aria-label={T.close}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <p className="fb-intro">{T.intro}</p>

      <div id={fieldId('siteRating')} tabIndex={-1}>
        <StarRating legend={T.siteRating} value={values.siteRating} onChange={(value) => set('siteRating', value)} error={err('siteRating')} />
      </div>
      <div id={fieldId('serviceRating')} tabIndex={-1}>
        <StarRating legend={T.serviceRating} hint={T.serviceHint} value={values.serviceRating} onChange={(value) => set('serviceRating', value)} clearable error={err('serviceRating')} />
      </div>

      <fieldset className="fb-topics">
        <legend>{T.topicsLegend}</legend>
        <div className="fb-topic-grid">
          {FEEDBACK_TOPICS.map((topic) => (
            <label key={topic} className="fb-check">
              <input
                type="checkbox"
                checked={values.topics.includes(topic)}
                onChange={(event) => set('topics', event.target.checked ? [...values.topics, topic] : values.topics.filter((entry) => entry !== topic))}
              />
              <span>{FEEDBACK_TOPIC_LABELS[topic]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="fb-field">
        <label htmlFor={fieldId('message')}>{T.messageLabel}</label>
        <textarea
          id={fieldId('message')}
          rows={4}
          maxLength={FEEDBACK_LIMITS.message}
          value={values.message}
          placeholder={T.messagePlaceholder}
          aria-invalid={invalid('message')}
          aria-describedby={describe('message')}
          onChange={(event) => set('message', event.target.value)}
        />
        <p className="fb-counter" aria-hidden="true">
          {T.counter(values.message.length, FEEDBACK_LIMITS.message)}
        </p>
        <Error_ field="message" />
      </div>

      <div className="fb-field">
        <label htmlFor={fieldId('orderReference')}>{T.orderLabel}</label>
        <input
          id={fieldId('orderReference')}
          type="text"
          autoCapitalize="characters"
          autoComplete="off"
          value={values.orderReference}
          placeholder={T.orderPlaceholder}
          aria-invalid={invalid('orderReference')}
          aria-describedby={[`${fieldId('orderReference')}-hint`, describe('orderReference')].filter(Boolean).join(' ')}
          onChange={(event) => set('orderReference', event.target.value)}
        />
        <p id={`${fieldId('orderReference')}-hint`} className="fb-hint">
          {T.orderHint}
        </p>
        <Error_ field="orderReference" />
      </div>

      <label className="fb-check">
        <input type="checkbox" checked={values.wantsReply} onChange={(event) => set('wantsReply', event.target.checked)} />
        <span>{T.replyLabel}</span>
      </label>
      {values.wantsReply && (
        <div className="fb-sub">
          <div className="fb-field">
            <label htmlFor={fieldId('email')}>{T.replyEmail}</label>
            <input id={fieldId('email')} type="email" autoComplete="email" inputMode="email" value={values.email} aria-invalid={invalid('email')} aria-describedby={describe('email')} onChange={(event) => set('email', event.target.value)} />
            <Error_ field="email" />
          </div>
          <div className="fb-field">
            <label htmlFor={fieldId('phone')}>{T.replyPhone}</label>
            <PhoneInput id={fieldId('phone')} dialCode={values.dialCode} phone={values.phone} onDialCodeChange={(value) => set('dialCode', value)} onPhoneChange={(value) => set('phone', value)} invalid={Boolean(errors.phone)} describedBy={describe('phone')} />
            <Error_ field="phone" />
          </div>
          <p className="fb-hint">{T.replyNote}</p>
        </div>
      )}

      <label className="fb-check">
        <input type="checkbox" checked={values.publishConsent} onChange={(event) => set('publishConsent', event.target.checked)} />
        <span>
          {T.publishLabel}
          <small className="fb-hint">{T.publishHint}</small>
        </span>
      </label>
      {values.publishConsent && (
        <div className="fb-sub">
          <div className="fb-field">
            <label htmlFor={fieldId('firstName')}>{T.firstNameLabel}</label>
            <input id={fieldId('firstName')} type="text" autoComplete="given-name" maxLength={FEEDBACK_LIMITS.firstName} value={values.firstName} aria-invalid={invalid('firstName')} aria-describedby={describe('firstName')} onChange={(event) => set('firstName', event.target.value)} />
            <Error_ field="firstName" />
          </div>
        </div>
      )}

      {/* Champ piège : invisible, hors tabulation. */}
      <div className="fb-trap" aria-hidden="true">
        <label>
          Fax de l’entreprise
          <input type="text" tabIndex={-1} autoComplete="off" value={values.companyFax} onChange={(event) => set('companyFax', event.target.value)} />
        </label>
      </div>

      {problem && (
        <p className="field-error" role="alert">
          {problem}
        </p>
      )}
      <button type="submit" className="btn fb-submit" disabled={status === 'sending'}>
        {status === 'sending' ? T.sending : T.submit}
      </button>
    </form>
  );
}
