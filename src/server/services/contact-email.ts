import { LANDING } from '@/content/landing';
import type { ContactInput } from '@/lib/validation/contact.schema';
import { formatPhoneDisplay } from '@/lib/shop/phone';
import { whatsappLink } from '@/lib/shop/whatsapp';
import { buildContactMessageEmail, type EmailContent } from '@/server/services/email-templates';

// Courriel envoyé à la vendeuse quand un client écrit par le formulaire de contact. Fonction PURE.
// Depuis le 1er décembre 2026, il reprend l'habillage des emails de commande (email-templates.ts : bandeau, cartes, boutons, pied) :
// la mise en page est écrite UNE fois. Tout ce que le client a saisi y est échappé ; le sujet tient sur une ligne.
export function buildContactEmail(input: ContactInput, storeName: string): EmailContent {
  return buildContactMessageEmail({
    storeName,
    topic: LANDING.contact.form.topics[input.topic],
    name: input.name,
    replyChannel: input.replyChannel,
    phoneDisplay: input.phoneE164 ? formatPhoneDisplay(input.phoneE164) : null,
    whatsappUrl: input.phoneE164 ? whatsappLink(input.phoneE164) : null,
    email: input.email ?? null,
    orderReference: input.orderReference ?? null,
    message: input.message,
  });
}
