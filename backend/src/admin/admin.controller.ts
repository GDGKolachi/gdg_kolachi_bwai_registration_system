import { Controller, Get, Post, Patch, Delete, Param, Query, Body, UseGuards, Req, Res, BadRequestException } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Can } from '../auth/decorators/can.decorator';
import { assertEventAccess } from '../access/access.util';
import { AdminService } from './admin.service';
import { EventsService } from '../events/events.service';
import { RegistrationsService } from '../registrations/registrations.service';
import { ExceptionsService } from '../exceptions/exceptions.service';
import { CreateEventDto } from '../events/dto/create-event.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
// Every route names the permission it needs (common/permissions.ts). A route
// added without one falls back to this, which only organizers hold.
@Can('events.manage')
export class AdminController {
  constructor(
    private adminService: AdminService,
    private eventsService: EventsService,
    private registrationsService: RegistrationsService,
    private exceptionsService: ExceptionsService,
  ) {}

  @Can('dashboard.view')
  @Get('stats')
  getStats() {
    return this.adminService.getStats();
  }

  // Event CRUD
  @Can('events.manage', 'registrations.view', 'checkin.scan', 'attendees.view', 'qr_actions.manage', 'communications.send', 'teams.manage', 'credits.manage', 'dashboard.view')
  @Get('events')
  getEvents(@Query('page') page?: string, @Query('limit') limit?: string) {
    if (page || limit) {
      return this.adminService.getEventsPaginated(
        page ? parseInt(page) : 1,
        limit ? parseInt(limit) : 20,
      );
    }
    return this.eventsService.findAll(true);
  }

  @Can('events.manage')
  @Post('events')
  createEvent(@Body() dto: CreateEventDto) {
    return this.eventsService.create(dto);
  }

  @Can('events.manage')
  @Patch('events/:id')
  updateEvent(@Param('id') id: string, @Body() dto: Partial<CreateEventDto>) {
    return this.eventsService.update(id, dto);
  }

  // Hiring assessment answers for an event (events.assessment), best score first.
  @Can('registrations.view')
  @Get('events/:id/assessment-responses')
  getAssessmentResponses(@Param('id') id: string) {
    return this.registrationsService.assessmentResponses(id);
  }

  @Can('registrations.manage')
  @Post('events/:id/lock-acknowledgements')
  lockAcknowledgements(@Param('id') id: string, @Req() req: any) {
    return this.adminService.lockAcknowledgements(id, req.user?.id);
  }

  @Can('registrations.manage')
  @Post('events/:id/unlock-acknowledgements')
  unlockAcknowledgements(@Param('id') id: string) {
    return this.adminService.unlockAcknowledgements(id);
  }

  @Can('events.manage')
  @Delete('events/:id')
  deleteEvent(@Param('id') id: string) {
    return this.eventsService.remove(id);
  }

  // Backwards-compat aliases on /admin/workshops* — same handlers, in case
  // any legacy frontend bundle still calls the old paths during rollout.
  @Can('events.manage', 'registrations.view', 'checkin.scan', 'attendees.view', 'qr_actions.manage', 'communications.send', 'teams.manage', 'credits.manage', 'dashboard.view')
  @Get('workshops')
  legacyGetWorkshops(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.getEvents(page, limit);
  }

  @Can('events.manage')
  @Post('workshops')
  legacyCreateWorkshop(@Body() dto: CreateEventDto) {
    return this.eventsService.create(dto);
  }

  @Can('events.manage')
  @Patch('workshops/:id')
  legacyUpdateWorkshop(@Param('id') id: string, @Body() dto: Partial<CreateEventDto>) {
    return this.eventsService.update(id, dto);
  }

  @Can('events.manage')
  @Delete('workshops/:id')
  legacyDeleteWorkshop(@Param('id') id: string) {
    return this.eventsService.remove(id);
  }

