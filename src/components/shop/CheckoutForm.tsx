'use client';

import Link from 'next/link';
import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { ORDER_LIMITS, PLACE_LABELS, ZONE_TYPES, ZONE_TYPE_LABELS, type ZoneTypeValue } from '@/lib/constants/order';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { deliveryFeeTag } from '@/content/livraison';
import { formatFcfa } from '@/lib/money';
import { controlIdFor, type CheckoutAmounts, type CheckoutErrors, type CheckoutValues } from '@/lib/shop/checkout-form';
import { deliveryNoticeLines, type DeliveryNotes } from '@/lib/shop/delivery-delay';
import { delayForDestination, type PublicZones } from '@/lib/shop/zones';
import { DeliveryInfo } from './DeliveryInfo';
import { OrderTotals } from './OrderSummary';
import { PhoneInput } from './PhoneInput';
import { NEWSLETTER_TEXT } from '@/content/newsletter';
import { WHATSAPP_HANDOFF_ENABLED } from '@/lib/shop/whatsapp';

export type CheckoutStatus = 'idle' | 'sending' | 'done';

export interface CheckoutAlert {
  tone: 'error' | 'conflict';
  message: string;
  details?: string[];
}

interface CheckoutFormProps {
  idPrefix: string;
  values: CheckoutValues;
  errors: CheckoutErrors;
  zones: PublicZones;
  /** Précisions de la vendeuse sur les délais (réglages de livraison) ; absent = délai indicatif seul. */
  deliveryNotes?: DeliveryNotes;
  depositAmount: number;
  recap: { lines: { productId: string; name: string; quantity: number; lineTotal: number }[]; subtotal: number };
  amounts: CheckoutAmounts;
  alert: CheckoutAlert | null;
  status: CheckoutStatus;
  canSubmit: boolean;
  onChange: (field: keyof CheckoutValues, value: string | boolean) => void;
  onZoneTypeChange: (zoneType: ZoneTypeValue) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onEditCart: () => void;
}

interface FieldProps {
  id: string;
  label: string;
  error?: string | undefined;
  help?: string;
  optional?: boolean;
  children: ReactNode;
}

