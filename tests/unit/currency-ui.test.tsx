import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FIXED_RATES, formatPrice, ratesFromEurPayload } from '@/lib/currency';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

const { CurrencyContext, CurrencyProvider } = await import('@/components/shop/CurrencyProvider');
const { CurrencyNote, OldPrice, Price } = await import('@/components/shop/Price');
const { CurrencyProposalCard } = await import('@/components/shop/CurrencyBanner');
const { CurrencySelect } = await import('@/components/shop/CurrencySelect');
const { FichePrice } = await import('@/components/shop/FichePrice');
const { OrderTotals } = await import('@/components/shop/OrderSummary');

const flat = (text: string) => text.replace(/[  ]/g, ' ');
const rates = ratesFromEurPayload({ result: 'success', rates: { USD: 1.2, MAD: 10.9 } });

type Value = React.ContextType<typeof CurrencyContext>;
const inCurrency = (currency: Value['currency'], node: React.ReactNode, overrides: Partial<Value> = {}) => {
  const value: Value = {
    currency,
    rates,
    proposal: null,
    unavailable: false,
    format: (amount) => formatPrice(amount, currency, rates),
    choose: async () => true,
    acceptProposal: async () => undefined,
    declineProposal: () => undefined,
    remembered: true,
    rememberChoice: () => undefined,
    ...overrides,
  };
  return renderToStaticMarkup(<CurrencyContext.Provider value={value}>{node}</CurrencyContext.Provider>);
};

describe('prix affichés', () => {
  it('par défaut, et dans le HTML rendu par le serveur : FCFA (les pages restent statiques et identiques pour tous)', () => {
    expect(flat(renderToStaticMarkup(<Price amount={8000} />))).toBe('8 000 FCFA');
    expect(flat(renderToStaticMarkup(<CurrencyProvider><Price amount={8000} /></CurrencyProvider>))).toBe('8 000 FCFA');
    expect(flat(renderToStaticMarkup(<OldPrice amount={9500} />))).toBe('<s aria-label="Ancien prix 9 500 FCFA">9 500 FCFA</s>');
  });

  it('devise choisie : le prix, l’ancien prix et la fiche suivent, dans la même devise', () => {
    expect(flat(inCurrency('EUR', <Price amount={8000} />))).toBe('12,20 €');
    expect(flat(inCurrency('EUR', <OldPrice amount={9500} />))).toBe('<s aria-label="Ancien prix 14,48 €">14,48 €</s>');
    const fiche = flat(inCurrency('EUR', <FichePrice price={9500} salePrice={8000} />));
    expect(fiche).toContain('12,20 €');
    expect(fiche).toContain('14,48 €');
    expect(fiche).not.toContain('FCFA');
  });

  it('taux du marché : « ≈ » devant le montant', () => {
    expect(flat(inCurrency('USD', <Price amount={8000} />))).toBe('≈ 14,64 $US');
  });
});

describe('rappel « le paiement se fait en FCFA »', () => {
  it('rien en FCFA', () => {
    expect(renderToStaticMarkup(<CurrencyNote variant="cart" totalFcfa={8000} />)).toBe('');
    expect(renderToStaticMarkup(<OrderTotals subtotal={8000} deliveryFee={1500} total={9500} upfrontAmount={2000} zoneType="ABIDJAN" />)).not.toContain('currency-note');
  });

  it('panier : prix dans la devise choisie et total à payer en FCFA', () => {
    const html = flat(inCurrency('EUR', <CurrencyNote variant="cart" totalFcfa={8000} />));
    expect(html).toContain('role="note"');
    expect(html).toContain('Prix affichés en euros (€), à titre indicatif.');
    expect(html).toContain('Le paiement se fait en FCFA : 8 000 FCFA.');
  });

  it('commande : les montants restent en FCFA, avec le repère dans la devise choisie', () => {
    const html = flat(inCurrency('EUR', <OrderTotals subtotal={8000} deliveryFee={1500} total={9500} upfrontAmount={2000} zoneType="ABIDJAN" />));
    expect(html).toContain('9 500 FCFA');
    expect(html).toContain('Le paiement se fait en FCFA. Pour repère : 14,48 €.');
  });
});

