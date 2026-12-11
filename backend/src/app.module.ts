import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { EventsModule } from './events/events.module';
import { EventTypesModule } from './event-types/event-types.module';
import { RegistrationsModule } from './registrations/registrations.module';
import { ExceptionsModule } from './exceptions/exceptions.module';
import { AdminModule } from './admin/admin.module';
import { EmailModule } from './email/email.module';
import { SeedModule } from './seed/seed.module';
import { TeamsModule } from './teams/teams.module';
import { CreditsModule } from './credits/credits.module';
import { OnlineModule } from './online/online.module';
import { Admin } from './entities/admin.entity';
import { Event } from './entities/event.entity';
import { EventType } from './entities/event-type.entity';
import { Attendee } from './entities/attendee.entity';
import { Registration } from './entities/registration.entity';
import { ExceptionRequest } from './entities/exception-request.entity';
import { RoleCategory } from './entities/role-category.entity';
import { TeamFormationConfig } from './entities/team-formation-config.entity';
import { Team } from './entities/team.entity';
import { TeamMember } from './entities/team-member.entity';
import { AssessmentResponse } from './entities/assessment-response.entity';
import { ActivityLog } from './entities/activity-log.entity';
import { ActivityModule } from './activity/activity.module';
import { QrActionsModule } from './qr-actions/qr-actions.module';
import { ProfilesModule } from './profiles/profiles.module';
import { MeModule } from './me/me.module';
import { AccessModule } from './access/access.module';
import { EventDayModule } from './event-day/event-day.module';
import { HiringModule } from './hiring/hiring.module';
import { PitchGuestsModule } from './pitch-guests/pitch-guests.module';
import { QrAction } from './entities/qr-action.entity';
import { CreditRedemption } from './entities/credit-redemption.entity';
import { EmailTemplate } from './entities/email-template.entity';
import { EmailSetting } from './entities/email-setting.entity';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([
      { name: 'default', ttl: 60000, limit: 100 },
    ]),
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: process.env.DATABASE_URL,
      host: process.env.DATABASE_URL ? undefined : (process.env.DB_HOST || 'localhost'),
      port: process.env.DATABASE_URL ? undefined : Number(process.env.DB_PORT || 5432),
      username: process.env.DATABASE_URL ? undefined : (process.env.DB_USER || 'postgres'),
      password: process.env.DATABASE_URL ? undefined : (process.env.DB_PASSWORD || 'admin'),
      database: process.env.DATABASE_URL ? undefined : (process.env.DB_NAME || 'gdg_bwai'),
      entities: [
        Admin,
        Event,
        EventType,
        Attendee,
        Registration,
        ExceptionRequest,
        RoleCategory,
        TeamFormationConfig,
        Team,
        TeamMember,
        CreditRedemption,
        EmailTemplate,
        EmailSetting,
        AssessmentResponse,
        ActivityLog,
        QrAction,
      ],
      migrations: [__dirname + '/migrations/*{.ts,.js}'],
      migrationsRun: true,
      synchronize: false,
      ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false,
    }),
    AuthModule,
    EventsModule,
    EventTypesModule,
    RegistrationsModule,
    ExceptionsModule,
    AdminModule,
    EmailModule,
    SeedModule,
    TeamsModule,
    CreditsModule,
    OnlineModule,
    ActivityModule,
    QrActionsModule,
    ProfilesModule,
    MeModule,
    AccessModule,
    EventDayModule,
    HiringModule,
    PitchGuestsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
