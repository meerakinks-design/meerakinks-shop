import { ABOUT } from '@/content/about';
import { BUNDLES, COMMON, GAMMES, PRODUCTS, type CatalogueProduct } from '@/content/catalogue';
import { faqItems } from '@/content/faq';
import { productPath } from '@/lib/constants/routes';
import { buildLlmsTxt, type LlmsTxtInput } from '@/lib/shop/llms-txt';
import { formatFcfa } from '@/lib/money';

// Contenu de /llms-full.txt : la version « tout-en-un » de /llms.txt pour les assistants IA (ChatGPT, Claude, Perplexity, Gemini…).
// Elle reprend /llms.txt tel quel, puis ajoute — avant la section « Optional » — la fiche complète de chaque soin (bienfaits, mode d'emploi,
// précautions, ingrédients dans l'ordre de l'étiquette) et les questions fréquentes avec leurs réponses. Mêmes sources que le site
// (catalogue, FAQ, textes) : elle ne peut pas dire autre chose que lui. Aucune note, aucun avis, aucune promesse médicale.

const fcfa = (amount: number) => formatFcfa(amount).replace(/[\u202f\u00a0]/g, ' ');

function productSheet(product: CatalogueProduct, siteUrl: string): string[] {
  const color = GAMMES[product.gamme];
  return [
    `### ${product.name}`,
    '',
    `- **Type** : ${product.productType} — ${product.kind}, ${product.size}.`,
    `- **Gamme** : ${color.label.toLowerCase()} (${color.need}).`,
    `- **Prix** : ${fcfa(product.price)}.`,
    `- **Fiche** : ${siteUrl}${productPath(product.slug)}`,
    `- **Bienfaits** : ${product.benefits}`,
    `- **Mode d’emploi** : ${product.usage.join(' ')}`,
    `- **Précautions** : ${[...product.precautions, COMMON.commonPrecaution].join(' ')}`,
    `- **Ingrédients (dans l’ordre de l’étiquette)** : ${product.inci.join(', ')}.`,
    `- **Durée d’utilisation** : ${COMMON.shelfLife}.`,
    '',
  ];
}

export function buildLlmsFullTxt(input: LlmsTxtInput): string {
  const base = (input.siteUrl ?? '').trim().replace(/\/+$/, '');
  const short = buildLlmsTxt(input).trimEnd();

  const details: string[] = [
    '## Fiches détaillées des soins',
    '',
    'Les six soins, tels qu’ils figurent sur le site et sur leurs étiquettes.',
    '',
    ...PRODUCTS.flatMap((product) => productSheet(product, base)),
    '## Duos et gamme complète : contenu',
    '',
    ...BUNDLES.map((bundle) => {
      const names = bundle.contains.map((slug) => PRODUCTS.find((product) => product.slug === slug)?.name).filter(Boolean).join(' + ');
      return `- **${bundle.name}** (${bundle.need}) : ${names}. Prix : ${fcfa(bundle.price)}.`;
    }),
    '',
    '## Questions fréquentes',
    '',
    ...faqItems(input.depositAmount, COMMON.brand).flatMap((item) => [`### ${item.question}`, '', item.answer, '']),
    '## La fondatrice et la marque en détail',
    '',
    ...[...ABOUT.founder.text, ...ABOUT.brand.intro].map((paragraph) => `${paragraph}\n`),
  ];

  const marker = '\n## Optional\n';
  const at = short.indexOf(marker);
  const body = at === -1 ? `${short}\n\n${details.join('\n')}` : `${short.slice(0, at)}\n\n${details.join('\n').trimEnd()}\n${short.slice(at)}`;
  return `${body.trimEnd()}\n`;
}
