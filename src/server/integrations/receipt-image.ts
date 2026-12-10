import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { BRAND_TICKET_LOGO_SRC } from '@/lib/constants/brand';
import { cld } from '@/lib/cloudinary-static';
import {
  LOGO_SOURCE_WIDTH,
  THERMAL_THEME,
  prepareLogo,
  renderTicketCanvas,
  type CanvasFactory,
  type TicketLogo,
  type TicketModel,
} from '@/lib/shop/receipt-ticket';
import { TICKET_FONT_BOLD_BASE64, TICKET_FONT_FAMILY, TICKET_FONT_REGULAR_BASE64 } from '@/lib/shop/receipt-font';

// Le ticket de caisse en PNG, dessiné côté serveur avec EXACTEMENT le même code que celui du navigateur (src/lib/shop/receipt-ticket.ts) :
// même police intégrée, même logo, même mise en page POS-58. Sert au reçu joint à l'e-mail de la vendeuse : c'est l'image que la cliente télécharge.
// Aucune donnée personnelle dans l'image (elles sont dans le corps de l'e-mail).

const LOGO_TIMEOUT_MS = 5000;

const factory: CanvasFactory = (width, height) => createCanvas(Math.ceil(width), Math.ceil(height)) as unknown as ReturnType<CanvasFactory>;

let fontsRegistered = false;
function registerFonts(): void {
  if (fontsRegistered) return;
  GlobalFonts.register(Buffer.from(TICKET_FONT_REGULAR_BASE64, 'base64'), TICKET_FONT_FAMILY);
  GlobalFonts.register(Buffer.from(TICKET_FONT_BOLD_BASE64, 'base64'), TICKET_FONT_FAMILY);
  fontsRegistered = true;
}

/** Télécharge une adresse absolue ; null au moindre échec (404, délai dépassé, réseau). */
async function fetchBytes(url: string): Promise<Buffer | null> {
  try {
    // PNG demandé explicitement à Cloudinary : le format automatique peut répondre en AVIF/WebP.
    const response = await fetch(url.replace('/f_auto,', '/f_png,'), { signal: AbortSignal.timeout(LOGO_TIMEOUT_MS) });
    return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/**
 * Octets du logo, dans l'ordre : Cloudinary, le fichier servi par le site (NEXT_PUBLIC_SITE_URL : toujours présent sur Vercel, même si
 * Cloudinary n'a pas encore reçu le logo), puis le dossier public/ local (développement). null si introuvable : le nom de la boutique le remplace.
 */
async function readLogoBytes(): Promise<Buffer | null> {
  const preferred = cld(BRAND_TICKET_LOGO_SRC, { width: LOGO_SOURCE_WIDTH });
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '');
  const candidates = [/^https?:\/\//i.test(preferred) ? preferred : null, site ? `${site}${BRAND_TICKET_LOGO_SRC}` : null];
  for (const url of candidates) {
    if (!url) continue;
    const bytes = await fetchBytes(url);
    if (bytes) return bytes;
  }
  try {
    return await readFile(path.join(process.cwd(), 'public', BRAND_TICKET_LOGO_SRC));
  } catch {
    return null;
  }
}

async function loadServerLogo(): Promise<TicketLogo | null> {
  try {
    const bytes = await readLogoBytes();
    if (!bytes) return null;
    const image = await loadImage(bytes);
    return prepareLogo(factory, image as unknown as CanvasImageSource, image.width, image.height);
  } catch {
    return null;
  }
}

/** Le ticket au format POS-58 en PNG (768 px de large, fond blanc, noir pur). Sans logo disponible, le nom de la boutique le remplace. */
export async function renderReceiptPng(model: TicketModel): Promise<Buffer> {
  registerFonts();
  const logo = await loadServerLogo();
  const canvas = renderTicketCanvas(factory, model, THERMAL_THEME, logo, 'flat');
  return (canvas as unknown as { toBuffer(mime: 'image/png'): Buffer }).toBuffer('image/png');
}
