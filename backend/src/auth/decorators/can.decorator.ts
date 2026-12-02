import { SetMetadata } from '@nestjs/common';
import { Permission } from '../../common/permissions';

export const PERMISSIONS_KEY = 'permissions';

/**
 * Restricts a route to admins holding at least one of these permissions.
 * Checked by RolesGuard; a method-level @Can replaces a class-level one.
 */
export const Can = (...perms: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, perms);
