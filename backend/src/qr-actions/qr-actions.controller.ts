/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment -- untyped request user */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  CHECKIN_ROLES,
  ORGANIZER_ROLES,
} from '../common/enums/admin-role.enum';
import { QrActionsService } from './qr-actions.service';
import {
  CreateQrActionDto,
  ScanQrActionDto,
  SetQrActionStateDto,
  UpdateQrActionDto,
  VoidScanDto,
} from './dto';

/**
 * Organizers configure actions; every check-in role can list the active ones
 * and scan. Whether a given role may scan a given action is a rule on the
 * action itself, checked by the engine.
 */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...ORGANIZER_ROLES)
export class QrActionsController {
  constructor(private readonly actions: QrActionsService) {}

  @Roles(...CHECKIN_ROLES)
  @Get('qr-actions/active')
  listActive() {
    return this.actions.listActive();
  }

  @Roles(...CHECKIN_ROLES)
  @Get('events/:eventId/qr-actions')
  list(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Query('state') state: string | undefined,
    @Req() req: any,
  ) {
    const onlyActive =
      state === 'active' || !QrActionsService.canManage(req.user?.role);
    return this.actions.listForEvent(eventId, onlyActive);
  }

  @Post('events/:eventId/qr-actions')
  create(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: CreateQrActionDto,
    @Req() req: any,
  ) {
    return this.actions.create(eventId, dto, req.user?.id ?? null);
  }

  @Get('qr-actions/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.actions.get(id);
  }

  @Get('qr-actions/:id/scans')
  scans(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('limit') limit?: string,
  ) {
    return this.actions.scans(id, limit ? parseInt(limit, 10) || 50 : 50);
  }

  @Patch('qr-actions/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateQrActionDto,
    @Req() req: any,
  ) {
    return this.actions.update(id, dto, req.user?.id ?? null);
  }

  @Post('qr-actions/:id/state')
  @HttpCode(200)
  setState(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetQrActionStateDto,
    @Req() req: any,
  ) {
    return this.actions.setState(id, dto.state, req.user?.id ?? null);
  }

  @Delete('qr-actions/:id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.actions.remove(id);
  }

  @Roles(...CHECKIN_ROLES)
  @Post('qr-actions/:id/scan')
  @HttpCode(200)
  scan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ScanQrActionDto,
    @Req() req: any,
  ) {
    return this.actions.scan(
      id,
      dto.qr_data,
      { id: req.user.id, role: req.user.role },
      dto.client_scan_id,
    );
  }

  @Post('qr-actions/scans/:entryId/void')
  @HttpCode(200)
  voidScan(
    @Param('entryId', ParseUUIDPipe) entryId: string,
    @Body() dto: VoidScanDto,
    @Req() req: any,
  ) {
    return this.actions.voidScan(entryId, dto.reason, req.user.id);
  }
}
