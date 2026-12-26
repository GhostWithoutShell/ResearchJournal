const base = import.meta.env.BASE_URL.replace(/\/$/, '');

export function appPath(path: `/${string}`): string {
  return `${base}${path}`;
}
