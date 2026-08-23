import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { getEnv } from '../../config/env';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RateLimitService } from './rate-limit.service';

@Module({
  imports: [
    JwtModule.register({
      secret: getEnv().JWT_ACCESS_SECRET,
      signOptions: { expiresIn: getEnv().JWT_ACCESS_TTL_SECONDS },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, RateLimitService],
  exports: [RateLimitService, JwtModule],
})
export class AuthModule {}
