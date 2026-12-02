import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { QrActionsModule } from '../qr-actions/qr-actions.module';
import { EventDayModule } from '../event-day/event-day.module';
import { MeAdminController, MePublicController } from './me.controller';
import { MeService } from './me.service';

@Module({
  imports: [EmailModule, QrActionsModule, EventDayModule],
  controllers: [MePublicController, MeAdminController],
  providers: [MeService],
})
export class MeModule {}
