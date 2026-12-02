import type { ReactNode } from 'react';
/** A consistent visual landmark for the current builder task. */
export function BuilderStageHeading({
  eyebrow,
  title,
  children,
  level = 2,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
  level?: 1 | 2;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <header className="builder-stage-heading">
      <span className="eyebrow">{eyebrow}</span>
      <Heading>{title}</Heading>
      {children && <p>{children}</p>}
    </header>
  );
}
