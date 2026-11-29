import Link from 'next/link';
export const metadata = { title: 'About' };
export default function Page() {
  return (
    <div className="container inner-page about-page">
      <div className="eyebrow">THE PERSON BEHIND THE PAGES</div>
      <h1>
        Hello, I’m Michael.
        <br />
        <em>Still becoming.</em>
      </h1>
      <p>
        This is a small home for things that don’t fit neatly anywhere else: thoughts, projects,
        photographs, memories, and half-formed ideas.
      </p>
      <p>
        I’m curious about how things work, how we remember, and what we choose to pay attention to.
        The dream palace is an experiment in turning that curiosity into a place you can explore.
      </p>
      <p>
        The example stories and keepsakes are marked as samples. The rest of this space is waiting
        to be filled, slowly.
      </p>
      <Link className="button gold" href="/journal">
        Follow a thread ↗
      </Link>
    </div>
  );
}
