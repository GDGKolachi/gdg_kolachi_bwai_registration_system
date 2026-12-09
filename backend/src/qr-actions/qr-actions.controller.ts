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
import { Can } from '../auth/decorators/can.decorator';
import { QrActionsService } from './qr-actions.service';
import { assertEventAccess, canWorkOnEvent } from '../access/access.util';
import {
  CreateQrActionDto,
  ScanLookupDto,
  ScanQrActionDto,
  SetQrActionStateDto,
  UpdateQrActionDto,
  VoidScanDto,
} from './dto';

/**
 * Organizers configure actions; anyone with check-in access can list the
 * active ones (for events in their scope) and scan. Whether a given role may scan a given action is a rule on the
 * action itself, checked by the engine.
 */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Can('qr_actions.manage')
export class QrActionsController {
  constructor(private readonly actions: QrActionsService) {}

  @Can('checkin.scan', 'qr_actions.manage')
  @Get('qr-actions/active')
  async listActive(@Req() req: any) {
    const all = await this.actions.listActive();
    return all.filter((a) => canWorkOnEvent(req.user, a.event_id));
  }

  @Can('checkin.scan', 'qr_actions.manage')
  @Get('events/:eventId/qr-actions')
  list(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Query('state') state: string | undefined,
    @Req() req: any,
  ) {
    assertEventAccess(req.user, eventId);
    const onlyActive =
      state === 'active' || !QrActionsService.canManage(req.user?.permissions);
    return this.actions.listForEvent(eventId, onlyActive);
  }

  @Can('qr_actions.manage')
  @Post('events/:eventId/qr-actions')
  create(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: CreateQrActionDto,
    @Req() req: any,
  ) {
    return this.actions.create(eventId, dto, req.user?.id ?? null);
  }

  @Can('qr_actions.manage')
  @Get('qr-actions/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.actions.get(id);
  }

  @Can('qr_actions.manage')
  @Get('qr-actions/:id/scans')
  scans(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('limit') limit?: string,
  ) {
    return this.actions.scans(id, limit ? parseInt(limit, 10) || 50 : 50);
  }

  /** Every response to one form action. */
  @Can('qr_actions.manage', 'attendees.view')
  @Get('qr-actions/:id/responses')
  async responses(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    assertEventAccess(req.user, await this.actions.eventIdOf(id));
    return this.actions.responses(id);
  }

  /** The event's forms and how many answered each. */
  @Can('qr_actions.manage', 'attendees.view')
  @Get('events/:eventId/forms')
  eventForms(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Req() req: any,
  ) {
    assertEventAccess(req.user, eventId);
    return this.actions.eventForms(eventId);
  }

  @Can('qr_actions.manage')
  @Patch('qr-actions/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateQrActionDto,
    @Req() req: any,
  ) {
    return this.actions.update(id, dto, req.user?.id ?? null);
  }

  @Can('qr_actions.manage')
  @Post('qr-actions/:id/state')
  @HttpCode(200)
  setState(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetQrActionStateDto,
    @Req() req: any,
  ) {
    return this.actions.setState(id, dto.state, req.user?.id ?? null);
  }

  @Can('qr_actions.manage')
  @Delete('qr-actions/:id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.actions.remove(id);
  }

  /** Scanner step one: who the pass is, and the actions they can get now. */
  @Can('checkin.scan')
  @Post('events/:eventId/scan-lookup')
  @HttpCode(200)
  lookup(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: ScanLookupDto,
    @Req() req: any,
  ) {
    assertEventAccess(req.user, eventId);
    return this.actions.lookup(eventId, dto.qr_data, {
      id: req.user.id,
      role: req.user.role,
    });
  }

  @Can('checkin.scan')
  @Post('qr-actions/:id/scan')
  @HttpCode(200)
  async scan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ScanQrActionDto,
    @Req() req: any,
  ) {
    assertEventAccess(req.user, await this.actions.eventIdOf(id));
    return this.actions.scan(
      id,
      dto.qr_data,
      { id: req.user.id, role: req.user.role },
      dto.client_scan_id,
    );
  }

  @Can('qr_actions.manage')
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
