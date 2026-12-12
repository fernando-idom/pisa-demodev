import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { LoginRequestSchema } from '@pisa/shared';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  isSecureRequest,
} from './auth-cookie.util';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { LoginRateLimiter } from './login-rate-limiter';

@Controller('api/v1/auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly authService: AuthService,
    @Inject(LoginRateLimiter) private readonly rateLimiter: LoginRateLimiter,
  ) {}

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = LoginRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Credenciales inválidas.');
    }

    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    this.rateLimiter.assertAllowed(clientIp, parsed.data.username);

    try {
      const result = await this.authService.login(parsed.data.username, parsed.data.password);
      this.rateLimiter.recordSuccess(clientIp, parsed.data.username);
      res.setHeader('Set-Cookie', buildSessionCookie(result.accessToken, isSecureRequest(req)));
      return result;
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        this.rateLimiter.recordFailure(clientIp, parsed.data.username);
      }
      throw err;
    }
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Set-Cookie', buildClearSessionCookie(isSecureRequest(req)));
    return { ok: true };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() req: { user: { id: string; username: string; name: string } }) {
    return req.user;
  }
}
