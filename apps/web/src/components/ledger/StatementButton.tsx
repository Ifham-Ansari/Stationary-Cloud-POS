'use client';

import { FileTextIcon } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import type { ReactNode } from 'react';

/**
 * "Statement" next to the khata actions (F-45). The statement is rendered only while the dialog is
 * open, so its queries run when asked for and never in the background.
 */
export function StatementButton({
  partyName,
  children,
}: {
  partyName: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true);
        }}
      >
        <FileTextIcon /> Statement
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Statement: {partyName}</DialogTitle>
            <DialogDescription>
              Every entry of a month or of the whole khata, with downloads as CSV or PDF.
            </DialogDescription>
          </DialogHeader>
          {open && children}
        </DialogContent>
      </Dialog>
    </>
  );
}
