import bcrypt from 'bcryptjs';
import type { IPasswordHasher } from '../../shared/security/password-hasher.interface.js';

const BCRYPT_ROUNDS = 12;

export class BcryptPasswordHasher implements IPasswordHasher {
  public async hash(plainText: string): Promise<string> {
    return bcrypt.hash(plainText, BCRYPT_ROUNDS);
  }

  public async verify(plainText: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plainText, hash);
  }
}

