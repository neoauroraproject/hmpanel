import { Body, Controller, Get, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { Roles, RolesGuard } from '../common/roles.guard';
import type { AuthRequest } from '../common/auth-request';
import { RefundRequestsService } from './refund-requests.service';

/** Main admin: approve / reject traffic refunds from deleted near-expiry clients. */
@ApiTags('Traffic')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('SUPER_ADMIN')
@Controller('traffic/refund-requests')
export class RefundRequestsController {
  constructor(private readonly requests: RefundRequestsService) {}

  @Get()
  list(@Query('status') status?: string, @Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.requests.list(status || 'PENDING', Number(page) || 1, Number(pageSize) || 20);
  }

  @Get('count')
  count() {
    return this.requests.pendingCount();
  }

  @Get('settings')
  settings() {
    return this.requests.getSettings();
  }

  @Put('settings')
  updateSettings(@Body() body: Record<string, unknown>) {
    return this.requests.updateSettings(body);
  }

  @Post(':id/approve')
  approve(@Req() req: AuthRequest, @Param('id') id: string, @Body() body: { note?: string }) {
    return this.requests.decide(id, req.user.id, true, body?.note);
  }

  @Post(':id/reject')
  reject(@Req() req: AuthRequest, @Param('id') id: string, @Body() body: { note?: string }) {
    return this.requests.decide(id, req.user.id, false, body?.note);
  }
}
