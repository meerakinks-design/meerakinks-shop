import Link from 'next/link';
import type { ReactNode } from 'react';
import { findEntry, isBundle, type FicheCardRow } from '@/lib/shop/catalogue';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';
import { FICHE } from '@/content/fiche-produit';
import { hasPromotion, isOutOfStock } from '@/lib/shop/product-display';
import { parseSheet } from '@/lib/shop/product-sheet';
import { BundleSections, FicheFacts, FicheTag, ProductSheetSections, RelatedOffers, UsageVideo } from './FicheSections';
import { FichePrice } from './FichePrice';
import { ProductGallery } from './ProductGallery';

/** Ce que la fiche lit d'un produit de la base : les champs de l'onglet Produits du back-office. */
export interface FicheProduct {
  slug: string;
  name: string;
  description: string;
  price: number;
  salePrice: number | null;
  characteristics: string[];
  usageAdvice: string | null;
  /** Vidéo d'utilisation (Cloudinary), si la vendeuse en a envoyé une depuis l'admin. */
  usageVideoUrl?: string | null;
  images: Array<{ url: string; alt: string }>;
  isNew?: boolean;
  /** Stock suivi (null ou absent = non suivi) : à 0, la photo passe en noir et blanc avec le filigrane « Produit épuisé ». */
  stock?: number | null;
}

interface ProductFicheProps {
  product: FicheProduct;
  /** Produits réunis par cette offre (leurs lignes de base), dans l'ordre. */
  components?: readonly FicheCardRow[];
  /** Offres qui contiennent ce produit (leurs lignes de base), dans l'ordre. */
  offers?: readonly FicheCardRow[];
  /** Sous le prix : « Commande bientôt disponible » (vitrine) ou le bloc d'achat (commande ouverte). */
  order: ReactNode;
  /** Bas de la colonne d'information : réassurance, paiement et livraison (commande ouverte). */
  infoFooter?: ReactNode;
  /** Lien supplémentaire à côté de « Retour à la boutique » (la catégorie). */
  backExtra?: ReactNode;
  /** Après les sections (produits proches, données structurées). */
  children?: ReactNode;
}

/**
 * Fiche d'un produit (/produit/<id>), alimentée par la base : les photos en slide (balayage au doigt, flèches, pastilles), la couleur ou
 * l'offre, le nom, le sous-titre de l'étiquette, le prix (ancien prix barré d'un seul trait puis prix réel pour une offre), la fiche express,
 * puis le détail — mode d'emploi, précautions, ingrédients pour un soin ; produits réunis et précautions pour une offre.
 * Tout vient des champs que la vendeuse modifie dans l'admin (voir lib/shop/product-sheet.ts) ; une ligne absente n'affiche rien.
 * Sur ordinateur, la galerie est collée à gauche (sticky) pendant que la colonne de droite défile (infos, achat, description) ; le détail est dessous, en une seule colonne (styles/shop.css, .product-layout).
 */
export function ProductFiche({ product, components = [], offers = [], order, infoFooter, backExtra, children }: ProductFicheProps) {
  const entry = findEntry(product.slug);
  const sheet = parseSheet(product.characteristics, product.usageAdvice);
  const isOffer = entry ? isBundle(entry) : hasPromotion(product);

  return (
    <div className="container section product-page showcase-product">
      <p className="product-back">
        <Link href={PUBLIC_ROUTES.shop}>{FICHE.back}</Link>
        {backExtra}
      </p>

      {/* Ordinateur : la galerie reste collée à gauche, la colonne de droite (infos, achat, fiche express, paiement et livraison, description) défile à côté. Téléphone : tout s'empile. */}
      <div className="product-layout">
        <ProductGallery images={product.images} name={product.name} soldOut={isOutOfStock(product.stock)} />
        <div className="product-column">
          <div className="product-info">
            {product.isNew && <span className="badge-new badge-inline">Nouveau</span>}
            <FicheTag sheet={sheet} isOffer={isOffer} {...(entry ? { entry } : {})} />
            <h1 className="product-title fiche-title">{product.name}</h1>
            {sheet.kind && <p className={isOffer ? 'showcase-product-kind is-plain' : 'showcase-product-kind'}>{sheet.kind}</p>}
            <FichePrice price={product.price} salePrice={product.salePrice} savingOnly />
            {order}
            <FicheFacts sheet={sheet} isOffer={isOffer} />
            {infoFooter}
          </div>

          {product.description.trim() && (
            <div className="fiche-about">
              {product.description.split(/\n{2,}/).map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Le reste du détail (mode d'emploi, précautions, ingrédients ; contenu d'une offre ; offres liées) : UNE seule colonne sous la galerie et la colonne de droite,
          avec les mêmes marges que les sections de la landing (.container). */}
      <div className="fiche-detail">
        {entry && isBundle(entry) ? (
          <BundleSections components={components} sheet={sheet} entry={entry} video={product.usageVideoUrl} name={product.name} />
        ) : (
          <>
            <ProductSheetSections sheet={sheet} />
            {product.usageVideoUrl && (
              <div className="fiche-sheet">
                <UsageVideo url={product.usageVideoUrl} name={product.name} title={FICHE.video.title} />
              </div>
            )}
          </>
        )}
        <RelatedOffers offers={offers} {...(entry ? { entry } : {})} />
      </div>

      {children}
    </div>
  );
}
