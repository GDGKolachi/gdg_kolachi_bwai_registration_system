/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument -- raw SQL rows and untyped request bodies */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Can } from '../auth/decorators/can.decorator';
import { CreditsService } from './credits.service';
import { SendBulkDto } from './dto';

@Controller('admin/credits')
@UseGuards(JwtAuthGuard, RolesGuard)
@Can('credits.manage')
export class CreditsAdminController {
  constructor(private readonly credits: CreditsService) {}

  @Can('checkin.scan', 'credits.manage')
  @Get('events/:eventId/summary')
  summary(@Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.credits.summary(eventId);
  }

  @Can('checkin.scan', 'credits.manage')
  @Get('events/:eventId/follow-up')
  followUp(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Query('filter') filter?: string,
  ) {
    return this.credits.followUp(eventId, filter);
  }

  @Can('checkin.scan', 'credits.manage')
  @Get('events/:eventId/resend-qr')
  resendQr(@Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.credits.resendQr(eventId);
  }

  @Can('checkin.scan', 'credits.manage')
  @Get('registrations/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.credits.getForRegistration(id);
  }

  @Can('checkin.scan', 'credits.manage')
  @Post('registrations/:id/send')
  @HttpCode(200)
  send(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.credits.send(id, req.user.id);
  }

  @Can('checkin.scan', 'credits.manage')
  @Get('registrations/:id/qr')
  qr(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.credits.qr(id, req.user.id);
  }

  @Can('checkin.scan', 'credits.manage')
  @Post('registrations/:id/confirm')
  @HttpCode(200)
  confirm(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.credits.confirm(id, req.user.id);
  }

  @Can('credits.manage')
  @Delete('registrations/:id/confirm')
  unconfirm(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.credits.unconfirm(id, req.user?.id);
  }

  @Can('credits.manage')
  @Post('send-bulk')
  @HttpCode(200)
  sendBulk(@Body() dto: SendBulkDto, @Req() req: any) {
    return this.credits.sendBulk(
      dto.event_id,
      dto.registration_ids,
      req.user.id,
    );
  }
}
