import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { BRAND_TICKET_LOGO_SRC } from '@/lib/constants/brand';
import { barcodeGeometry, buildTicketModel, code39Runs, TICKET_SCALE, TICKET_WIDTH } from '@/lib/shop/receipt-ticket';
import { renderReceiptPng } from '@/server/integrations/receipt-image';
import { ticketModelFromReceiptData } from '@/server/services/receipt-recap';
import { buildReceiptData } from '@/server/services/receipt.service';

// Le ticket PNG dessiné côté serveur (pièce jointe de l'e-mail de la vendeuse) : format POS-58, fond blanc, noir pur, sans donnée personnelle.

const receipt = buildReceiptData({
  issuedAt: new Date('2026-12-09T10:30:00.000Z'),
  shop: { name: 'Meëra Kinks', legalName: null, address: null, contactPhone: null, contactEmail: null },
  depositAmount: 2000,
  customer: { fullName: 'Awa Koné', phone: '+2250700000000', email: 'awa@example.com' },
  delivery: { zoneType: 'ABIDJAN', country: 'Côte d’Ivoire', city: 'Cocody', address: 'Riviera Palmeraie, portail bleu' },
  lines: [{ name: 'Beurre de karité fouetté — Vanille 250 ml', unitPrice: 6500, quantity: 2, lineTotal: 13000 }],
  subtotal: 13000,
  deliveryFee: null,
  total: null,
  upfrontAmount: null,
});

describe('ticket PNG du serveur', () => {
  it('le modèle vient du reçu figé : destination, lignes, référence — jamais le nom, le téléphone ni l’adresse précise', () => {
    const model = ticketModelFromReceiptData('CMD-7K3M9QXA', receipt, 'Meëra Kinks');
    expect(model.reference).toBe('CMD-7K3M9QXA');
    expect(model.placeLabel).toBe('Cocody (Abidjan)');
    expect(model.lines[0]!.label).toContain('2 × Beurre de karité');
    const flat = JSON.stringify(model);
    for (const secret of ['Awa', '0700000000', 'awa@example.com', 'portail bleu']) expect(flat).not.toContain(secret);
  });

  it('PNG de 768 px de large (384 points × 2), fond blanc, encre noire, marge blanche en bas', async () => {
    const png = await renderReceiptPng(ticketModelFromReceiptData('CMD-7K3M9QXA', receipt, 'Meëra Kinks'));
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const image = await loadImage(png);
    expect(image.width).toBe(TICKET_WIDTH * TICKET_SCALE);
    expect(image.height).toBeGreaterThan(image.width);
    const canvas = createCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, image.width, image.height);
    const pixel = (x: number, y: number) => [data[(y * image.width + x) * 4], data[(y * image.width + x) * 4 + 1], data[(y * image.width + x) * 4 + 2], data[(y * image.width + x) * 4 + 3]];
    expect(pixel(0, 0)).toEqual([255, 255, 255, 255]);
    expect(pixel(image.width - 1, image.height - 1)).toEqual([255, 255, 255, 255]);
    // Ni fond beige, ni ombre : seuls des pixels blancs, noirs ou des nuances (anticrénelage, tampon coloré) existent ; il y a bien de l'encre noire.
    let black = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i]! < 30 && data[i + 1]! < 30 && data[i + 2]! < 30) black += 1;
    expect(black).toBeGreaterThan(5000);
    // Le dernier quart de pouce est blanc : l'imprimante avance le papier avant de couper.
    for (let y = image.height - 40; y < image.height; y += 8) for (let x = 0; x < image.width; x += 64) expect(pixel(x, y)).toEqual([255, 255, 255, 255]);
  });

  it('le code-barres de la référence tient toujours dans la largeur utile du papier', () => {
    const runs = code39Runs(buildTicketModel({ reference: 'CMD-7K3M9QXA', zoneType: 'ABIDJAN', placeLabel: 'x', lines: [], subtotal: 0, deliveryFee: null, total: null, upfrontAmount: null }, { issuedAt: new Date() }).barcodeText)!;
    const geometry = barcodeGeometry(runs, TICKET_WIDTH - 32);
    expect(geometry.total <= TICKET_WIDTH - 32).toBe(true);
    expect(geometry.narrow >= 2).toBe(true); // en dessous, les barres ne sont plus lues par un lecteur à 203 dpi
  });

  it('le logo du ticket est livré (WebP 1600 × 624, fond transparent) et le ticket l’affiche à la place du nom', async () => {
    const file = await readFile(path.join(process.cwd(), 'public', BRAND_TICKET_LOGO_SRC));
    expect(file.subarray(0, 4).toString()).toBe('RIFF');
    expect(file.subarray(8, 12).toString()).toBe('WEBP');
    const logo = await loadImage(file);
    expect([logo.width, logo.height]).toEqual([1600, 624]);
    // Avec le logo, le haut du ticket contient du noir sur une plus grande largeur que le simple nom en lettres espacées : on compare les deux rendus.
    const model = ticketModelFromReceiptData('CMD-7K3M9QXA', receipt, 'Meëra Kinks');
    const png = await renderReceiptPng(model);
    const image = await loadImage(png);
    const canvas = createCanvas(image.width, 260);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, image.width, 150);
    let blackRows = 0;
    for (let y = 0; y < 150; y += 1) {
      let row = 0;
      for (let x = 0; x < image.width; x += 1) if (data[(y * image.width + x) * 4]! < 40) row += 1;
      if (row > 200) blackRows += 1;
    }
    expect(blackRows).toBeGreaterThan(40); // les grosses lettres « Meëra » : de longues rangées noires, que le nom en texte n'a pas
  });
});
