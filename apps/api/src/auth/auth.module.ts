import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { LoginRateLimiter } from './login-rate-limiter';

@Global()
@Module({
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, LoginRateLimiter],
  exports: [AuthService, JwtAuthGuard, LoginRateLimiter],
})
export class AuthModule {}
