import Link from 'next/link';
import { COMMON, GAMMES, type CatalogueEntry } from '@/content/catalogue';
import { cloudinaryVideoPoster, cloudinaryVideoSrc } from '@/lib/cloudinary-url';
import { FICHE } from '@/content/fiche-produit';
import { embeddedVideo } from '@/lib/video-link';
import { productPath } from '@/lib/constants/routes';
import { findEntry, isBundle, isProduct } from '@/lib/shop/catalogue';
import type { FicheCardRow } from '@/lib/shop/catalogue';
import { effectivePrice } from '@/lib/shop/product-display';
import { PRECAUTION_COLUMNS, parseSheet, precautionFlags, splitEmails, type ProductSheet } from '@/lib/shop/product-sheet';
import { EmbedFrame } from './EmbedFrame';
import { FichePrice } from './FichePrice';
import { Price } from './Price';
import { GammeDot } from './ShowcaseCard';

const gammeLabel = (key: keyof typeof GAMMES) => `Gamme ${GAMMES[key].label.toLowerCase()} · ${GAMMES[key].need}`;

/** Étiquette au-dessus du nom : la couleur du soin (« Gamme jaune · lavage et pousse ») ou le type d'offre. Rien sans ligne « Gamme » ni offre. */
export function FicheTag({ sheet, isOffer, entry }: { sheet: ProductSheet; isOffer: boolean; entry?: CatalogueEntry }) {
  if (isOffer) {
    const label = entry?.type === 'duo' ? FICHE.tag.offerDuo : entry?.type === 'gamme' ? FICHE.tag.offerRange : FICHE.tag.offer;
    return (
      <span className="fiche-tag">
        {sheet.gamme ? <GammeDot gamme={sheet.gamme} /> : entry?.type === 'gamme' ? (['jaune', 'orange', 'marron'] as const).map((key) => <GammeDot key={key} gamme={key} />) : null}
        {label}
      </span>
    );
  }
  if (!sheet.gamme) return null;
  return (
    <span className="fiche-tag">
      <GammeDot gamme={sheet.gamme} />
      {gammeLabel(sheet.gamme)}
    </span>
  );
}

