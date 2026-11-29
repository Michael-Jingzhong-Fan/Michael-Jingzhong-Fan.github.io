import { ImageResponse } from 'next/og';
export const alt = 'The In-Between — Michael Fan';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export default function Image() {
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        width: '100%',
        height: '100%',
        background: '#111113',
        padding: 90,
        color: '#eee9e4',
        border: '1px solid #d8b09b',
      }}
    >
      <div style={{ fontSize: 22, letterSpacing: 7, color: '#d8b09b' }}>THE IN-BETWEEN</div>
      <div style={{ fontSize: 86, marginTop: 45 }}>A place for everything</div>
      <div style={{ fontSize: 86, color: '#d8b09b' }}>in between.</div>
      <div style={{ fontSize: 25, marginTop: 40 }}>
        Thoughts, keepsakes & the spaces between · Michael Fan
      </div>
    </div>,
    size,
  );
}
