import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StatementPeriodPicker } from './StatementPeriodPicker';

afterEach(cleanup);

const button = (name: string) => screen.getByRole('button', { name });

describe('StatementPeriodPicker (F-45)', () => {
  it('steps month by month across the year end', () => {
    const onChange = vi.fn();
    render(<StatementPeriodPicker month="2026-12" lifetime={false} onChange={onChange} />);
    fireEvent.click(button('Next month'));
    fireEvent.click(button('Previous month'));
    expect(onChange.mock.calls).toEqual([
      [{ month: '2027-01', lifetime: false }],
      [{ month: '2026-11', lifetime: false }],
    ]);
  });

  it('takes a typed month and ignores an incomplete one', () => {
    const onChange = vi.fn();
    render(<StatementPeriodPicker month="2026-12" lifetime={false} onChange={onChange} />);
    const field = screen.getByLabelText('Statement month');
    fireEvent.change(field, { target: { value: '2026-03' } });
    fireEvent.change(field, { target: { value: '' } });
    expect(onChange.mock.calls).toEqual([[{ month: '2026-03', lifetime: false }]]);
  });

  it('switches to the lifetime and back, keeping the month', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <StatementPeriodPicker month="2026-12" lifetime={false} onChange={onChange} />,
    );
    fireEvent.click(button('Lifetime'));
    rerender(<StatementPeriodPicker month="2026-12" lifetime onChange={onChange} />);
    expect(button('Previous month')).toHaveProperty('disabled', true);
    expect(button('Lifetime').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Lifetime'));
    expect(onChange.mock.calls).toEqual([
      [{ month: '2026-12', lifetime: true }],
      [{ month: '2026-12', lifetime: false }],
    ]);
  });

  it('waits for the month before stepping', () => {
    render(<StatementPeriodPicker month={null} lifetime={false} onChange={vi.fn()} />);
    expect(button('Next month')).toHaveProperty('disabled', true);
  });
});
