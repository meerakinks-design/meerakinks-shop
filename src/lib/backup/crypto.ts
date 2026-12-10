import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { BACKUP_MAGIC } from '@/lib/constants/backup';

// Chiffrement des sauvegardes : AES-256-GCM (confidentialité ET détection de toute modification du fichier).
// Disposition du fichier : MAGIC (5 octets) | IV (12) | étiquette d'authentification (16) | données chiffrées.
// Le MAGIC est aussi passé comme « données associées » : un fichier dont l'en-tête a été changé est refusé.
// La clé (32 octets en base64) vit dans BACKUP_ENCRYPTION_KEY ET dans le gestionnaire de mots de passe : sans elle, aucune sauvegarde ne se lit.

const MAGIC = Buffer.from(BACKUP_MAGIC, 'utf8');
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;
const ALGORITHM = 'aes-256-gcm';

export class BackupKeyError extends Error {}
export class BackupDecryptError extends Error {}

/** Nouvelle clé aléatoire, en base64 (à ranger dans le gestionnaire de mots de passe ET dans Vercel). */
export function generateBackupKey(): string {
  return randomBytes(KEY_LENGTH).toString('base64');
}

/** Lit la clé. Les messages ne citent jamais la valeur. */
export function parseBackupKey(value: string | undefined | null): Buffer {
  const trimmed = (value ?? '').trim();
  if (!trimmed) throw new BackupKeyError('BACKUP_ENCRYPTION_KEY est absente.');
  const key = Buffer.from(trimmed, 'base64');
  if (key.length !== KEY_LENGTH) throw new BackupKeyError(`BACKUP_ENCRYPTION_KEY doit faire ${KEY_LENGTH} octets en base64 (celle fournie en fait ${key.length}).`);
  return key;
}

export function encryptBackup(plain: Buffer, key: Buffer): Buffer {
  if (key.length !== KEY_LENGTH) throw new BackupKeyError('Clé de chiffrement invalide.');
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(MAGIC);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), encrypted]);
}

export function isBackupFile(file: Buffer): boolean {
  return file.length >= MAGIC.length + IV_LENGTH + TAG_LENGTH && file.subarray(0, MAGIC.length).equals(MAGIC);
}

/** Refuse (BackupDecryptError) un fichier qui n'est pas une sauvegarde, une mauvaise clé ou un fichier altéré. */
export function decryptBackup(file: Buffer, key: Buffer): Buffer {
  if (key.length !== KEY_LENGTH) throw new BackupKeyError('Clé de chiffrement invalide.');
  if (!isBackupFile(file)) throw new BackupDecryptError('Ce fichier n’est pas une sauvegarde Meëra Kinks (ou sa version de chiffrement est inconnue).');
  const iv = file.subarray(MAGIC.length, MAGIC.length + IV_LENGTH);
  const tag = file.subarray(MAGIC.length + IV_LENGTH, MAGIC.length + IV_LENGTH + TAG_LENGTH);
  const encrypted = file.subarray(MAGIC.length + IV_LENGTH + TAG_LENGTH);
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAAD(MAGIC);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
  } catch {
    throw new BackupDecryptError('Déchiffrement impossible : mauvaise clé, ou fichier modifié ou incomplet.');
  }
}
