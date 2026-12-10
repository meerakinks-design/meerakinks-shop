import { describe, expect, it } from 'vitest';
import { BackupDecryptError, BackupKeyError, decryptBackup, encryptBackup, generateBackupKey, isBackupFile, parseBackupKey } from '@/lib/backup/crypto';
import { BACKUP_MAGIC } from '@/lib/constants/backup';

const key = () => parseBackupKey(generateBackupKey());

describe('chiffrement des sauvegardes (AES-256-GCM)', () => {
  it('aller-retour : ce qui est chiffré se déchiffre à l’identique, et le clair n’apparaît pas dans le fichier', () => {
    const plain = Buffer.from('Aïcha Koné · +2250700000000 · commande CMD-123');
    const k = key();
    const file = encryptBackup(plain, k);
    expect(file.subarray(0, BACKUP_MAGIC.length).toString()).toBe(BACKUP_MAGIC);
    expect(file.includes(Buffer.from('Aïcha'))).toBe(false);
    expect(file.includes(Buffer.from('+2250700000000'))).toBe(false);
    expect(decryptBackup(file, k).equals(plain)).toBe(true);
    expect(isBackupFile(file)).toBe(true);
  });

  it('deux chiffrements du même contenu donnent des fichiers différents (IV aléatoire)', () => {
    const k = key();
    const plain = Buffer.from('même contenu');
    expect(encryptBackup(plain, k).equals(encryptBackup(plain, k))).toBe(false);
  });

  it('refuse une mauvaise clé, un fichier modifié, un en-tête modifié et un fichier tronqué', () => {
    const k = key();
    const file = encryptBackup(Buffer.from('données'), k);
    expect(() => decryptBackup(file, key())).toThrow(BackupDecryptError);
    const flipped = Buffer.from(file);
    flipped[flipped.length - 1] = (flipped[flipped.length - 1] ?? 0) ^ 1;
    expect(() => decryptBackup(flipped, k)).toThrow(BackupDecryptError);
    const badMagic = Buffer.from(file);
    badMagic[0] = 0x58;
    expect(() => decryptBackup(badMagic, k)).toThrow(BackupDecryptError);
    expect(() => decryptBackup(file.subarray(0, 20), k)).toThrow(BackupDecryptError);
    expect(() => decryptBackup(Buffer.from('pas une sauvegarde du tout, juste du texte quelconque'), k)).toThrow(BackupDecryptError);
  });

  it('la clé doit faire 32 octets en base64 ; les messages ne citent jamais la valeur', () => {
    expect(() => parseBackupKey(undefined)).toThrow(BackupKeyError);
    expect(() => parseBackupKey('   ')).toThrow(/absente/);
    let message = '';
    try {
      parseBackupKey('valeur-secrete-trop-courte');
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('32 octets');
    expect(message).not.toContain('valeur-secrete');
    expect(parseBackupKey(generateBackupKey()).length).toBe(32);
    expect(generateBackupKey()).not.toBe(generateBackupKey());
  });
});
