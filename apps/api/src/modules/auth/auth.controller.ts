import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { loginSchema, refreshSchema } from './auth.schemas';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) dto: { email: string; password: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const meta = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };
    const result = await this.authService.login(dto, meta);
    res.cookie(this.authService.refreshTokenCookieName, result.refreshToken, this.authService.cookieOptions());
    return { accessToken: result.accessToken, user: result.user };
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodValidationPipe(refreshSchema)) body: { refreshToken?: string },
  ) {
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies;
    const refreshToken = body.refreshToken ?? cookies?.[this.authService.refreshTokenCookieName];
    const meta = { ip: req.ip, userAgent: req.headers['user-agent'] };

    const result = await this.authService.refresh(refreshToken, meta);
    res.cookie(this.authService.refreshTokenCookieName, result.refreshToken, this.authService.cookieOptions());
    return { accessToken: result.accessToken };
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentUser() user: { sessionId?: string }, @Res({ passthrough: true }) res: Response) {
    await this.authService.logout(user?.sessionId);
    res.clearCookie(this.authService.refreshTokenCookieName, { path: '/api/auth' });
    return undefined;
  }

  @Get('me')
  async me(@CurrentUser() user: { sub: string }) {
    return this.authService.me(user.sub);
  }
}