  // Registrations with search/filter/pagination
  @Can('registrations.view')
  @Get('registrations')
  getRegistrations(
    @Query('event_id') eventId: string,
    @Query('workshop_id') legacyEventId: string,
    @Query('name') name?: string,
    @Query('email') email?: string,
    @Query('phone') phone?: string,
    @Query('cnic') cnic?: string,
    @Query('status') status?: string,
    @Query('best_describes_you') bestDescribesYou?: string,
    @Query('defines_you_best') definesYouBestLegacy?: string,
    @Query('gender') gender?: string,
    @Query('university_org') universityOrg?: string,
    @Query('domain') domain?: string,
    @Query('role_bucket') roleBucket?: string,
    @Query('ambassador') ambassador?: string,
    @Query('registration_mode') registrationMode?: string,
    @Query('include_deleted') includeDeleted?: string,
    @Query('checked_in') checkedIn?: string,
    @Query('acknowledged') acknowledged?: string,
    @Query('credits') credits?: string,
    @Query('date_from') dateFrom?: string,
    @Query('date_to') dateTo?: string,
    @Query('sort_by') sortBy?: string,
    @Query('sort_order') sortOrder?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.adminService.getRegistrations(eventId || legacyEventId, {
      name,
      email,
      phone,
      cnic,
      status,
      best_describes_you: bestDescribesYou || definesYouBestLegacy,
      gender,
      university_org: universityOrg,
      domain,
      role_bucket: roleBucket,
      ambassador,
      registration_mode: registrationMode,
      include_deleted: includeDeleted === 'true',
      checked_in: checkedIn !== undefined && checkedIn !== '' ? checkedIn === 'true' : undefined,
      acknowledged:
        acknowledged !== undefined && acknowledged !== '' ? acknowledged === 'true' : undefined,
      credits: credits || undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      sort_by: sortBy || undefined,
      sort_order: sortOrder === 'ASC' ? 'ASC' : sortOrder === 'DESC' ? 'DESC' : undefined,
      page: page ? parseInt(page) : 1,
      limit: limit ? parseInt(limit) : 20,
    });
  }

  @Can('registrations.view')
  @Get('registrations/ambassadors')
  getAmbassadors(
    @Query('event_id') eventId: string,
    @Query('workshop_id') legacyEventId: string,
  ) {
    return this.adminService.getAmbassadors(eventId || legacyEventId);
  }

