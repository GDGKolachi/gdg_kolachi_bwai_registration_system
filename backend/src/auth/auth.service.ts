import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { Admin } from '../entities/admin.entity';
import { effectivePermissions } from '../common/permissions';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(Admin)
    private adminRepo: Repository<Admin>,
    private jwtService: JwtService,
  ) {}

  async validateAdmin(email: string, password: string): Promise<Admin> {
    const admin = await this.adminRepo.findOne({ where: { email } });
    if (!admin) throw new UnauthorizedException('Invalid credentials');
    const valid = await bcrypt.compare(password, admin.password_hash);
    if (!valid) throw new UnauthorizedException('Invalid credentials');
    if (
      admin.access_expires_at &&
      admin.access_expires_at.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException(
        'Your access has expired. Ask a Super Admin to extend it.',
      );
    }
    return admin;
  }

  /** The account as the panel needs it: role, permissions and event scope. */
  static profile(admin: Admin) {
    return {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      permissions: effectivePermissions(admin.role, admin.permissions),
      event_ids: admin.event_ids?.length ? admin.event_ids : null,
      access_expires_at: admin.access_expires_at,
    };
  }

  async login(email: string, password: string) {
    const admin = await this.validateAdmin(email, password);
    await this.adminRepo.update(admin.id, { last_login_at: new Date() });
    const payload = { sub: admin.id, email: admin.email, role: admin.role };
    return {
      access_token: this.jwtService.sign(payload),
      user: AuthService.profile(admin),
    };
  }

  async me(id: string) {
    const admin = await this.adminRepo.findOne({ where: { id } });
    if (!admin)
      throw new UnauthorizedException('This account no longer exists.');
    return AuthService.profile(admin);
  }
}