function Field({ id, label, error, help, optional = false, children }: FieldProps) {
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {optional && <span className="field-optional"> (facultatif)</span>}
      </label>
      {children}
      {help && !error && (
        <p id={`${id}-help`} className="help-text">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

/** Attributs d'accessibilité d'un champ : invalide, et description = message d'erreur sinon aide. */
function a11y(id: string, error: string | undefined, hasHelp = false) {
  return {
    id,
    'aria-invalid': error ? (true as const) : undefined,
    'aria-describedby': error ? `${id}-error` : hasHelp ? `${id}-help` : undefined,
  };
}

const SENDING_LABELS: Record<CheckoutStatus, string> = {
  idle: 'Confirmer ma commande',
  sending: 'Enregistrement de votre commande…',
  done: 'Commande enregistrée',
};

/** Formulaire de commande (§6.2). Présentationnel : l'état et l'envoi vivent dans CheckoutModal. */
export function CheckoutForm(props: CheckoutFormProps) {
  const { idPrefix, values, errors, zones, deliveryNotes, depositAmount, recap, amounts, alert, status, canSubmit, onChange, onZoneTypeChange, onSubmit, onEditCart } = props;
  const id = (name: string) => `${idPrefix}-${name}`;
  const text = (field: Exclude<keyof CheckoutValues, 'infoConfirmed' | 'newsletterOptIn'>) => ({
    name: field,
    value: values[field],
    onChange: (event: { target: { value: string } }) => onChange(field, event.target.value),
  });

  const zoneOptions = zones[values.zoneType];
  // Délai de la zone choisie, sinon celui de son type : indicatif, toujours à confirmer sur WhatsApp (RM-47).
  const chosenZone = zoneOptions.find((zone) => zone.id === values.deliveryZoneId) ?? null;
  // Les frais (« à partir de » à Abidjan) s'affichent à côté de chaque zone ; ici, seulement le délai indicatif de la destination choisie.
  const delayLines = [...deliveryNoticeLines(delayForDestination(values.zoneType, chosenZone), deliveryNotes)];
  const destinationError = errors.deliveryZoneId ?? errors.placeName;
  const destinationId = controlIdFor(idPrefix, 'placeName');
  const placeLabel = PLACE_LABELS[values.zoneType];
  const international = values.zoneType === 'INTERNATIONAL';
  const phoneError = errors.phone;
  // Le client CHOISIT un seul moyen (aucun n'est présélectionné) : WhatsApp → numéro, puis redirection automatique vers la vendeuse après
  // la commande ; e-mail → adresse, aucune redirection, la vendeuse est alertée par e-mail. Le moyen non choisi n'est jamais envoyé.
  const channel = values.contactChannel;
  const channelError = errors.contactChannel;
  const emailError = errors.email;
  // Une erreur donne le focus au champ concerné (le choix d'abord, puis le numéro ou l'e-mail) ; seul un NOUVEAU message déclenche le focus.
  const previousErrors = useRef<Record<'contactChannel' | 'phone' | 'email', string | undefined>>({ contactChannel: undefined, phone: undefined, email: undefined });
  useEffect(() => {
    const was = previousErrors.current;
    previousErrors.current = { contactChannel: channelError, phone: phoneError, email: emailError };
    const focus = (field: 'contactChannel' | 'phone' | 'email') => window.requestAnimationFrame(() => document.getElementById(`${idPrefix}-${field}`)?.focus());
    if (channelError && channelError !== was.contactChannel) focus('contactChannel');
    else if (phoneError && phoneError !== was.phone) focus('phone');
    else if (emailError && emailError !== was.email) focus('email');
  }, [channelError, phoneError, emailError, idPrefix]);

  return (
    <form className="checkout-form" noValidate onSubmit={onSubmit} aria-busy={status === 'sending'}>
      <section className="checkout-recap" aria-label="Votre commande">
        <h3>Votre commande</h3>
        <ul>
          {recap.lines.map((line) => (
            <li key={line.productId}>
              <span>
                {line.quantity} × {line.name}
              </span>
              <span>{formatFcfa(line.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <button type="button" className="link-button" onClick={onEditCart}>
          Modifier mon panier
        </button>
      </section>

      <fieldset className="field checkout-group">
        <legend>Vos coordonnées</legend>
        <Field id={id('fullName')} label="Nom complet" error={errors.fullName}>
          <input type="text" autoComplete="name" placeholder="Votre nom et prénom" maxLength={ORDER_LIMITS.fullName} {...text('fullName')} {...a11y(id('fullName'), errors.fullName)} />
        </Field>

        <div className="field">
          <label htmlFor={id('contactChannel')}>Comment vous contacter ?</label>
          <div className="contact-input">
            <select
              name="contactChannel"
              value={channel}
              onChange={(event) => onChange('contactChannel', event.target.value)}
              required
              {...a11y(id('contactChannel'), channelError, true)}
              aria-describedby={channelError ? `${id('contactChannel')}-error` : `${id('contact')}-help`}
            >
              <option value="">Choisir : WhatsApp ou e-mail</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="EMAIL">E-mail</option>
            </select>
            {channel !== '' && (
              <div className="contact-value">
                {channel === 'WHATSAPP' ? (
                  <PhoneInput
                    id={id('phone')}
                    dialCode={values.dialCode}
                    phone={values.phone}
                    onDialCodeChange={(dialCode) => onChange('dialCode', dialCode)}
                    onPhoneChange={(phone) => onChange('phone', phone)}
                    invalid={Boolean(phoneError)}
                    describedBy={phoneError ? `${id('phone')}-error` : `${id('contact')}-help`}
                    maxLength={ORDER_LIMITS.phone}
                  />
                ) : (
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="Votre adresse e-mail"
                    maxLength={ORDER_LIMITS.email}
                    {...text('email')}
                    {...a11y(id('email'), errors.email, true)}
                    aria-describedby={errors.email ? `${id('email')}-error` : `${id('contact')}-help`}
                  />
                )}
              </div>
            )}
          </div>
          {channelError && (
            <p id={`${id('contactChannel')}-error`} className="field-error">
              {channelError}
            </p>
          )}
          {channel === 'WHATSAPP' && phoneError && (
            <p id={`${id('phone')}-error`} className="field-error">
              {phoneError}
            </p>
          )}
          {channel === 'EMAIL' && errors.email && (
            <p id={`${id('email')}-error`} className="field-error">
              {errors.email}
            </p>
          )}
          {channel === 'EMAIL' && (
            <label className="check-row checkout-newsletter" htmlFor={id('newsletterOptIn')}>
              <input id={id('newsletterOptIn')} type="checkbox" name="newsletterOptIn" checked={values.newsletterOptIn} onChange={(event) => onChange('newsletterOptIn', event.target.checked)} aria-describedby={`${id('newsletterOptIn')}-hint`} />
              <span>
                {NEWSLETTER_TEXT.consentLabel}
                <span id={`${id('newsletterOptIn')}-hint`} className="help-text">
                  {' '}
                  {NEWSLETTER_TEXT.consentHint}
                </span>
              </span>
            </label>
          )}
          {!channelError && !(channel === 'WHATSAPP' && phoneError) && !(channel === 'EMAIL' && errors.email) && (
            <p id={`${id('contact')}-help`} className="help-text">
              {channel === 'WHATSAPP'
                ? WHATSAPP_HANDOFF_ENABLED
                  ? 'Après votre commande, WhatsApp s’ouvre automatiquement vers notre équipe avec votre message déjà rédigé.'
                  : 'Après votre commande, notre équipe vous contactera sur WhatsApp, au numéro indiqué.'
                : channel === 'EMAIL'
                  ? 'Pas de WhatsApp : vous recevez votre confirmation par e-mail et notre équipe est prévenue, elle vous écrira à cette adresse.'
                  : WHATSAPP_HANDOFF_ENABLED
                    ? 'Un seul choix suffit : WhatsApp (ouverture automatique de la conversation) ou e-mail (aucune redirection).'
                    : 'Un seul choix suffit : WhatsApp ou e-mail. Notre équipe vous contactera par le moyen choisi.'}
            </p>
          )}
        </div>
      </fieldset>

      <fieldset className="field checkout-group">
        <legend>Livraison</legend>
        <div role="radiogroup" aria-label="Où livrer ?" className="checkout-zones">
          {ZONE_TYPES.map((type) => (
            <label key={type} className="radio-row zone-choice">
              <input type="radio" name="zoneType" value={type} checked={values.zoneType === type} onChange={() => onZoneTypeChange(type)} />
              <span className="zone-choice-name">{ZONE_TYPE_LABELS[type]}</span>
              <span className="zone-choice-fee">{deliveryFeeTag(type)}</span>
            </label>
          ))}
        </div>

        {zoneOptions.length > 0 ? (
          <Field id={destinationId} label={placeLabel} error={destinationError}>
            <select name="deliveryZoneId" value={values.deliveryZoneId} onChange={(event) => onChange('deliveryZoneId', event.target.value)} {...a11y(destinationId, destinationError)}>
              <option value="">Choisir…</option>
              {zoneOptions.map((zone) => (
                <option key={zone.id} value={zone.id}>
                  {zone.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field id={destinationId} label={placeLabel} error={destinationError}>
            <input type="text" autoComplete={international ? 'country-name' : 'address-level2'} maxLength={ORDER_LIMITS.place} {...text('placeName')} {...a11y(destinationId, destinationError)} />
          </Field>
        )}

        <div className="checkout-delay" role="note" aria-label="Délai de livraison indicatif">
          {delayLines.map((line) => (
            <p key={line} className="help-text">
              {line}
            </p>
          ))}
        </div>

        {international && (
          <Field id={id('city')} label="Ville" error={errors.city}>
            <input type="text" autoComplete="address-level2" maxLength={ORDER_LIMITS.place} {...text('city')} {...a11y(id('city'), errors.city)} />
          </Field>
        )}

        <Field id={id('address')} label="Adresse précise" error={errors.address} help="Quartier, rue, repère connu…">
          <input type="text" autoComplete="street-address" maxLength={ORDER_LIMITS.address} {...text('address')} {...a11y(id('address'), errors.address, true)} />
        </Field>
        <Field id={id('addressDetails')} label="Précisions" optional error={errors.addressDetails}>
          <input type="text" maxLength={ORDER_LIMITS.addressDetails} {...text('addressDetails')} {...a11y(id('addressDetails'), errors.addressDetails)} />
        </Field>
      </fieldset>

      <Field id={id('customerNote')} label="Note pour notre équipe" optional error={errors.customerNote}>
        <textarea rows={3} maxLength={ORDER_LIMITS.note} {...text('customerNote')} {...a11y(id('customerNote'), errors.customerNote)} />
      </Field>

      {/* Champ piège : invisible et hors du parcours clavier ; un robot le remplit, pas un humain. Son nom ne ressemble à aucun champ
          connu (ni « société », ni « fax », ni « téléphone ») pour que le remplissage automatique du navigateur ne le touche pas. */}
      <div className="hp-field" aria-hidden="true">
        <label htmlFor={id('trap')}>Laisser ce champ vide</label>
        <input id={id('trap')} type="text" tabIndex={-1} autoComplete="off" data-lpignore="true" data-1p-ignore="true" data-form-type="other" {...text('companyFax')} name="hp_trap" />
      </div>

      <OrderTotals subtotal={recap.subtotal} zoneType={values.zoneType} estimated {...amounts} />
      {/* Même accordéon que dans le panier : il suit la zone choisie ci-dessus ; ouvert d'emblée, la note de paiement se lit avant de valider. */}
      <DeliveryInfo depositAmount={depositAmount} zone={values.zoneType} defaultOpen showMore={false} />

      <p className="help-text">
        Vos informations servent uniquement à traiter votre commande (voir la <Link href={PUBLIC_ROUTES.privacy}>politique de confidentialité</Link>).
      </p>

      <div className="field checkout-confirm">
        <label className="check-row" htmlFor={id('infoConfirmed')}>
          <input
            type="checkbox"
            name="infoConfirmed"
            checked={values.infoConfirmed}
            onChange={(event) => onChange('infoConfirmed', event.target.checked)}
            {...a11y(id('infoConfirmed'), errors.infoConfirmed)}
          />
          <span>J’ai vérifié les informations de ma commande.</span>
        </label>
        {errors.infoConfirmed && (
          <p id={`${id('infoConfirmed')}-error`} className="field-error">
            {errors.infoConfirmed}
          </p>
        )}
      </div>

      {alert && (
        <div className={`checkout-alert is-${alert.tone}`} role="alert">
          <p>{alert.message}</p>
          {alert.details && alert.details.length > 0 && (
            <ul>
              {alert.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
          {alert.tone === 'conflict' && (
            <button type="button" className="btn btn-quiet" onClick={onEditCart}>
              Revoir mon panier
            </button>
          )}
        </div>
      )}

      <button type="submit" className="btn btn-block" disabled={!canSubmit || status !== 'idle'}>
        {SENDING_LABELS[status]}
      </button>
    </form>
  );
}
