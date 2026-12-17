'use client';

import { useLayoutEffect } from 'react';
import { registerCatalogItem } from '@/lib/analytics/client';
import type { CatalogItem } from '@/lib/analytics/pages';

export function AnalyticsContent({ kind, slug, id, region, journeyType, category, reviewed }: CatalogItem) {
  useLayoutEffect(() => registerCatalogItem({ kind, slug, id, region, journeyType, category, reviewed }), [kind, slug, id, region, journeyType, category, reviewed]);
  return null;
}
