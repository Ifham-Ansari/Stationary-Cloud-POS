'use client';

import { DownloadIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import type { CategoryFieldsFragment } from '@/graphql/__generated__/graphql';

/** The category's products (F-11), in every export format. */
const PRODUCT_EXPORTS = [
  { list: 'products', format: 'csv', label: 'CSV' },
  { list: 'products', format: 'xlsx', label: 'Excel (.xlsx)' },
  { list: 'products', format: 'pdf', label: 'PDF' },
] as const;

/** Only its products at or below their threshold (F-43), in the low-stock formats (F-13). */
const LOW_STOCK_EXPORTS = [
  { list: 'low-stock', format: 'csv', label: 'Low stock CSV' },
  { list: 'low-stock', format: 'pdf', label: 'Low stock PDF' },
] as const;

type Entry = (typeof PRODUCT_EXPORTS)[number] | (typeof LOW_STOCK_EXPORTS)[number];
type WithoutLabel<E> = E extends unknown ? Omit<E, 'label'> : never;

/** Which list to export and how; `list` is the `/v1/exports/:list` path (API.md §9). */
export type CategoryExport = WithoutLabel<Entry>;

/** A category card's Export menu (FEATURES.md §3.4): all its products, or its low-stock ones. */
export function CategoryExportMenu({
  category,
  exporting,
  onExport,
}: {
  category: CategoryFieldsFragment;
  exporting: boolean;
  onExport: (category: CategoryFieldsFragment, choice: CategoryExport) => void;
}) {
  const item = (entry: Entry) => (
    <DropdownMenuItem
      key={`${entry.list}-${entry.format}`}
      onSelect={() => {
        onExport(category, entry);
      }}
    >
      {entry.label}
    </DropdownMenuItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          aria-label={`Export ${category.name}`}
          disabled={exporting}
        >
          <DownloadIcon /> Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {PRODUCT_EXPORTS.map(item)}
        <DropdownMenuSeparator />
        {LOW_STOCK_EXPORTS.map(item)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
