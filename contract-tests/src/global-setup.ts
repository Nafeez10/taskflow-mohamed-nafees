import { BASE_URL } from './env.js';

export default async function setup(): Promise<void> {
  const res = await fetch(`${BASE_URL}/health`);
  if (res.status !== 200) throw new Error(`Service is not healthy: /health answered ${res.status}`);
}
