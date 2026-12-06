'use client';

import Link from 'next/link';
import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { ORDER_LIMITS, PLACE_LABELS, ZONE_TYPES, ZONE_TYPE_LABELS, type ZoneTypeValue } from '@/lib/constants/order';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { CHECKOUT_ADDRESS, CHECKOUT_CONTACT_HELP, checkoutPayNote, deliveryFeeTag } from '@/content/livraison';
import { formatFcfa } from '@/lib/money';
import { controlIdFor, type CheckoutAmounts, type CheckoutErrors, type CheckoutValues } from '@/lib/shop/checkout-form';
import { deliveryNoticeLines, type DeliveryNotes } from '@/lib/shop/delivery-delay';
import { delayForDestination, type PublicZones } from '@/lib/shop/zones';
import { DeliveryInfo } from './DeliveryInfo';
import { OrderTotals } from './OrderSummary';
import { PhoneInput } from './PhoneInput';
import { NEWSLETTER_TEXT } from '@/content/newsletter';
import { OTHER_NEIGHBORHOOD } from '@/lib/shop/neighborhoods';
import { shouldHandOffToWhatsapp } from '@/lib/shop/whatsapp';

export type CheckoutStatus = 'idle' | 'sending' | 'redirecting' | 'done';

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
  redirecting: 'Redirection vers le paiement…',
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
  // Pays de destination : le nom de la zone choisie dans la liste, sinon le pays tapé. Hors d'Afrique, WhatsApp s'ouvre vers la vendeuse après la commande.
  const destinationCountry = international ? (zoneOptions.length > 0 ? (chosenZone?.name ?? '') : values.placeName) : '';
  const handOffToSeller = shouldHandOffToWhatsapp({ zoneType: values.zoneType, country: destinationCountry, emailOnly: false });
  // Adresse : si la commune choisie a une liste de quartiers, le client CHOISIT son quartier (ou « Autre » pour saisir son quartier ou sa rue) ;
  // tant qu'aucune commune n'est choisie, la liste reste visible mais fermée ; sans liste (intérieur, international, commune sans quartier), c'est la saisie libre.
  const neighborhoods = chosenZone?.neighborhoods ?? [];
  const usesNeighborhoodList = zoneOptions.some((zone) => (zone.neighborhoods?.length ?? 0) > 0) && (chosenZone === null || neighborhoods.length > 0);
  const otherNeighborhood = values.neighborhoodId === OTHER_NEIGHBORHOOD;
  const neighborhoodControlId = otherNeighborhood ? id('neighborhood') : id('address');
  const neighborhoodError = errors.neighborhoodId ?? (!otherNeighborhood && errors.address ? CHECKOUT_ADDRESS.chooseNeighborhood : undefined);
  // Bouton : en Côte d'Ivoire et en Afrique, la commande se règle tout de suite (acompte à Abidjan, total ailleurs) ; hors d'Afrique, WhatsApp prend le relais.
  const idleLabel = handOffToSeller ? SENDING_LABELS.idle : values.zoneType === 'ABIDJAN' ? `Payer l’acompte de ${formatFcfa(amounts.upfrontAmount ?? depositAmount)}` : amounts.total !== null ? `Payer ${formatFcfa(amounts.total)}` : 'Payer ma commande';
  const phoneError = errors.phone;
  const emailError = errors.email;
  // Deux coordonnées OBLIGATOIRES, plus aucun choix : le numéro WhatsApp (l'équipe s'en sert pour joindre le client en cas de souci) et
  // l'adresse e-mail (confirmation de la commande, puis un e-mail à chaque étape). Une erreur donne le focus au champ concerné
  // (le numéro d'abord) ; seul un NOUVEAU message déclenche le focus.
  const previousErrors = useRef<Record<'phone' | 'email', string | undefined>>({ phone: undefined, email: undefined });
  useEffect(() => {
    const was = previousErrors.current;
    previousErrors.current = { phone: phoneError, email: emailError };
    const focus = (field: 'phone' | 'email') => window.requestAnimationFrame(() => document.getElementById(`${idPrefix}-${field}`)?.focus());
    if (phoneError && phoneError !== was.phone) focus('phone');
    else if (emailError && emailError !== was.email) focus('email');
  }, [phoneError, emailError, idPrefix]);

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
          <label htmlFor={id('phone')}>Numéro WhatsApp</label>
          <PhoneInput
            id={id('phone')}
            dialCode={values.dialCode}
            phone={values.phone}
            onDialCodeChange={(dialCode) => onChange('dialCode', dialCode)}
            onPhoneChange={(phone) => onChange('phone', phone)}
            invalid={Boolean(phoneError)}
            describedBy={phoneError ? `${id('phone')}-error` : `${id('phone')}-help`}
            maxLength={ORDER_LIMITS.phone}
          />
          {phoneError ? (
            <p id={`${id('phone')}-error`} className="field-error">
              {phoneError}
            </p>
          ) : (
            <p id={`${id('phone')}-help`} className="help-text">
              {handOffToSeller ? CHECKOUT_CONTACT_HELP.whatsappOutsideAfrica : CHECKOUT_CONTACT_HELP.phone}
            </p>
          )}
        </div>

        <Field id={id('email')} label="Adresse e-mail" error={emailError} help={CHECKOUT_CONTACT_HELP.email}>
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="Votre adresse e-mail"
            maxLength={ORDER_LIMITS.email}
            {...text('email')}
            {...a11y(id('email'), emailError, true)}
          />
        </Field>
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

        {usesNeighborhoodList ? (
          <>
            <Field id={neighborhoodControlId} label={CHECKOUT_ADDRESS.neighborhoodLabel} error={neighborhoodError}>
              <select name="neighborhoodId" value={values.neighborhoodId} disabled={chosenZone === null} onChange={(event) => onChange('neighborhoodId', event.target.value)} {...a11y(neighborhoodControlId, neighborhoodError)}>
                <option value="">{chosenZone === null ? CHECKOUT_ADDRESS.chooseCommuneFirst : 'Choisir…'}</option>
                {neighborhoods.map((neighborhood) => (
                  <option key={neighborhood.id} value={neighborhood.id}>
                    {neighborhood.name}
                  </option>
                ))}
                {chosenZone !== null && <option value={OTHER_NEIGHBORHOOD}>{CHECKOUT_ADDRESS.otherOption}</option>}
              </select>
            </Field>
            {otherNeighborhood && (
              <Field id={id('address')} label={CHECKOUT_ADDRESS.otherLabel} error={errors.address} help={CHECKOUT_ADDRESS.otherHelp}>
                <input type="text" autoComplete="street-address" maxLength={ORDER_LIMITS.address} {...text('address')} {...a11y(id('address'), errors.address, true)} />
              </Field>
            )}
          </>
        ) : (
          <Field id={id('address')} label="Adresse précise" error={errors.address} help="Quartier, rue, repère connu…">
            <input type="text" autoComplete="street-address" maxLength={ORDER_LIMITS.address} {...text('address')} {...a11y(id('address'), errors.address, true)} />
          </Field>
        )}
        <Field id={id('addressDetails')} label="Précisions" optional error={errors.addressDetails} help={usesNeighborhoodList ? CHECKOUT_ADDRESS.detailsHelp : undefined}>
          <input type="text" maxLength={ORDER_LIMITS.addressDetails} {...text('addressDetails')} {...a11y(id('addressDetails'), errors.addressDetails, usesNeighborhoodList)} />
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

      <p className="checkout-pay-note" role="note">
        {checkoutPayNote(values.zoneType, handOffToSeller, depositAmount)}
      </p>

      {/* Pied collant : le total estimé et le bouton restent visibles pendant que le client remplit les champs (plus de défilement jusqu'en bas pour valider). */}
      <div className="checkout-submit">
        {amounts.total !== null && (
          <p className="checkout-submit-total">
            <span>Total estimé</span>
            <strong>{formatFcfa(amounts.total)}</strong>
          </p>
        )}
        <button type="submit" className="btn btn-block" disabled={!canSubmit || status !== 'idle'}>
          {status === 'idle' ? idleLabel : SENDING_LABELS[status]}
        </button>
      </div>
    </form>
  );
}
