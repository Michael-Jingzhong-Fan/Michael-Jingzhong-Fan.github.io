import { WorkspaceHome } from '@/components/workspace-home';
export const metadata = { title: 'Documents', robots: { index: false, follow: false } };
export default function Page() {
  return <WorkspaceHome />;
}
