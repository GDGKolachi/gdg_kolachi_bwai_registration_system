import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { QrActionsController } from './qr-actions.controller';
import { QrActionsService } from './qr-actions.service';

@Module({
  imports: [AdminModule],
  controllers: [QrActionsController],
  providers: [QrActionsService],
  exports: [QrActionsService],
})
export class QrActionsModule {}
