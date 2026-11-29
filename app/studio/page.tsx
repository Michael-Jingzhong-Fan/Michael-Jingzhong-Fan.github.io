import { Studio } from '@/components/studio';
export const metadata = { title: 'The private Studio', robots: { index: false, follow: false } };
export default function Page() {
  return <Studio />;
}
