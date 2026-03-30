import crypto from 'node:crypto';

export function hashJson(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function nowPlusMs(ms) {
  return new Date(Date.now() + ms).toISOString();
}

export function cents(amount) {
  return Math.round(Number(amount) * 100);
}
