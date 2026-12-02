import { Global, Module } from '@nestjs/common';
import { ActivityService } from './activity.service';

/**
 * Global so every feature module can record activity without importing this
 * module; nearly all of them write to the log.
 */
@Global()
@Module({
  providers: [ActivityService],
  exports: [ActivityService],
})
export class ActivityModule {}
