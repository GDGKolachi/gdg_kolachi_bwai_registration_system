import { Controller, Get, Post, Patch, Delete, Param, Query, Body, UseGuards, Req, Res, BadRequestException } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminRole, ORGANIZER_ROLES, CHECKIN_ROLES } from '../common/enums/admin-role.enum';
import { AdminService } from './admin.service';
import { EventsService } from '../events/events.service';
import { RegistrationsService } from '../registrations/registrations.service';
import { ExceptionsService } from '../exceptions/exceptions.service';
import { CreateEventDto } from '../events/dto/create-event.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
// Default for every route here: Super Admin + Organizer. Routes a Volunteer
// needs on event day opt back in with @Roles(...CHECKIN_ROLES).
@Roles(...ORGANIZER_ROLES)
export class AdminController {
  constructor(
    private adminService: AdminService,
    private eventsService: EventsService,
    private registrationsService: RegistrationsService,
    private exceptionsService: ExceptionsService,
  ) {}

  @Get('stats')
  getStats() {
    return this.adminService.getStats();
  }

  // Event CRUD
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

  @Post('events')
  createEvent(@Body() dto: CreateEventDto) {
    return this.eventsService.create(dto);
  }

  @Patch('events/:id')
  updateEvent(@Param('id') id: string, @Body() dto: Partial<CreateEventDto>) {
    return this.eventsService.update(id, dto);
  }

  // Hiring assessment answers for an event (events.assessment), best score first.
  @Get('events/:id/assessment-responses')
  getAssessmentResponses(@Param('id') id: string) {
    return this.registrationsService.assessmentResponses(id);
  }

  @Post('events/:id/lock-acknowledgements')
  lockAcknowledgements(@Param('id') id: string, @Req() req: any) {
    return this.adminService.lockAcknowledgements(id, req.user?.id);
  }

  @Post('events/:id/unlock-acknowledgements')
  unlockAcknowledgements(@Param('id') id: string) {
    return this.adminService.unlockAcknowledgements(id);
  }

  @Delete('events/:id')
  deleteEvent(@Param('id') id: string) {
    return this.eventsService.remove(id);
  }

  // Backwards-compat aliases on /admin/workshops* — same handlers, in case
  // any legacy frontend bundle still calls the old paths during rollout.
  @Get('workshops')
  legacyGetWorkshops(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.getEvents(page, limit);
  }

  @Post('workshops')
  legacyCreateWorkshop(@Body() dto: CreateEventDto) {
    return this.eventsService.create(dto);
  }

  @Patch('workshops/:id')
  legacyUpdateWorkshop(@Param('id') id: string, @Body() dto: Partial<CreateEventDto>) {
    return this.eventsService.update(id, dto);
  }

  @Delete('workshops/:id')
  legacyDeleteWorkshop(@Param('id') id: string) {
    return this.eventsService.remove(id);
  }

  // Registrations with search/filter/pagination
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

  @Get('registrations/ambassadors')
  getAmbassadors(
    @Query('event_id') eventId: string,
    @Query('workshop_id') legacyEventId: string,
  ) {
    return this.adminService.getAmbassadors(eventId || legacyEventId);
  }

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
  @Patch('registrations/status')
  updateRegistrationsStatus(
    @Body('ids') ids: string[],
    @Body('status') status: string,
    @Req() req: any,
  ) {
    return this.adminService.bulkUpdateStatus(ids, status, req.user?.id);
  }

  @Patch('registrations/:id/status')
  updateRegistrationStatus(
    @Param('id') id: string,
    @Body('status') status: string,
    @Req() req: any,
  ) {
    return this.adminService.updateRegistrationStatus(id, status, req.user?.id);
  }

  @Patch('registrations/bulk-status')
  bulkUpdateStatus(
    @Body('ids') ids: string[],
    @Body('status') status: string,
    @Req() req: any,
  ) {
    return this.adminService.bulkUpdateStatus(ids, status, req.user?.id);
  }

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
  @Post('registrations/reminder')
  sendReminder(
    @Body('ids') ids: string[],
    @Body('message') message: string,
  ) {
    return this.adminService.sendReminder(ids, message);
  }

  // Sends only the WhatsApp group invite. The link is validated before any
  // email goes out — a blast is the wrong place to find out it was wrong.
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
  @Roles(...CHECKIN_ROLES)
  @Post('qr-scan')
  scanQrCode(@Body('qr_data') qrData: string) {
    return this.adminService.scanQrCode(qrData);
  }

  @Roles(...CHECKIN_ROLES)
  @Patch('qr-scan/:id/attend')
  markAttendedFromScan(@Param('id') id: string, @Req() req: any) {
    return this.adminService.markAttendedFromScan(id, req.user?.id);
  }

  @Roles(...CHECKIN_ROLES)
  @Get('checkin-stats/:eventId')
  getCheckinStats(@Param('eventId') eventId: string) {
    return this.adminService.getCheckinStats(eventId);
  }

  // Exceptions
  @Get('exceptions')
  getExceptions() {
    return this.exceptionsService.findAll();
  }

  @Patch('exceptions/:id/approve')
  approveException(@Param('id') id: string, @Req() req: any) {
    return this.exceptionsService.approve(id, req.user.id);
  }

  @Patch('exceptions/:id/reject')
  rejectException(@Param('id') id: string, @Req() req: any) {
    return this.exceptionsService.reject(id, req.user.id);
  }

  // Check-in
  @Roles(...CHECKIN_ROLES)
  @Get('checkin/search')
  searchCheckin(
    @Query('event_id') eventId: string,
    @Query('workshop_id') legacyEventId: string,
    @Query('q') query: string,
  ) {
    return this.adminService.searchCheckin(eventId || legacyEventId, query);
  }

  @Roles(...CHECKIN_ROLES)
  @Patch('checkin/:id/toggle')
  toggleCheckin(@Param('id') id: string, @Req() req: any) {
    return this.adminService.toggleCheckin(id, req.user?.id);
  }

  // Soft delete — hides the participant everywhere and frees their seat.
  // The row is kept and can be restored.
  @Delete('registrations/:id')
  softDeleteRegistration(@Param('id') id: string, @Req() req: any) {
    return this.adminService.softDeleteRegistration(id, req.user?.id);
  }

  @Post('registrations/:id/restore')
  restoreRegistration(@Param('id') id: string, @Req() req: any) {
    return this.adminService.restoreRegistration(id, req.user?.id);
  }

  // Users (Admin) CRUD
  @Roles(AdminRole.SUPER_ADMIN)
  @Get('users')
  getUsers(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.adminService.getUsers(
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
    );
  }

  @Roles(AdminRole.SUPER_ADMIN)
  @Post('users')
  createUser(@Body() body: { email: string; password: string; name: string }) {
    return this.adminService.createUser(body);
  }

  @Roles(AdminRole.SUPER_ADMIN)
  @Patch('users/:id')
  updateUser(@Param('id') id: string, @Body() body: { email?: string; password?: string; name?: string }) {
    return this.adminService.updateUser(id, body);
  }

  @Roles(AdminRole.SUPER_ADMIN)
  @Delete('users/:id')
  deleteUser(@Param('id') id: string, @Req() req: any) {
    return this.adminService.deleteUser(id, req.user?.id);
  }
}