/** « Fiche express » : les lignes du tableau du dossier (contenance, type, bienfaits), ou le besoin et le contenu d'une offre. */
export function FicheFacts({ sheet, isOffer }: { sheet: ProductSheet; isOffer: boolean }) {
  const rows: Array<[string, string | null]> = isOffer
    ? [[FICHE.facts.need, sheet.need], [FICHE.facts.contents, sheet.contents]]
    : [[FICHE.facts.size, sheet.size], [FICHE.facts.type, sheet.type], [FICHE.facts.benefits, sheet.benefits]];
  const present = rows.filter((row): row is [string, string] => row[1] !== null);
  if (present.length === 0) return null;
  return (
    <dl className="fiche-facts">
      {present.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Une valeur de l'admin dont les adresses e-mail deviennent des liens (« Made in Côte d'Ivoire · meerakinks@gmail.com »). */
function WithEmailLinks({ value }: { value: string }) {
  return (
    <>
      {splitEmails(value).map((part, index) => (index % 2 === 1 ? <a key={`${part}-${index}`} href={`mailto:${part}`}>{part}</a> : part))}
    </>
  );
}

/** Conservation (PAO) et fabrication : les mentions de l'étiquette, telles que saisies dans l'admin. */
function FicheLabel({ sheet }: { sheet: ProductSheet }) {
  if (!sheet.shelfLife && !sheet.madeIn) return null;
  return (
    <dl className="fiche-label">
      {sheet.shelfLife && (
        <div>
          <dt>{FICHE.label.shelfLife}</dt>
          <dd>{sheet.shelfLife}</dd>
        </div>
      )}
      {sheet.madeIn && (
        <div>
          <dt>{FICHE.label.madeIn}</dt>
          <dd>
            <WithEmailLinks value={sheet.madeIn} />
          </dd>
        </div>
      )}
    </dl>
  );
}

/**
 * Lecteur d'une vidéo d'utilisation, quelle que soit son origine : une plateforme (YouTube, TikTok, Facebook, Instagram, Vimeo : lue dans un cadre au format
 * de la vidéo), un fichier envoyé chez Cloudinary (image d'attente, version allégée) ou un lien direct vers un fichier .mp4 / .webm / .mov.
 * Le téléchargement d'un fichier ne démarre qu'au clic (preload none).
 */
export function UsageMedia({ url, name, width = 960 }: { url: string; name: string; width?: number }) {
  const label = FICHE.video.label(name);
  const link = embeddedVideo(url);
  if (link) return <EmbedFrame link={link} title={label} />;
  const ours = url.includes('/video/upload/');
  return (
    // eslint-disable-next-line jsx-a11y/media-has-caption
    <video controls playsInline preload="none" poster={ours ? cloudinaryVideoPoster(url, width) : undefined} aria-label={label}>
      <source src={cloudinaryVideoSrc(url, width)} />
      {FICHE.video.unsupported}
    </video>
  );
}

/** Vidéo d'utilisation de la fiche produit. */
export function UsageVideo({ url, name, title }: { url: string; name: string; title: string }) {
  return (
    <section className="fiche-card fiche-video" aria-labelledby="fiche-video">
      <h2 id="fiche-video">{title}</h2>
      <UsageMedia url={url} name={name} />
    </section>
  );
}

/** Étapes du mode d'emploi d'un soin réuni dans une offre : celles de la base (modifiables dans l'admin), sinon celles du dossier produit. */
function usageStepsOf(row: FicheCardRow): string[] {
  const fromBase = parseSheet(row.characteristics, row.usageAdvice ?? null).usage;
  if (fromBase.length > 0) return fromBase;
  const entry = findEntry(row.slug);
  return entry && isProduct(entry) ? [...entry.usage] : [];
}

/** Sous la fiche d'un soin : mode d'emploi (étapes numérotées), précautions, ingrédients (INCI), mentions de l'étiquette, autres caractéristiques. */
export function ProductSheetSections({ sheet }: { sheet: ProductSheet }) {
  const hasCards = sheet.usage.length > 0 || sheet.precautions.length > 0;
  if (!hasCards && sheet.inci.length === 0 && !sheet.shelfLife && !sheet.madeIn && sheet.extras.length === 0) return null;
  return (
    <div className="fiche-sheet">
      {hasCards && (
        <div className="fiche-grid">
          {sheet.usage.length > 0 && (
            <section className="fiche-card" aria-labelledby="fiche-usage">
              <h2 id="fiche-usage">{FICHE.usage}</h2>
              <ol className="fiche-steps">
                {sheet.usage.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </section>
          )}
          {sheet.precautions.length > 0 && (
            <section className="fiche-card" aria-labelledby="fiche-precautions">
              <h2 id="fiche-precautions">{FICHE.precautions}</h2>
              <ul className="fiche-list">
                {sheet.precautions.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {sheet.inci.length > 0 && (
        <details className="fiche-inci" open>
          <summary>
            <span>{FICHE.inci}</span>
          </summary>
          <p>{sheet.inci.join(', ')}.</p>
          <p className="fiche-hint">{FICHE.inciHelp}</p>
        </details>
      )}
      {sheet.extras.length > 0 && (
        <section className="fiche-card" aria-labelledby="fiche-extras">
          <h2 id="fiche-extras">{FICHE.extras}</h2>
          <ul className="fiche-list">
            {sheet.extras.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      )}
      <FicheLabel sheet={sheet} />
    </div>
  );
}

function ContentCard({ row }: { row: FicheCardRow }) {
  const sheet = parseSheet(row.characteristics, null);
  return (
    <li>
      <Link href={productPath(row.slug)} className="fiche-content">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {row.image ? <img src={row.image.url} alt="" width={864} height={1152} loading="lazy" decoding="async" /> : <span className="img-placeholder" aria-hidden="true" />}
        <span className="fiche-content-body">
          <span className="fiche-content-name">{row.name}</span>
          {sheet.kind && <span className="fiche-content-kind">{sheet.kind}</span>}
          <span className="fiche-content-meta">
            {sheet.gamme && <GammeDot gamme={sheet.gamme} />} {sheet.size ? `${sheet.size} · ` : ''}<Price amount={effectivePrice(row)} />
          </span>
          <span className="fiche-cta">{FICHE.contents.seeSheet} →</span>
        </span>
      </Link>
    </li>
  );
}

/** Sous la fiche d'une offre : les produits réunis (avec leur lien), la matrice des précautions du dossier, puis les mentions de l'étiquette. */
export function BundleSections({ components, sheet, entry, video, name }: { components: readonly FicheCardRow[]; sheet: ProductSheet; entry?: CatalogueEntry; video?: string | null | undefined; name?: string }) {
  const sheets = components.map((row) => ({ row, sheet: parseSheet(row.characteristics, null) }));
  const howto = components.map((row) => ({ row, steps: usageStepsOf(row) })).filter((item) => item.steps.length > 0 || item.row.usageVideoUrl);
  const hasMatrix = sheets.some((item) => item.sheet.precautions.length > 0);
  return (
    <div className="fiche-sheet">
      {components.length > 0 && (
        <section aria-labelledby="fiche-contents">
          <h2 id="fiche-contents" className="fiche-heading">
            {entry?.type === 'duo' ? FICHE.contents.duo : FICHE.contents.range}
          </h2>
          <ul className="fiche-contents" data-count={components.length}>
            {components.map((row) => (
              <ContentCard key={row.slug} row={row} />
            ))}
          </ul>
          <p className="fiche-hint">{FICHE.sheetHint}</p>
        </section>
      )}

      {video && <UsageVideo url={video} name={name ?? ''} title={FICHE.video.titleOffer} />}

      {howto.length > 0 && (
        <section className="fiche-card fiche-howto" aria-labelledby="fiche-howto">
          <h2 id="fiche-howto">{FICHE.howto.title}</h2>
          <div className="fiche-howto-list">
            {howto.map(({ row, steps }) => (
              <div key={row.slug} className="fiche-howto-item">
                <h3>
                  <Link href={productPath(row.slug)}>{row.name}</Link>
                </h3>
                {steps.length > 0 && (
                  <ol className="fiche-steps">
                    {steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                )}
                {row.usageVideoUrl && (
                  <details className="fiche-howto-video">
                    <summary>{FICHE.howto.video}</summary>
                    <UsageMedia url={row.usageVideoUrl} name={row.name} width={640} />
                  </details>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {hasMatrix && (
        <section className="fiche-card" aria-labelledby="fiche-matrix">
          <h2 id="fiche-matrix">{FICHE.matrix.title}</h2>
          <p className="fiche-common">{COMMON.commonPrecaution}</p>
          <div className="fiche-table-wrap" tabIndex={0} role="region" aria-labelledby="fiche-matrix">
            <table className="fiche-table">
              <thead>
                <tr>
                  <th scope="col">{FICHE.matrix.product}</th>
                  {PRECAUTION_COLUMNS.map((column) => (
                    <th key={column.key} scope="col">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheets.map(({ row, sheet: componentSheet }) => {
                  const flags = precautionFlags(componentSheet.precautions);
                  return (
                    <tr key={row.slug}>
                      <th scope="row">{row.name}</th>
                      {PRECAUTION_COLUMNS.map((column) => (
                        <td key={column.key} data-on={flags[column.key] ? 'true' : 'false'}>
                          <span aria-hidden="true">{flags[column.key] ? '✓' : '—'}</span>
                          <span className="visually-hidden">{flags[column.key] ? FICHE.matrix.yes : FICHE.matrix.no}</span>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <FicheLabel sheet={sheet} />
    </div>
  );
}

function OfferCard({ row }: { row: FicheCardRow }) {
  const sheet = parseSheet(row.characteristics, null);
  return (
    <li>
      <Link href={productPath(row.slug)} className="fiche-offer-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {row.image ? <img src={row.image.url} alt="" width={864} height={1152} loading="lazy" decoding="async" /> : <span className="img-placeholder" aria-hidden="true" />}
        <span className="fiche-content-body">
          <span className="fiche-content-name">{row.name}</span>
          {sheet.kind && <span className="fiche-content-kind">{sheet.kind}</span>}
          <FichePrice price={row.price} salePrice={row.salePrice} compact />
          <span className="fiche-cta">{FICHE.offer.see} →</span>
        </span>
      </Link>
    </li>
  );
}

/** Les offres qui contiennent ce produit (leurs prix viennent de la base) : « Les offres avec ce soin » ou « Toute la gamme, pour moins ». */
export function RelatedOffers({ offers, entry }: { offers: readonly FicheCardRow[]; entry?: CatalogueEntry }) {
  if (offers.length === 0) return null;
  return (
    <section className="fiche-offers" aria-labelledby="fiche-offers">
      <h2 id="fiche-offers" className="fiche-heading">
        {entry && isBundle(entry) ? FICHE.offer.range : FICHE.offer.withProduct}
      </h2>
      <ul className="fiche-offer-list">
        {offers.map((row) => (
          <OfferCard key={row.slug} row={row} />
        ))}
      </ul>
    </section>
  );
}
