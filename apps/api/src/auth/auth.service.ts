import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { SignJWT, jwtVerify } from 'jose';
import type { AuthUser, LoginResponse } from '@pisa/shared';
import { DataStoreService } from '../db/datastore.service';
import { verifyPassword } from './password.util';

@Injectable()
export class AuthService {
  private readonly secret: Uint8Array;

  constructor(@Inject(DataStoreService) private readonly db: DataStoreService) {
    const rawSecret = process.env.JWT_SECRET;
    if (!rawSecret || rawSecret.trim().length < 32) {
      throw new Error('JWT_SECRET must be set and contain at least 32 characters.');
    }
    this.secret = new TextEncoder().encode(rawSecret);
  }

  async login(username: string, password: string): Promise<LoginResponse> {
    const user = await this.db.findUserByUsername(username.trim());
    if (!user || !user.active || !verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException('Usuario o contraseña incorrectos.');
    }

    const accessToken = await new SignJWT({ username: user.username, name: user.name })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime('12h')
      .sign(this.secret);

    return {
      accessToken,
      user: { id: user.id, username: user.username, name: user.name },
    };
  }

  async verifyToken(token: string): Promise<AuthUser> {
    let sub: string | undefined;
    try {
      const { payload } = await jwtVerify(token, this.secret, { algorithms: ['HS256'] });
      sub = payload.sub;
    } catch {
      throw new UnauthorizedException('Sesión expirada o inválida.');
    }
    if (!sub) throw new UnauthorizedException('Token inválido.');
    const user = await this.db.findUserById(sub);
    if (!user || !user.active) throw new UnauthorizedException('Usuario inactivo.');
    return { id: user.id, username: user.username, name: user.name };
  }
}
