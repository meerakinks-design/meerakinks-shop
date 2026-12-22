'use client';

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { adminApi } from '@/lib/admin-api';
import type { ApiFieldErrors } from '@/lib/api-result';
import { adminOrderPath } from '@/lib/constants/admin-orders';
import { ZONE_TYPE_LABELS } from '@/lib/constants/order';
import { MANUAL_PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type ManualPaymentMethodValue } from '@/lib/constants/payment';
import { WALK_IN_LIMITS, WALK_IN_PLACE_LABEL } from '@/lib/constants/walk-in';
import { formatFcfa, parseFcfaInput } from '@/lib/money';
import { MAX_QUANTITY_PER_LINE } from '@/lib/shop/product-display';
import { downloadBlob, receiptFilename, renderReceipt } from '@/lib/shop/receipt-ticket';
import { buildWalkInTicketModel } from '@/lib/shop/walk-in-ticket';
import type { SaleProduct, SaleZone, WalkInSaleResult } from '@/server/services/walk-in-sale.service';

// Onglet « Reçu » : la vendeuse compose un reçu pour une personne présente. Les produits viennent de la base (listes déroulantes), les prix se calculent
// seuls ; « Enregistrer et télécharger » crée la vente (commande + encaissement) puis télécharge le MÊME ticket POS-58 que celui des commandes du site.

interface WalkInReceiptProps {
  products: SaleProduct[];
  zones: SaleZone[];
}

interface Line {
  key: string;
  productId: string;
  variantId: string;
  quantity: number;
}

