import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header = String(req.headers?.authorization ?? '');
    if (!header.startsWith('Bearer ')) {
      throw new UnauthorizedException('Autenticación requerida.');
    }
    const token = header.slice('Bearer '.length).trim();
    req.user = await this.authService.verifyToken(token);
    return true;
  }
}
