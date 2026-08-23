import { CustomDecorator, SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'requiredPermissions';

export function RequirePermissions(...permissions: string[]): CustomDecorator<string> {
  return SetMetadata(PERMISSIONS_KEY, permissions);
}
