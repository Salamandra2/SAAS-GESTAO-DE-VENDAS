export function hasPermission(userPermissions: string[], required?: string[]): boolean {
  if (!required || required.length === 0) return true;
  if (userPermissions.includes('*')) return true;
  return required.every((p) => userPermissions.includes(p));
}
