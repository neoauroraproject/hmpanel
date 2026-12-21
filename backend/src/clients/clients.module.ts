import { Module, forwardRef } from '@nestjs/common';
import { ClientsService } from './clients.service';
import { ClientsController } from './clients.controller';
import { RefundRequestsController } from './refund-requests.controller';
import { RefundRequestsService } from './refund-requests.service';
import { AutoCleanupController } from './auto-cleanup.controller';
import { AutoCleanupService } from './auto-cleanup.service';
import { PanelsModule } from '../panels/panels.module';
import { StatsModule } from '../stats/stats.module';
import { TrafficModule } from '../traffic/traffic.module';
import { RedisLockService } from '../common/utils/redis-lock.service';
import { ClientOutputService } from './output/client-output.service';
import { OutputCacheService } from './output/output-cache.service';

@Module({
  imports: [
    forwardRef(() => PanelsModule),
    forwardRef(() => StatsModule),
    TrafficModule,
  ],
  controllers: [ClientsController, RefundRequestsController, AutoCleanupController],
  providers: [
    ClientsService,
    RedisLockService,
    ClientOutputService,
    OutputCacheService,
    RefundRequestsService,
    AutoCleanupService,
  ],
  exports: [ClientsService, ClientOutputService, RefundRequestsService],
})
export class ClientsModule {}
