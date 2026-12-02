import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Repository } from 'typeorm';
import { Admin } from '../../entities/admin.entity';
import { effectivePermissions } from '../../common/permissions';

/** What every guarded request sees as `req.user`. */
export interface AuthedAdmin {
  id: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
  /** Events they may check in and scan for; null means every event. */
  event_ids: string[] | null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @InjectRepository(Admin) private readonly admins: Repository<Admin>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: process.env.JWT_SECRET as string,
    });
  }

  /**
   * Reads the account on every request, so a changed role, removed
   * permission, expiry or deleted account applies at once rather than when
   * the 24-hour token runs out.
   */
  async validate(payload: { sub: string }): Promise<AuthedAdmin> {
    const admin = await this.admins.findOne({ where: { id: payload.sub } });
    if (!admin)
      throw new UnauthorizedException('This account no longer exists.');
    if (
      admin.access_expires_at &&
      admin.access_expires_at.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException(
        'Your access has expired. Ask a Super Admin to extend it.',
      );
    }
    return {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      permissions: effectivePermissions(admin.role, admin.permissions),
      event_ids: admin.event_ids?.length ? admin.event_ids : null,
    };
  }
}
