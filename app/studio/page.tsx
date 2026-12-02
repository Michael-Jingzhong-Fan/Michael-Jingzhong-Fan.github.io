import { WorkspaceHome } from '@/components/workspace-home';
export const metadata = { title: 'Your workspace', robots: { index: false, follow: false } };
export default function Page() {
  return <WorkspaceHome />;
}
