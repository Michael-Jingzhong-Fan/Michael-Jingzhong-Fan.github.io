import { StudioInterfaceProvider } from '@/components/studio-interface';
import { WorkspaceHome } from '@/components/workspace-home';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Documents', robots: { index: false, follow: false } };
export default function Page() {
  return (
    <StudioInterfaceProvider>
      <main id="main">
        <WorkspaceHome />
      </main>
    </StudioInterfaceProvider>
  );
}
