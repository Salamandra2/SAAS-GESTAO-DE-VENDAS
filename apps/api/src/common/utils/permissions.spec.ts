import { hasPermission } from './permissions';

describe('hasPermission', () => {
  it('concede tudo quando existe wildcard *', () => {
    expect(hasPermission(['*'], ['users.manage'])).toBe(true);
  });

  it('concede com permissão exata', () => {
    expect(hasPermission(['pos.use', 'users.manage'], ['users.manage'])).toBe(true);
  });

  it('nega quando falta alguma permissão exigida', () => {
    expect(hasPermission(['pos.use'], ['users.manage', 'pos.use'])).toBe(false);
  });

  it('concede quando nenhuma permissão é exigida', () => {
    expect(hasPermission([], [])).toBe(true);
    expect(hasPermission([], undefined)).toBe(true);
  });
});
