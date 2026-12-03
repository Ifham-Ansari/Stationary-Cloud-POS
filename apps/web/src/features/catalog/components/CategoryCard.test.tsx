import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CategoryCard } from './CategoryCard';

import type { CategoryCardActions } from './CategoryCard';
import type { CategoryFieldsFragment } from '@/graphql/__generated__/graphql';

const category: CategoryFieldsFragment = {
  id: 'category-1',
  name: 'Notebooks',
  iconEmoji: null,
  description: null,
  version: 1,
  productCount: 2,
};

const actionsWith = (onExport: CategoryCardActions['onExport']): CategoryCardActions => ({
  exporting: false,
  onAddProduct: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
  onExport,
});

function openExportMenu(): void {
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Export Notebooks' }), {
    button: 0,
    ctrlKey: false,
  });
}

describe('CategoryCard exports', () => {
  afterEach(() => {
    cleanup();
  });

  it('exports only the selected category in the chosen format', () => {
    const onExport = vi.fn();
    render(<CategoryCard category={category} actions={actionsWith(onExport)} />);

    openExportMenu();
    fireEvent.click(screen.getByText('CSV'));

    expect(onExport).toHaveBeenCalledWith(
      category,
      expect.objectContaining({ list: 'products', format: 'csv' }),
    );
  });

  it("exports only the category's low-stock products (F-43)", () => {
    const onExport = vi.fn();
    render(<CategoryCard category={category} actions={actionsWith(onExport)} />);

    openExportMenu();
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'CSV',
      'Excel (.xlsx)',
      'PDF',
      'Low stock CSV',
      'Low stock PDF',
    ]);
    fireEvent.click(screen.getByText('Low stock PDF'));

    expect(onExport).toHaveBeenCalledWith(
      category,
      expect.objectContaining({ list: 'low-stock', format: 'pdf' }),
    );
  });
});