const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k${Math.random().toString(36).slice(2)}${Date.now()}`);
const emptyLine = (): Line => ({ key: newKey(), productId: '', variantId: '', quantity: 1 });
const soldOut = (stock: number | null) => stock !== null && stock <= 0;

/** Prix unitaire, stock et nom du choix d'une ligne (produit, ou variante quand il y en a). */
function pick(products: SaleProduct[], line: Line) {
  const product = products.find((item) => item.id === line.productId);
  if (!product) return null;
  const variant = product.variants.find((item) => item.id === line.variantId) ?? null;
  return { product, variant, unitPrice: variant ? variant.price : product.price, stock: variant ? variant.stock : product.stock };
}

export function WalkInReceipt({ products, zones }: WalkInReceiptProps) {
  const [lines, setLines] = useState<Line[]>(() => [emptyLine()]);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [delivery, setDelivery] = useState(false);
  const [zoneId, setZoneId] = useState('');
  const [address, setAddress] = useState('');
  const [feeInput, setFeeInput] = useState('');
  const [feeTouched, setFeeTouched] = useState(false);
  const [paidInput, setPaidInput] = useState('');
  const [paidTouched, setPaidTouched] = useState(false);
  const [method, setMethod] = useState<ManualPaymentMethodValue>('CASH');
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ApiFieldErrors>({});
  const [sale, setSale] = useState<WalkInSaleResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileMessage, setFileMessage] = useState<string | null>(null);

  const zone = delivery ? (zones.find((item) => item.id === zoneId) ?? null) : null;
  const subtotal = useMemo(() => lines.reduce((sum, line) => sum + (pick(products, line)?.unitPrice ?? 0) * line.quantity, 0), [lines, products]);
  // Frais de livraison : le tarif de la destination est proposé, la vendeuse peut le remplacer par n'importe quel montant (0 = offerte).
  const parsedFee = feeTouched ? parseFcfaInput(feeInput) : zone ? zone.fee : 0;
  const fee = zone ? (parsedFee ?? 0) : 0;
  const total = subtotal + fee;
  const parsedPaid = paidTouched ? parseFcfaInput(paidInput) : total;
  const paid = parsedPaid ?? 0;
  const remaining = Math.max(total - paid, 0);
  const zonesByType = useMemo(() => (['ABIDJAN', 'INTERIOR', 'INTERNATIONAL'] as const).map((type) => ({ type, zones: zones.filter((item) => item.type === type) })).filter((group) => group.zones.length > 0), [zones]);

  const updateLine = (key: string, change: Partial<Line>) => setLines((current) => current.map((line) => (line.key === key ? { ...line, ...change } : line)));
  function chooseProduct(key: string, productId: string) {
    const product = products.find((item) => item.id === productId);
    const firstVariant = product?.variants.find((variant) => !soldOut(variant.stock));
    updateLine(key, { productId, variantId: firstVariant?.id ?? '', quantity: 1 });
  }
  function setQuantity(line: Line, next: number) {
    const chosen = pick(products, line);
    const max = Math.min(MAX_QUANTITY_PER_LINE, chosen?.stock ?? MAX_QUANTITY_PER_LINE);
    updateLine(line.key, { quantity: Math.max(1, Math.min(max, next)) });
  }

  async function drawAndDownload(result: WalkInSaleResult) {
    setFileMessage(null);
    try {
      const model = buildWalkInTicketModel(result.recap, { shopName: result.shopName, issuedAt: new Date(result.issuedAt), paidAmount: result.paidAmount });
      const rendered = await renderReceipt(model);
      downloadBlob(rendered.download, receiptFilename(result.reference, true, result.paidAmount > 0));
      setPreviewUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return URL.createObjectURL(rendered.preview);
      });
    } catch {
      setFileMessage('La vente est enregistrée, mais le ticket n’a pas pu être dessiné. Appuie sur « Télécharger le reçu » pour réessayer.');
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const problems: ApiFieldErrors = {};
    const items = lines.filter((line) => line.productId).map((line) => ({ productId: line.productId, variantId: line.variantId || null, quantity: line.quantity }));
    if (items.length === 0) problems.items = ['Ajoute au moins un produit.'];
    if (lines.some((line) => { const chosen = pick(products, line); return chosen && chosen.product.variants.length > 0 && !chosen.variant; })) problems.items = ['Choisis la variante de chaque produit.'];
    if (fullName.trim().length < 2) problems.fullName = ['Indique le nom et le prénom du client.'];
    if (delivery && !zone) problems.deliveryZoneId = ['Choisis la destination.'];
    if (delivery && zone && parsedFee === null) problems.deliveryFee = ['Indique le montant de la livraison (0 si gratuite).'];
    if (parsedPaid === null) problems.paidAmount = ['Indique le montant encaissé (0 si rien).'];
    else if (paid > total) problems.paidAmount = [`Le montant dépasse le total (${formatFcfa(total)}).`];
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) return;

    setPending(true);
    const result = await adminApi.walkInSales.create({
      idempotencyKey,
      items,
      fullName: fullName.trim(),
      ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(delivery && zone ? { deliveryZoneId: zone.id, deliveryFee: fee, ...(address.trim() ? { address: address.trim() } : {}) } : {}),
      paidAmount: paid,
      paymentMethod: method,
    });
    setPending(false);
    if (!result.ok) {
      const hasFields = Object.values(result.error.fields ?? {}).some((messages) => messages && messages.length > 0);
      setError(hasFields ? 'Certaines informations sont à corriger.' : result.error.message);
      setFieldErrors(result.error.fields ?? {});
      return;
    }
    setSale(result.data);
    await drawAndDownload(result.data);
  }

  function reset() {
    setLines([emptyLine()]);
    setFullName('');
    setPhone('');
    setDelivery(false);
    setZoneId('');
    setAddress('');
    setFeeInput('');
    setFeeTouched(false);
    setPaidInput('');
    setPaidTouched(false);
    setMethod('CASH');
    setIdempotencyKey(newKey());
    setFieldErrors({});
    setError(null);
    setFileMessage(null);
    setSale(null);
    setPreviewUrl((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return null;
    });
  }

  if (sale) {
    const remainingAfter = Math.max((sale.recap.total ?? sale.recap.subtotal) - sale.paidAmount, 0);
    return (
      <section className="sale-done" aria-live="polite">
        <h2>Vente enregistrée</h2>
        <p className="help-text">
          Commande <strong>{sale.reference}</strong> · {sale.recap.placeLabel === WALK_IN_PLACE_LABEL ? 'remise en main propre' : `à livrer : ${sale.recap.placeLabel}`}
        </p>
        <dl className="sale-sums">
          <div><dt>Total</dt><dd>{formatFcfa(sale.recap.total ?? sale.recap.subtotal)}</dd></div>
          <div><dt>Encaissé</dt><dd>{formatFcfa(sale.paidAmount)}</dd></div>
          {remainingAfter > 0 && <div><dt>Reste à régler</dt><dd>{formatFcfa(remainingAfter)}</dd></div>}
        </dl>
        {fileMessage && <p className="alert-error" role="alert">{fileMessage}</p>}
        {previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="sale-ticket" src={previewUrl} alt={`Reçu ${sale.reference}`} />
        )}
        <div className="form-actions">
          <button className="btn" type="button" onClick={() => void drawAndDownload(sale)}>Télécharger le reçu</button>
          <Link className="btn btn-secondary" href={adminOrderPath(sale.orderId)}>Voir la commande</Link>
          <button className="btn btn-secondary" type="button" onClick={reset}>Nouveau reçu</button>
        </div>
      </section>
    );
  }

  const fieldError = (name: string) => fieldErrors[name]?.[0];

  return (
    <form className="sale-form" onSubmit={handleSubmit} noValidate>
      {error && <p className="alert-error" role="alert">{error}</p>}

      <fieldset className="sale-block">
        <legend>Produits</legend>
        {lines.map((line, index) => {
          const chosen = pick(products, line);
          return (
            <div className="sale-line" key={line.key}>
              <div className="field">
                <label htmlFor={`sale-product-${line.key}`}>{index === 0 ? 'Produit' : `Produit ${index + 1}`}</label>
                <select id={`sale-product-${line.key}`} value={line.productId} onChange={(event) => chooseProduct(line.key, event.target.value)}>
                  <option value="">Choisir un produit…</option>
                  {products.map((product) => {
                    const gone = product.variants.length > 0 ? product.variants.every((variant) => soldOut(variant.stock)) : soldOut(product.stock);
                    return (
                      <option key={product.id} value={product.id} disabled={gone}>
                        {product.name}
                        {product.variants.length === 0 ? ` · ${formatFcfa(product.price)}` : ''}
                        {gone ? ' · épuisé' : product.variants.length === 0 && product.stock !== null ? ` · ${product.stock} en stock` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
              {chosen && chosen.product.variants.length > 0 && (
                <div className="field">
                  <label htmlFor={`sale-variant-${line.key}`}>Variante</label>
                  <select id={`sale-variant-${line.key}`} value={line.variantId} onChange={(event) => updateLine(line.key, { variantId: event.target.value, quantity: 1 })}>
                    <option value="">Choisir…</option>
                    {chosen.product.variants.map((variant) => (
                      <option key={variant.id} value={variant.id} disabled={soldOut(variant.stock)}>
                        {variant.label} · {formatFcfa(variant.price)}
                        {soldOut(variant.stock) ? ' · épuisé' : variant.stock !== null ? ` · ${variant.stock} en stock` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {chosen && (
                <div className="sale-qty-row">
                  <div className="sale-qty" role="group" aria-label="Nombre de produits">
                    <button type="button" className="btn btn-secondary" aria-label="Retirer un" onClick={() => setQuantity(line, line.quantity - 1)} disabled={line.quantity <= 1}>−</button>
                    <span aria-live="polite">{line.quantity}</span>
                    <button type="button" className="btn btn-secondary" aria-label="Ajouter un" onClick={() => setQuantity(line, line.quantity + 1)}>+</button>
                  </div>
                  <p className="sale-line-total">
                    {formatFcfa(chosen.unitPrice)} × {line.quantity} = <strong>{formatFcfa(chosen.unitPrice * line.quantity)}</strong>
                  </p>
                  {lines.length > 1 && (
                    <button type="button" className="btn btn-secondary" onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}>Retirer</button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {fieldError('items') && <p className="field-error">{fieldError('items')}</p>}
        <button type="button" className="btn btn-secondary" onClick={() => setLines((current) => [...current, emptyLine()])} disabled={lines.length >= WALK_IN_LIMITS.lines}>+ Ajouter un produit</button>
      </fieldset>

      <fieldset className="sale-block">
        <legend>Client</legend>
        <p className="help-text">Gardés dans l’onglet Clients. Rien de cela n’apparaît sur le reçu.</p>
        <div className="field">
          <label htmlFor="sale-name">Nom et prénom</label>
          <input id="sale-name" value={fullName} maxLength={WALK_IN_LIMITS.fullName} autoComplete="off" onChange={(event) => setFullName(event.target.value)} aria-invalid={Boolean(fieldError('fullName'))} />
          {fieldError('fullName') && <p className="field-error">{fieldError('fullName')}</p>}
        </div>
        <div className="field">
          <label htmlFor="sale-phone">Téléphone (facultatif)</label>
          <input id="sale-phone" inputMode="tel" value={phone} maxLength={WALK_IN_LIMITS.phone} autoComplete="off" onChange={(event) => setPhone(event.target.value)} aria-invalid={Boolean(fieldError('phone'))} />
          <p className="help-text">Avec un numéro, la vente rejoint la fiche du client s’il existe déjà.</p>
          {fieldError('phone') && <p className="field-error">{fieldError('phone')}</p>}
        </div>
      </fieldset>

      <fieldset className="sale-block">
        <legend>Livraison</legend>
        <label className="sale-check">
          <input type="checkbox" checked={delivery} disabled={zones.length === 0} onChange={(event) => setDelivery(event.target.checked)} />
          <span>Livraison ou expédition (sinon : remis en main propre)</span>
        </label>
        {delivery && (
          <>
            <div className="field">
              <label htmlFor="sale-zone">Destination</label>
              <select id="sale-zone" value={zoneId} onChange={(event) => { setZoneId(event.target.value); setFeeTouched(false); setFeeInput(''); }} aria-invalid={Boolean(fieldError('deliveryZoneId'))}>
                <option value="">Choisir…</option>
                {zonesByType.map((group) => (
                  <optgroup key={group.type} label={ZONE_TYPE_LABELS[group.type]}>
                    {group.zones.map((item) => (
                      <option key={item.id} value={item.id}>{item.name} · {formatFcfa(item.fee)}{item.type === 'INTERNATIONAL' || item.type === 'ABIDJAN' ? ' (minimum)' : ''}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {fieldError('deliveryZoneId') && <p className="field-error">{fieldError('deliveryZoneId')}</p>}
            </div>
            {zone && (
              <div className="field">
                <label htmlFor="sale-fee">Montant de la livraison (FCFA)</label>
                <input
                  id="sale-fee"
                  inputMode="numeric"
                  value={feeTouched ? feeInput : String(zone.fee)}
                  onChange={(event) => { setFeeTouched(true); setFeeInput(event.target.value); }}
                  aria-invalid={Boolean(fieldError('deliveryFee'))}
                  aria-describedby="sale-fee-help"
                />
                <p className="help-text" id="sale-fee-help">
                  Champ libre : modifie-le selon le tarif réel du livreur (0 si la livraison est offerte). Tarif proposé pour cette destination : {formatFcfa(zone.fee)}.
                </p>
                {fieldError('deliveryFee') && <p className="field-error">{fieldError('deliveryFee')}</p>}
              </div>
            )}
            <div className="field">
              <label htmlFor="sale-address">Adresse ou repère (facultatif)</label>
              <input id="sale-address" value={address} maxLength={WALK_IN_LIMITS.address} onChange={(event) => setAddress(event.target.value)} />
            </div>
          </>
        )}
        {zones.length === 0 && <p className="help-text">Aucune destination n’est configurée : ajoute-en dans Livraison pour livrer ou expédier.</p>}
      </fieldset>

      <fieldset className="sale-block">
        <legend>Encaissement</legend>
        <dl className="sale-sums">
          <div><dt>Sous-total</dt><dd>{formatFcfa(subtotal)}</dd></div>
          {delivery && <div><dt>Frais de livraison</dt><dd>{zone ? formatFcfa(fee) : 'à choisir'}</dd></div>}
          <div className="is-total"><dt>Total</dt><dd>{formatFcfa(total)}</dd></div>
        </dl>
        <div className="pay-form-grid">
          <div className="field">
            <label htmlFor="sale-paid">Montant encaissé (FCFA)</label>
            <input
              id="sale-paid"
              inputMode="numeric"
              value={paidTouched ? paidInput : String(total)}
              onChange={(event) => { setPaidTouched(true); setPaidInput(event.target.value); }}
              aria-invalid={Boolean(fieldError('paidAmount'))}
            />
            {fieldError('paidAmount') && <p className="field-error">{fieldError('paidAmount')}</p>}
          </div>
          <div className="field">
            <label htmlFor="sale-method">Mode de paiement</label>
            <select id="sale-method" value={method} onChange={(event) => setMethod(event.target.value as ManualPaymentMethodValue)}>
              {MANUAL_PAYMENT_METHODS.map((value) => (
                <option key={value} value={value}>{PAYMENT_METHOD_LABELS[value]}</option>
              ))}
            </select>
          </div>
        </div>
        {paid < total && <p className="help-text">Reste à régler : {formatFcfa(remaining)}</p>}
      </fieldset>

      <div className="form-actions sale-actions">
        <button className="btn" type="submit" disabled={pending || total <= 0}>{pending ? 'Enregistrement…' : 'Enregistrer et télécharger le reçu'}</button>
      </div>
      <p className="help-text">Le reçu est enregistré comme une commande « saisie à la main » avec son paiement : le stock baisse et les encaissements se mettent à jour.</p>
    </form>
  );
}
