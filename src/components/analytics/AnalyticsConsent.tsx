'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { chooseAnalytics, PAGE_READY, refreshStoredConsent, syncAnalytics, trackPublicLink } from '@/lib/analytics/client';
import { CONSENT_KEY, readConsent, type Choice } from '@/lib/analytics/consent';
import { analyticsMode } from '@/lib/analytics/transport';

export function AnalyticsConsent() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [editing, setEditing] = useState(false);
  const [saveError, setSaveError] = useState(false);

  useEffect(() => {
    if (!analyticsMode(window.location.origin)) return;
    let timer: number;
    const update = () => {
      setVisible(syncAnalytics());
      const record = readConsent();
      setChoice(record?.choice ?? null);
      window.clearTimeout(timer);
      // Browsers clamp long timeouts to a signed 32-bit integer.
      if (record) timer = window.setTimeout(update, Math.min(record.expires - Date.now() + 1, 2_000_000_000));
    };
    const storage = (event: StorageEvent) => {
      if (event.key === CONSENT_KEY || event.key === null) {
        refreshStoredConsent();
        update();
      }
    };
    update();
    window.addEventListener('storage', storage);
    window.addEventListener('pageshow', update);
    window.addEventListener(PAGE_READY, update);
    document.addEventListener('click', trackPublicLink, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('storage', storage);
      window.removeEventListener('pageshow', update);
      window.removeEventListener(PAGE_READY, update);
      document.removeEventListener('click', trackPublicLink, true);
    };
  }, [pathname]);

  function select(value: Choice) {
    const saved = chooseAnalytics(value);
    setSaveError(!saved);
    setEditing(false);
    window.dispatchEvent(new Event(PAGE_READY));
  }

  if (!visible) return null;
  if (choice && !editing && !saveError) return (
    <div className="bg-white px-6 py-3 text-center text-sm">
      <button type="button" className="underline" onClick={() => setEditing(true)}>Analytics cookie settings</button>
    </div>
  );
  return (
    <section aria-label="Analytics cookies" className="fixed inset-x-0 bottom-0 z-[100] border-t bg-white p-4 text-sm shadow-lg">
      <div className="mx-auto max-w-4xl">
        <p><strong>Analytics cookies</strong></p>
        <p>May we use Google Analytics to measure page visits, travel inquiries and contact clicks?
          You can change your choice in Analytics cookie settings. <a className="underline" href="/privacy-policy">Privacy policy</a></p>
        {saveError && <p role="status">Your browser could not save this choice. Analytics is off.</p>}
        <div className="mt-2 flex gap-3">
          <button type="button" className="rounded border px-4 py-2" onClick={() => select('denied')}>Decline analytics</button>
          <button type="button" className="rounded border px-4 py-2" onClick={() => select('granted')}>Allow analytics</button>
        </div>
      </div>
    </section>
  );
}
