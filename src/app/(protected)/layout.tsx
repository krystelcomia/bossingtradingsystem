import { requireAuth } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireAuth();

  return <AppShell profile={profile}>{children}</AppShell>;
}