describe('carte de proposition (même modèle que la bannière des cookies)', () => {
  const card = (currency: 'EUR' | 'MAD' | 'USD', from: string) =>
    renderToStaticMarkup(<CurrencyProposalCard currency={currency} from={from} onAccept={() => undefined} onDecline={() => undefined} />);

  it('France : propose les euros ; deux boutons exactement de même poids ; le paiement reste en FCFA', () => {
    const html = flat(card('EUR', 'la France'));
    expect(html).toContain('class="cookie-banner currency-banner"');
    expect(html).toContain('Vous visitez le site depuis la France. Souhaitez-vous voir les prix en euros (€) ?');
    expect(html).toContain('Le paiement se fait toujours en FCFA');
    const buttons = [...html.matchAll(/<button type="button" class="([^"]*)">([^<]*)<\/button>/g)];
    expect(buttons.map((match) => match[2])).toEqual(['Voir en euros (€)', 'Rester en FCFA']);
    expect(buttons[0]?.[1]).toBe(buttons[1]?.[1]);
    expect(html).not.toContain('ExchangeRate-API'); // euro = parité fixe : aucune source de taux
  });

  it('Maroc : dirhams, avec la source des taux du marché', () => {
    const html = flat(card('MAD', 'le Maroc'));
    expect(html).toContain('depuis le Maroc');
    expect(html).toContain('prix en dirhams marocains (MAD)');
    expect(html).toContain('Voir en dirhams marocains (MAD)');
    expect(html).toContain('href="https://www.exchangerate-api.com"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('États-Unis : dollars', () => {
    expect(flat(card('USD', 'les États-Unis'))).toContain('depuis les États-Unis');
  });
});

describe('sélecteur de devise', () => {
  it('liste le FCFA, l’euro, le dirham et le dollar ; la devise active est sélectionnée', () => {
    const html = inCurrency('EUR', <CurrencySelect />);
    expect(html).toContain('class="menu-lang menu-currency"');
    expect(html).toContain('<span>Devise</span>');
    for (const name of ['FCFA', 'Euro (€)', 'Dirham marocain (MAD)', 'Dollar américain ($)', 'Dollar canadien (CA$)']) expect(html).toContain(`>${name}</option>`);
    expect(html).toMatch(/<option value="EUR" selected="">/);
  });

  it('taux indisponible : le message le dit', () => {
    expect(inCurrency('XOF', <CurrencySelect />, { unavailable: true })).toContain('les prix restent en FCFA');
    expect(inCurrency('XOF', <CurrencySelect />)).not.toContain('role="status"');
  });

  it('un seul jeu de taux fixes par défaut : FCFA et euro', () => {
    expect(Object.keys(FIXED_RATES.perFcfa).sort()).toEqual(['EUR', 'XOF']);
  });
});

describe('devise et préférences (lot 3) : la devise n’est gardée que si les préférences sont activées', () => {
  it('préférences non activées et devise ≠ FCFA : une phrase le dit, avec UN bouton pour les activer', () => {
    const html = inCurrency('EUR', <CurrencySelect />, { remembered: false });
    expect(html).toContain('Ce choix vaut pour cette visite seulement');
    expect(html).toContain('activez les préférences');
    expect(html).toMatch(/<button type="button" class="link-button">Activer les préférences<\/button>/);
    expect(html).toContain('role="status"');
  });

  it('préférences activées : aucune phrase ni bouton en plus', () => {
    const html = inCurrency('EUR', <CurrencySelect />, { remembered: true });
    expect(html).not.toContain('visite seulement');
    expect(html).not.toContain('Activer les préférences');
  });

  it('en FCFA (la devise de paiement), il n’y a rien à retenir : aucune phrase', () => {
    expect(inCurrency('XOF', <CurrencySelect />, { remembered: false })).not.toContain('visite seulement');
  });

  it('la page « Gérer mes cookies » dit aussi que le choix vaut pour la visite quand les préférences ne sont pas activées', async () => {
    const { currencyChoiceStatus } = await import('@/content/devises');
    expect(currencyChoiceStatus('EUR', false)).toContain('cette visite seulement');
    expect(currencyChoiceStatus('EUR', true)).not.toContain('visite seulement');
    expect(currencyChoiceStatus('EUR')).not.toContain('visite seulement'); // par défaut : comportement d'avant
    expect(currencyChoiceStatus('XOF', false)).toBe('Les prix sont affichés en FCFA, la devise de paiement.');
  });
});
