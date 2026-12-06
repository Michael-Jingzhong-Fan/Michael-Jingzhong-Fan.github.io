import type { ReactNode } from 'react';
import { StudioInterfaceProvider } from '@/components/studio-interface';
import { WorkspaceNavigation } from '@/components/workspace-navigation';
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <StudioInterfaceProvider>
      <WorkspaceNavigation />
      {children}
    </StudioInterfaceProvider>
  );
}
