import { Body, Controller, Get, Put, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { Roles, RolesGuard } from '../common/roles.guard';
import type { AuthRequest } from '../common/auth-request';
import { AutoCleanupService } from './auto-cleanup.service';

@ApiTags('Clients')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('SUPER_ADMIN')
@Controller('cleanup/auto')
export class AutoCleanupController {
  constructor(private readonly auto: AutoCleanupService) {}

  @Get()
  get() {
    return this.auto.get();
  }

  @Put()
  update(
    @Req() req: AuthRequest,
    @Body() body: { enabled?: boolean; daysAfterExpiry?: number; confirm?: string },
  ) {
    return this.auto.update(req.user.id, body || {});
  }
}
