import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { readSessionCookie } from './auth-cookie.util';
import { AuthService } from './auth.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header = String(req.headers?.authorization ?? '');
    const bearerToken = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
    const token = bearerToken || readSessionCookie(req.headers?.cookie);
    if (!token) {
      throw new UnauthorizedException('Autenticación requerida.');
    }
    req.user = await this.authService.verifyToken(token);
    return true;
  }
}
