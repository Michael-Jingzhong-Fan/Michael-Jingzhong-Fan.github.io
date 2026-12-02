import { AuthoringHome } from '@/components/authoring-home';
export const metadata = {
  title: 'Your writing workspace',
  robots: { index: false, follow: false },
};
export default function Page() {
  return <AuthoringHome />;
}
