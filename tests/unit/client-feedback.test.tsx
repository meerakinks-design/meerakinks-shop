import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ClientFeedbackWall } from '@/components/shop/ClientFeedback';
import { Testimonials } from '@/components/shop/LandingSections';
import { CLIENT_FEEDBACK, type ClientFeedback } from '@/content/retours';
import { LANDING } from '@/content/landing';
import { AVATAR_TONES, avatarTone, formatFeedbackDate, initialsOf, sortFeedback } from '@/lib/shop/feedback';

const screenshots = [1, 2].map((n) => ({ id: `t${n}`, url: `https://res.cloudinary.com/demo/image/upload/v1/boutique/testimonials/c${n}.png`, alt: `Capture ${n}` }));

describe('retours clientes écrits : le contenu (document « Retours clients Meëra Kinks »)', () => {
  it('reprend les dix clientes du document, avec leur date et leur message', () => {
    const byName = Object.fromEntries(CLIENT_FEEDBACK.map((entry) => [entry.name, entry]));
    expect(Object.keys(byName).sort()).toEqual(['Andrea', 'Angela', 'Angelilique', 'Ayou', 'Inès', 'Jusline', 'Miss Doumbia', 'Nellie', 'Noëlle', 'Rakia']);
    expect(CLIENT_FEEDBACK).toHaveLength(10);
    expect(byName['Inès']).toMatchObject({ date: '2026-10-11', dateKind: 'on' });
    expect(byName['Nellie']).toMatchObject({ date: '2026-10-02', dateKind: 'on' });
    expect(byName['Ayou']).toMatchObject({ date: '2026-10-18', dateKind: 'before' });
    expect(byName['Rakia']).toMatchObject({ date: '2026-10-11', dateKind: 'before' });
    expect(byName['Miss Doumbia']).toMatchObject({ date: '2026-11-23', dateKind: 'on' });
    expect(byName['Andrea']).toMatchObject({ date: '2026-11-23', dateKind: 'on' });
    expect(byName['Angelilique']).toMatchObject({ date: '2026-05-27', dateKind: 'on' });
    expect(byName['Noëlle']).toMatchObject({ date: '2026-08-14', dateKind: 'on' });
    expect(byName['Angela']).toMatchObject({ date: '2026-08-04', dateKind: 'on' });
    expect(byName['Jusline']).toMatchObject({ date: '2026-10-09', dateKind: 'latest' });
  });

  it('les messages sont ceux des clientes, mot pour mot, en une ou deux bulles', () => {
    const messages = (name: string) => CLIENT_FEEDBACK.find((entry) => entry.name === name)!.messages;
    expect(messages('Andrea')).toEqual(['En deux semaines seulement, j’ai eu de la longueur et du volume. Merci']);
    expect(messages('Angela')).toEqual(['Merci madame, j’ai bien reçu']);
    expect(messages('Miss Doumbia')).toHaveLength(2);
    expect(messages('Miss Doumbia')[1]).toBe('Mon Élixir pousse même est fini');
    expect(messages('Jusline')).toHaveLength(2);
    expect(messages('Angelilique')[0]).toBe('La chantilly sent super bon');
    expect(messages('Nellie')[0]).toContain('moi-même je comprends pas');
    expect(messages('Ayou')[0]).toContain('ont pris 5 cm en 2 mois');
  });

  it('rien d’inventé ni de personnel : un prénom ou un pseudo, aucune note chiffrée, aucun numéro, aucun e-mail, aucune URL', () => {
    for (const entry of CLIENT_FEEDBACK) {
      expect(entry.name.trim().split(/\s+/).length, entry.name).toBeLessThanOrEqual(2);
      expect(entry.name).not.toMatch(/\d|@/);
      expect(Object.keys(entry).sort()).toEqual(['date', 'dateKind', 'messages', 'name']);
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const message of entry.messages) {
        expect(message.trim().length).toBeGreaterThan(5);
        expect(message).not.toMatch(/@|https?:|www\.|\+?\d{8,}/);
        // Apostrophes typographiques, comme le reste du site (le mot n'est pas modifié).
        expect(message).not.toContain("'");
      }
    }
  });

  it('chaque cliente n’apparaît qu’une fois', () => {
    const keys = CLIENT_FEEDBACK.map((entry) => `${entry.name}|${entry.date}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('retours clientes écrits : date, avatar, tri', () => {
  it('écrit la date comme le document : « 11 oct. 2026 », « Avant le 18 oct. 2026 », « Au plus tard le 9 oct. 2026 »', () => {
    expect(formatFeedbackDate('2026-10-11', 'on')).toBe('11 oct. 2026');
    expect(formatFeedbackDate('2026-10-18', 'before')).toBe('Avant le 18 oct. 2026');
    expect(formatFeedbackDate('2026-10-09', 'latest')).toBe('Au plus tard le 9 oct. 2026');
    expect(formatFeedbackDate('2026-05-27')).toBe('27 mai 2026');
    expect(formatFeedbackDate('2026-08-04')).toBe('4 août 2026');
    expect(formatFeedbackDate('2026-11-23')).toBe('23 nov. 2026');
    expect(() => formatFeedbackDate('11/10/2026')).toThrow();
    expect(() => formatFeedbackDate('2026-13-01')).toThrow();
  });

  it('les initiales de l’avatar : une lettre pour un prénom, deux pour un nom en deux mots', () => {
    expect(initialsOf('Inès')).toBe('I');
    expect(initialsOf('Miss Doumbia')).toBe('MD');
    expect(initialsOf('  noëlle ')).toBe('N');
    expect(initialsOf('Jean Marc Paul')).toBe('JM');
    expect(initialsOf('')).toBe('?');
  });

  it('les couleurs d’avatar sont celles de la charte et deux cartes voisines n’ont jamais la même', () => {
    expect([...AVATAR_TONES].sort()).toEqual(['brown', 'gold', 'orange', 'peach']);
    for (let index = 0; index < 20; index += 1) expect(avatarTone(index)).not.toBe(avatarTone(index + 1));
    expect(avatarTone(-1)).toBe(AVATAR_TONES[AVATAR_TONES.length - 1]);
  });

  it('le tri met le plus récent d’abord et garde l’ordre d’origine à date égale', () => {
    const list = [
      { id: 'a', date: '2026-05-01' },
      { id: 'b', date: '2026-11-23' },
      { id: 'c', date: '2026-11-23' },
      { id: 'd', date: '2026-08-01' },
    ];
    expect(sortFeedback(list).map((item) => item.id)).toEqual(['b', 'c', 'd', 'a']);
    expect(list.map((item) => item.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('retours clientes écrits : l’affichage', () => {
  const html = renderToStaticMarkup(<ClientFeedbackWall items={CLIENT_FEEDBACK} label={LANDING.testimonials.feedbackRegion} />);

  it('une carte par cliente, réparties une à une sur trois pistes : dans chaque piste la plus récente en premier, la plus ancienne en dernier', () => {
    expect(html.match(/class="voice-card"/g)).toHaveLength(10);
    const lanes = html.split('class="voices-lane"').slice(1);
    expect(lanes).toHaveLength(3);
    const names = lanes.map((lane) => [...lane.matchAll(/class="voice-name">([^<]+)</g)].map((match) => match[1]));
    const sorted = sortFeedback(CLIENT_FEEDBACK).map((entry) => entry.name);
    expect(names).toEqual([0, 1, 2].map((start) => sorted.filter((_, index) => index % 3 === start)));
    expect(names[0]![0]).toBe('Miss Doumbia'); // la plus récente ouvre la première piste
    expect(names[0]!.at(-1)).toBe('Angelilique'); // la plus ancienne la ferme
    expect(names.flat()).toHaveLength(10); // aucune carte perdue ni dupliquée
  });

  it('chaque carte montre un avatar décoratif, le prénom, la date lisible (et machine) et le message', () => {
    expect(html.match(/class="voice-avatar"/g)).toHaveLength(10);
    expect(html.match(/class="voice-avatar" data-tone="[a-z]+" aria-hidden="true"/g)).toHaveLength(10);
    expect(html).toContain('<strong class="voice-name">Inès</strong>');
    expect(html).toContain('<time class="voice-date" dateTime="2026-10-11">11 oct. 2026</time>');
    expect(html).toContain('Avant le 18 oct. 2026');
    expect(html).toContain('Au plus tard le 9 oct. 2026');
    expect(html).toContain('>MD<');
    expect(html).toContain('Merci pour l’efficacité de vos produits');
  });

  it('un message envoyé en deux fois donne deux bulles dans la même carte', () => {
    const card = html.split('class="voice-card"').find((part) => part.includes('Jusline'))!;
    expect(card.match(/class="voice-bubble"/g)).toHaveLength(2);
    expect(card).toContain('Madame, votre produit est vraiment bon');
    expect(card).toContain('ton produit est vraiment bon');
  });

  it('la zone défilante est atteignable au clavier et nommée, sans étoiles ni notes', () => {
    expect(html).toMatch(/role="region"[^>]*aria-label="Retours de clientes, par écrit/);
    expect(html).toContain('tabindex="0"');
    expect(html).not.toMatch(/★|☆|étoile|\/ ?5|aria-roledescription/);
  });

  it('une liste vide n’affiche rien', () => {
    expect(renderToStaticMarkup(<ClientFeedbackWall items={[]} label="x" />)).toBe('');
  });

  it('une entrée isolée s’affiche comme les autres', () => {
    const one: ClientFeedback = { name: 'Test', date: '2026-01-05', dateKind: 'on', messages: ['Bonjour'] };
    const single = renderToStaticMarkup(<ClientFeedbackWall items={[one]} label="x" />);
    expect(single).toContain('5 janv. 2026');
    expect(single).toContain('>T<');
  });
});

describe('section Témoignages : retours écrits + captures', () => {
  it('les retours écrits s’affichent sans aucune capture, avec la phrase d’introduction adaptée', () => {
    const html = renderToStaticMarkup(<Testimonials items={[]} />);
    expect(html).toContain(LANDING.testimonials.textWritten);
    expect(html).toContain('class="voice-card"');
    expect(html).not.toContain('testi-subtitle');
    expect(html).not.toContain('aria-roledescription="carrousel"');
  });

  it('avec des captures : les retours écrits d’abord, puis un sous-titre, puis le slide de captures', () => {
    const html = renderToStaticMarkup(<Testimonials items={screenshots} />);
    expect(html.indexOf('class="voices"')).toBeLessThan(html.indexOf('testi-subtitle'));
    expect(html.indexOf('testi-subtitle')).toBeLessThan(html.indexOf('aria-roledescription="carrousel"'));
    expect(html).toContain(LANDING.testimonials.capturesTitle);
    expect(html.match(/class="testi-slide"/g)).toHaveLength(2);
  });

  it('sans retour écrit, la section redevient exactement celle des captures (texte d’origine, pas de sous-titre)', () => {
    const html = renderToStaticMarkup(<Testimonials items={screenshots} feedback={[]} />);
    expect(html).toContain(LANDING.testimonials.text);
    expect(html).not.toContain('class="voices"');
    expect(html).not.toContain('testi-subtitle');
    expect(html.match(/class="testi-slide"/g)).toHaveLength(2);
  });

  it('un seul titre de section, avec le mot « clientes » en ghost', () => {
    const html = renderToStaticMarkup(<Testimonials items={screenshots} />);
    expect(html.match(/id="temoignages-title"/g)).toHaveLength(1);
    expect(html).toContain('id="temoignages"');
  });
});
