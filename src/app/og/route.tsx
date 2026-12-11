import { ImageResponse } from 'next/og';
import { SITE_NAME } from '@/content/seo';
import { COMMON } from '@/content/catalogue';

// /og : carte de partage de la marque (1200 × 630), utilisée quand une page n'a pas de photo à elle (accueil, À propos, Aide, catégories…).
// C'est ce que voient WhatsApp, Instagram, Facebook, X et iMessage quand quelqu'un colle le lien du site. Générée à la construction du site
// (aucun texte venant d'un visiteur) : la palette est celle de la charte v1.2 (beige, marron, orange, jaune-orange), la police celle du système.
export const dynamic = 'force-static';

const BEIGE = '#F8EEDC';
const BROWN = '#7F3F20';
const ORANGE = '#F47C26';
const GOLD = '#FF9500';

export async function GET() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: BEIGE, color: BROWN, padding: '72px 88px' }}>
        <div style={{ display: 'flex', height: 18, width: 360, borderRadius: 9, overflow: 'hidden' }}>
          <div style={{ flex: 1, background: GOLD }} />
          <div style={{ flex: 1, background: ORANGE }} />
          <div style={{ flex: 1, background: BROWN }} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center' }}>
          <div style={{ display: 'flex', fontSize: 148, fontWeight: 800, letterSpacing: -4, lineHeight: 1 }}>{SITE_NAME}</div>
          <div style={{ display: 'flex', fontSize: 50, marginTop: 28, color: ORANGE, fontWeight: 700 }}>{COMMON.slogan}</div>
          <div style={{ display: 'flex', fontSize: 36, marginTop: 36, maxWidth: 900 }}>Soins pour cheveux crépus, simples et efficaces</div>
        </div>
        <div style={{ display: 'flex', fontSize: 30, justifyContent: 'space-between' }}>
          <div style={{ display: 'flex' }}>{COMMON.madeIn}</div>
          <div style={{ display: 'flex' }}>meerakinks.com</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { 'Cache-Control': 'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800' } },
  );
}
