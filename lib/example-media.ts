import { uploadImage, uploadAudio } from './media-upload';
/** Original sample assets are generated only after an explicit template action. */
export async function createExampleMedia(
  progress: (message: string) => void = () => {},
  options: { images?: boolean; audio?: boolean } = {},
) {
  progress('Drawing original sample artwork…');
  const images: string[] = [];
  for (let stage = 0; stage < (options.images === false ? 0 : 3); stage++) {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 480;
    const g = canvas.getContext('2d')!;
    const gradient = g.createLinearGradient(0, 0, 720, 480);
    gradient.addColorStop(0, ['#30242e', '#143032', '#34223b'][stage]);
    gradient.addColorStop(1, '#111113');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 720, 480);
    g.fillStyle = ['#775568', '#bb927c', '#deb9a1'][stage];
    g.beginPath();
    g.arc(490, 145, 70 + stage * 8, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#62525d';
    g.beginPath();
    g.moveTo(0, 350);
    g.lineTo(150, 180);
    g.lineTo(380, 390);
    g.lineTo(550, 240);
    g.lineTo(720, 410);
    g.lineTo(720, 480);
    g.lineTo(0, 480);
    g.fill();
    if (stage > 0) {
      g.strokeStyle = '#e5c4b1';
      g.lineWidth = 3;
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        g.moveTo(0, 410 + i * 12);
        g.lineTo(720, 400 + i * 14);
        g.stroke();
      }
    }
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error('Could not draw sample image'))),
        'image/png',
      ),
    );
    images.push(
      await uploadImage(new File([blob], `sample-stage-${stage + 1}.png`, { type: 'image/png' })),
    );
  }
  if (options.audio === false) return { images, audio: undefined };
  progress('Preparing original sample audio…');
  const rate = 8000,
    length = rate * 5,
    buffer = new ArrayBuffer(44 + length * 2),
    v = new DataView(buffer);
  const str = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + length * 2, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, length * 2, true);
  for (let i = 0; i < length; i++)
    v.setInt16(
      44 + i * 2,
      Math.sin((i / rate) * Math.PI * 2 * 220) * Math.sin((Math.PI * i) / length) * 3500,
      true,
    );
  const audio = await uploadAudio(
    new File([buffer], 'original-test-tone.wav', { type: 'audio/wav' }),
  );
  return { images, audio };
}
