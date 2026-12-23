import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ViewerGate } from './ViewerGate';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

const TEMPORARY = 'temporary-pass-1';
const NEW_PASSWORD = 'own-new-pass-1';

/** A fake API: `me` reports the flag until `changePassword` succeeds with the temporary password. */
function setUp() {
  let mustChangePassword = true;
  const changes: unknown[] = [];
  const link = new ApolloLink((operation) => {
    if (operation.operationName === 'ChangePassword') {
      changes.push(operation.variables['input']);
      mustChangePassword = false;
      return of({ data: { changePassword: true } });
    }
    return of({
      data: {
        me: {
          __typename: 'Viewer',
          id: 'u1',
          username: 'boss2',
          fullName: 'Boss Two',
          role: 'ADMIN',
          permissions: [],
          mustChangePassword,
        },
      },
    });
  });
  const client = new ApolloClient({ cache: new InMemoryCache(), link });
  render(
    <ApolloProvider client={client}>
      <ViewerGate>
        <p>The app</p>
      </ViewerGate>
    </ApolloProvider>,
  );
  return { changes };
}

const fill = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

afterEach(() => {
  cleanup();
});

describe('ViewerGate with a temporary password (ADR-054)', () => {
  it('shows only the change-password screen, then the app once the password is changed', async () => {
    const { changes } = setUp();
    expect(await screen.findByRole('heading', { name: 'Set your own password' })).toBeTruthy();
    expect(screen.queryByText('The app')).toBeNull();

    fill('Temporary password', TEMPORARY);
    fill('New password', NEW_PASSWORD);
    fill('Confirm new password', NEW_PASSWORD);
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));

    expect(await screen.findByText('The app')).toBeTruthy();
    expect(changes).toEqual([{ currentPassword: TEMPORARY, newPassword: NEW_PASSWORD }]);
  });
});
