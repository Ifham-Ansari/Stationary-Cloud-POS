'use client';

import { useApolloClient, useMutation } from '@apollo/client/react';
import { Loader2Icon } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { FormTextField } from '@/components/forms/FormTextField';
import { BrandMark } from '@/components/layout/BrandMark';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';

import { LogoutDocument } from '../graphql/auth.documents';
import { useChangePasswordForm } from '../hooks/useChangePasswordForm';
import { LOGIN_PATH } from '../routes';

/**
 * Shown instead of the app while the account has a temporary password (create-admin or an admin
 * reset, ADR-054). The API refuses everything else until it is replaced; then `me` is refetched
 * and the app opens.
 */
export function ForcePasswordChange({ onChanged }: { onChanged: () => void }) {
  const router = useRouter();
  const client = useApolloClient();
  const [logout] = useMutation(LogoutDocument);
  const { form, submit, loading } = useChangePasswordForm(onChanged);
  const { register, formState } = form;

  const signOut = async (): Promise<void> => {
    try {
      await logout();
    } finally {
      await client.clearStore();
      router.replace(LOGIN_PATH);
    }
  };

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-md gap-8 py-10">
        <CardHeader className="justify-items-center gap-3 text-center">
          <BrandMark size="lg" className="justify-items-center" />
          <h1 className="text-lg font-semibold">Set your own password</h1>
          <p className="text-muted-foreground">
            You signed in with a temporary password. Choose a new one (at least 8 characters) to
            continue.
          </p>
        </CardHeader>
        <CardContent className="px-8">
          <form onSubmit={(event) => void submit(event)} className="grid gap-5" noValidate>
            <FormTextField
              name="currentPassword"
              label="Temporary password"
              type="password"
              autoComplete="current-password"
              register={register}
              error={formState.errors.currentPassword?.message}
              autoFocus
            />
            <FormTextField
              name="newPassword"
              label="New password"
              type="password"
              autoComplete="new-password"
              register={register}
              error={formState.errors.newPassword?.message}
            />
            <FormTextField
              name="confirmNewPassword"
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              register={register}
              error={formState.errors.confirmNewPassword?.message}
            />
            <Button type="submit" variant="brand" size="lg" disabled={loading}>
              {loading && <Loader2Icon className="animate-spin" />}
              Save password
            </Button>
            <Button type="button" variant="ghost" onClick={() => void signOut()}>
              Sign out
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
