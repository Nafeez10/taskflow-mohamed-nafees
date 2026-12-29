const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

function localUrl(name: string, raw = process.env[name]): string {
  if (!raw) throw new Error(`${name} is required. Use run.sh, which starts disposable services.`);
  const url = new URL(raw);
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(`Refusing to run: ${name} must point at localhost or 127.0.0.1, not "${url.hostname}".`);
  }
  // pg lets "?host=" override the host that was just checked.
  for (const key of url.searchParams.keys()) {
    if (key.toLowerCase().includes('host')) {
      throw new Error(`Refusing to run: ${name} must not carry a "${key}" parameter.`);
    }
  }
  return raw;
}

export const BASE_URL = localUrl('BASE_URL', process.env.CONTRACT_BASE_URL || process.env.BASE_URL).replace(/\/+$/, '');
export const DATABASE_URL = localUrl('DATABASE_URL');

/** These must equal what the service under test was started with; run.sh sets both sides. */
export const JWT_SECRET =
  process.env.CONTRACT_JWT_SECRET ?? 'contract-tests-only-secret-0123456789abcdef';
export const CORS_ORIGIN = process.env.CONTRACT_CORS_ORIGIN ?? 'https://app.taskflow.test';
export const COOKIE_NAME = 'taskflow_refresh_token';

/** Optional file receiving the service's log output; enables the "no secrets in logs" checks. */
export const SERVICE_LOG = process.env.CONTRACT_SERVICE_LOG;
