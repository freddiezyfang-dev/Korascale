'use client';

import { useEffect } from 'react';
import { registerCatalogItem } from '@/lib/analytics/client';
import type { CatalogItem } from '@/lib/analytics/pages';

export function AnalyticsContent({ kind, slug, id, region, journeyType, category }: CatalogItem) {
  useEffect(() => registerCatalogItem({ kind, slug, id, region, journeyType, category }), [kind, slug, id, region, journeyType, category]);
  return null;
}
