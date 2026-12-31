export const DEFAULT_BASE_PATH = '/azerbaycan-scholar';

/**
 * Turns the NEXT_PUBLIC_BASE_PATH value into the form Next.js expects:
 * a leading slash and no trailing slash, or an empty string for the domain root.
 * An unset variable means the default; an empty one means the root.
 */
export function resolveBasePath(value: string | undefined): string {
  if (value === undefined) return DEFAULT_BASE_PATH;
  const path = value.trim().replace(/^\/+|\/+$/g, '');
  return path === '' ? '' : `/${path}`;
}
