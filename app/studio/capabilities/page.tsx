import Link from 'next/link';
import { productCoverage } from '@/lib/application-recipes';
import { blogKits } from '@/lib/blog-kits';
export const metadata = { title: 'Template capabilities', robots: { index: false, follow: false } };
export default function Capabilities() {
  return (
    <div className="container inner-page">
      <div className="page-heading">
        <span className="eyebrow">CHOOSE BY WHAT YOU WANT TO MAKE</span>
        <h1>Familiar pieces. Different purposes.</h1>
        <p>
          Templates compose the same functional components. This guide covers every product
          reference from the design brief and distinguishes available behavior from systems still
          requiring development.
        </p>
        <div className="actions">
          <Link href="/studio/sites">Open website builder ↗</Link>
          <Link href="/studio/examples">Try filled examples ↗</Link>
        </div>
      </div>
      <p>
        In the builder, choose a website template for connected pages and data, or start with a
        layout. Add entries on the page; use the canvas for layout and presentation. Private
        conversations require invited accounts.
      </p>
      <div className="table-scroll">
        <table>
          <caption>Application capability review</caption>
          <thead>
            <tr>
              <th>Reference</th>
              <th>Starting template</th>
              <th>Available behavior</th>
              <th>Remaining systems</th>
            </tr>
          </thead>
          <tbody>
            {productCoverage.map(([name, kit, available, gaps]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{blogKits.find((k) => k.id === kit)?.name || kit}</td>
                <td>{available}</td>
                <td>{gaps}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
