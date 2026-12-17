export const CONSENT_KEY = 'korascale.analytics-consent.v1';
export const CONSENT_DURATION = 180 * 24 * 60 * 60 * 1000;
export type Choice = 'granted' | 'denied';

export function readConsent(): { choice: Choice; expires: number } | null {
  try {
    const record = JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null');
    if (record && ['granted', 'denied'].includes(record.choice) &&
        Number.isFinite(record.expires) && record.expires > Date.now()) return record;
  } catch { /* Storage unavailable or an invalid preference. */ }
  return null;
}

export function saveConsent(choice: Choice) {
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ choice, expires: Date.now() + CONSENT_DURATION }));
    return true;
  } catch { return false; }
}

export function clearAnalyticsCookies() {
  let cookies: string;
  try { cookies = document.cookie; } catch { return; }
  for (const cookie of cookies.split(';')) {
    const name = cookie.split('=')[0].trim();
    if (!/^ksga(?:_|$)[A-Za-z0-9_]*$/.test(name)) continue;
    document.cookie = name + '=; Max-Age=0; Path=/; Secure; SameSite=Lax';
    document.cookie = name + '=; Max-Age=0; Domain=www.korascale.com; Path=/; Secure; SameSite=Lax';
  }
}
