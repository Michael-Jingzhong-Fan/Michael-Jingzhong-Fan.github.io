import { TelemetryScope } from './telemetry-state';
import type { ReactNode } from 'react';
export function PageSurface({
  top,
  left,
  right,
  bottom,
  children,
  editing = false,
}: {
  top?: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  bottom?: ReactNode;
  children: ReactNode;
  editing?: boolean;
}) {
  return (
    <TelemetryScope editing={editing}>
      <div
        data-site-document
        className={`page-surface ${left ? 'has-left' : ''} ${right ? 'has-right' : ''} ${editing ? 'surface-editing' : ''}`}
      >
        {top && <div className="surface-top">{top}</div>}
        {left && <div className="surface-left">{left}</div>}
        <div className="surface-content">{children}</div>
        {right && <div className="surface-right">{right}</div>}
        {bottom && <div className="surface-bottom">{bottom}</div>}
      </div>
    </TelemetryScope>
  );
}
