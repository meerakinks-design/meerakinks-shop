import Link from 'next/link';
import { PUBLIC_ROUTES } from '@/lib/constants/routes';

/** Page légale en attente du texte validé par notre équipe (pas d'invention de contenu juridique). */
export function LegalPlaceholder({ title }: { title: string }) {
  return (
    <div className="container reading-page">
      <h1>{title}</h1>
      <p>Ce document est en cours de rédaction et sera publié ici dès que notre équipe l’aura validé.</p>
      <p className="reading-actions">
        <Link className="btn" href={PUBLIC_ROUTES.home}>
          Retour à l’accueil
        </Link>
      </p>
    </div>
  );
}