  @Can('registrations.export')
  @Get('registrations/export')
  async exportRegistrations(
    @Query('event_id') eventId: string,
    @Query('workshop_id') legacyEventId: string,
    @Query('ids') ids: string,
    @Res() res: Response,
  ) {
    const id = eventId || legacyEventId;
    const idList = ids ? ids.split(',').filter(Boolean) : undefined;
    const csv = await this.registrationsService.exportCsv(id, idList);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=registrations-${id}.csv`);
    res.send(csv);
  }

  // Status transitions
  @Can('registrations.manage')
  @Patch('registrations/status')
  updateRegistrationsStatus(
    @Body('ids') ids: string[],
    @Body('status') status: string,
    @Req() req: any,
  ) {
    return this.adminService.bulkUpdateStatus(ids, status, req.user?.id);
  }

  @Can('registrations.manage')
  @Patch('registrations/:id/status')
  updateRegistrationStatus(
    @Param('id') id: string,
    @Body('status') status: string,
    @Req() req: any,
  ) {
    return this.adminService.updateRegistrationStatus(id, status, req.user?.id);
  }

  @Can('registrations.manage')
  @Patch('registrations/bulk-status')
  bulkUpdateStatus(
    @Body('ids') ids: string[],
    @Body('status') status: string,
    @Req() req: any,
  ) {
    return this.adminService.bulkUpdateStatus(ids, status, req.user?.id);
  }

  @Can('registrations.manage')
  @Post('registrations/import-status')
  importCsvStatus(
    @Body('csv') csv: string,
    @Body('status') status: string,
    @Req() req: any,
  ) {
    const ids = csv
      .split(/[\r\n,]+/)
      .map((id) => id.replace(/^["'\s]+|["'\s]+$/g, ''))
      .filter((id) => id.length > 0);
    if (ids.length === 0) {
      throw new BadRequestException('No valid IDs found in the uploaded CSV');
    }
    return this.adminService.bulkUpdateStatus(ids, status, req.user?.id);
  }

  // Send reminder email (entry pass + custom message) to shortlisted/confirmed registrations
  @Can('communications.send')
  @Post('registrations/reminder')
  sendReminder(
    @Body('ids') ids: string[],
    @Body('message') message: string,
  ) {
    return this.adminService.sendReminder(ids, message);
  }

  // After-event email for one event: feedback form + optional community link.
  // Goes to everyone who checked in, or to the selected registrations; with
  // dry_run it only counts, with test_email it sends one copy to that address.
  @Can('communications.send')
  @Post('events/:id/post-event-email')
  sendPostEventEmail(
    @Param('id') id: string,
    @Body()
    body: {
      feedback_url?: string;
      community_url?: string;
      community_label?: string;
      community_text?: string;
      message?: string;
      audience?: string;
      ids?: string[];
      resend?: boolean;
      dry_run?: boolean;
      test_email?: string;
    },
  ) {
    return this.adminService.sendPostEventEmail(id, {
      feedbackUrl: body.feedback_url,
      communityUrl: body.community_url,
      communityLabel: body.community_label,
      communityText: body.community_text,
      message: body.message,
      audience: body.audience,
      ids: body.ids,
      resend: body.resend === true,
      dryRun: body.dry_run === true,
      testEmail: body.test_email,
    });
  }

  // Sends only the WhatsApp group invite. The link is validated before any
  // email goes out — a blast is the wrong place to find out it was wrong.
  @Can('communications.send')
  @Post('registrations/whatsapp-group')
  sendWhatsappGroup(
    @Body('ids') ids: string[],
    @Body('group_url') groupUrl: string,
    @Body('message') message: string,
  ) {
    return this.adminService.sendWhatsappGroup(ids, { groupUrl, message });
  }

  // Tells unconfirmed shortlisted registrations that their window closed and the
  // spot is gone. Flags them expired, and optionally rejects them outright.
  @Can('communications.send')
  @Post('registrations/acknowledgement-expired')
  sendAcknowledgementExpired(
    @Body('ids') ids: string[],
    @Body('message') message: string,
    @Body('also_reject') alsoReject: boolean,
    @Req() req: any,
  ) {
    return this.adminService.sendAcknowledgementExpired(ids, {
      message,
      alsoReject: alsoReject ?? false,
      adminId: req.user?.id,
    });
  }

  @Can('communications.send')
  @Post('registrations/rejection')
  sendRejection(
    @Body('ids') ids: string[],
    @Body('also_reject') alsoReject: boolean,
    @Body('message') message: string,
    @Req() req: any,
  ) {
    return this.adminService.sendRejection(
      ids,
      alsoReject ?? false,
      message || '',
      req.user?.id,
    );
  }

  // QR Scan
  @Can('checkin.scan')
  @Post('qr-scan')
  async scanQrCode(@Body('qr_data') qrData: string, @Req() req: any) {
    const result = await this.adminService.scanQrCode(qrData);
    assertEventAccess(req.user, result.event_id);
    return result;
  }

  @Can('checkin.scan')
  @Patch('qr-scan/:id/attend')
  async markAttendedFromScan(@Param('id') id: string, @Req() req: any) {
    assertEventAccess(req.user, await this.adminService.eventIdOfRegistration(id));
    return this.adminService.markAttendedFromScan(id, req.user?.id);
  }

  @Can('checkin.scan')
  @Get('checkin-stats/:eventId')
  getCheckinStats(@Param('eventId') eventId: string, @Req() req: any) {
    assertEventAccess(req.user, eventId);
    return this.adminService.getCheckinStats(eventId);
  }

  // Exceptions
  @Can('registrations.manage')
  @Get('exceptions')
  getExceptions() {
    return this.exceptionsService.findAll();
  }

  @Can('registrations.manage')
  @Patch('exceptions/:id/approve')
  approveException(@Param('id') id: string, @Req() req: any) {
    return this.exceptionsService.approve(id, req.user.id);
  }

  @Can('registrations.manage')
  @Patch('exceptions/:id/reject')
  rejectException(@Param('id') id: string, @Req() req: any) {
    return this.exceptionsService.reject(id, req.user.id);
  }

  // Check-in
  @Can('checkin.scan')
  @Get('checkin/search')
  searchCheckin(
    @Query('event_id') eventId: string,
    @Query('workshop_id') legacyEventId: string,
    @Query('q') query: string,
    @Req() req: any,
  ) {
    assertEventAccess(req.user, eventId || legacyEventId);
    return this.adminService.searchCheckin(eventId || legacyEventId, query);
  }

  @Can('checkin.scan')
  @Patch('checkin/:id/toggle')
  async toggleCheckin(@Param('id') id: string, @Req() req: any) {
    assertEventAccess(req.user, await this.adminService.eventIdOfRegistration(id));
    return this.adminService.toggleCheckin(id, req.user?.id);
  }

  // Soft delete — hides the participant everywhere and frees their seat.
  // The row is kept and can be restored.
  @Can('registrations.manage')
  @Delete('registrations/:id')
  softDeleteRegistration(@Param('id') id: string, @Req() req: any) {
    return this.adminService.softDeleteRegistration(id, req.user?.id);
  }

  @Can('registrations.manage')
  @Post('registrations/:id/restore')
  restoreRegistration(@Param('id') id: string, @Req() req: any) {
    return this.adminService.restoreRegistration(id, req.user?.id);
  }
  // Admin accounts live in access/users.controller.ts.
}
