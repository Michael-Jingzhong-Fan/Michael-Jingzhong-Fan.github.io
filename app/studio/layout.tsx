import type { ReactNode } from 'react';
import { WorkspaceNavigation } from '@/components/workspace-navigation';
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <WorkspaceNavigation />
      {children}
    </>
  );
}
