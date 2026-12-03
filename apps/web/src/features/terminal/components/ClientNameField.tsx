'use client';

import { useId } from 'react';

import { CLIENT_NAME_MAX_CHARS } from '@pos/contracts';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import { useCart } from '../state/CartProvider';

/** Optional customer name for any payment method, printed on the receipt when not blank (F-44). */
export function ClientNameField() {
  const { cart, dispatch } = useCart();
  const id = useId();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Customer name (optional)</Label>
      <Input
        id={id}
        autoComplete="off"
        maxLength={CLIENT_NAME_MAX_CHARS}
        placeholder="Printed on the bill"
        value={cart.clientName}
        onChange={(event) => {
          dispatch({ type: 'setClientName', clientName: event.target.value });
        }}
      />
    </div>
  );
}
