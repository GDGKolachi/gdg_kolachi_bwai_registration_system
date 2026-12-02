import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { PERMISSIONS_KEY } from '../decorators/can.decorator';
import {
  AdminRole,
  ADMIN_ROLE_LABELS,
} from '../../common/enums/admin-role.enum';
import { PERMISSION_LABELS } from '../../common/permission-labels';

/**
 * Route access. `@Can(...)` (permissions, any of) is the rule; `@Roles(...)`
 * is still honoured where a route has no @Can. The signed-in admin's
 * permissions are loaded fresh from the database by JwtStrategy.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const { user } = context.switchToHttp().getRequest();

    const perms = this.reflector.getAllAndOverride<string[] | undefined>(
      PERMISSIONS_KEY,
      targets,
    );
    if (perms && perms.length > 0) {
      const mine: string[] = user?.permissions ?? [];
      if (perms.some((p) => mine.includes(p))) return true;
      const needed = perms.map((p) => PERMISSION_LABELS[p] ?? p).join(' or ');
      throw new ForbiddenException(
        `Your account does not have access to: ${needed}. Ask a Super Admin.`,
      );
    }

    const required = this.reflector.getAllAndOverride<AdminRole[] | undefined>(
      ROLES_KEY,
      targets,
    );
    // No @Can() or @Roles() on the route → any authenticated admin may pass.
    if (!required || required.length === 0) return true;
    if (!user?.role) {
      throw new ForbiddenException(
        'Your account has no role assigned. Contact a Super Admin.',
      );
    }
    if (!required.includes(user.role)) {
      const allowed = required
        .map((r) => ADMIN_ROLE_LABELS[r] ?? r)
        .join(' or ');
      throw new ForbiddenException(`This action requires ${allowed} access.`);
    }
    return true;
  }
}
