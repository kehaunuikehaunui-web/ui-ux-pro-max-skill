import { checkTotalSize, imageMediaType, stripDataUrl, type PickedAttachment } from '../attachments';
import { AppError } from '../errors';

describe('attachments helpers', () => {
  it('strips a data URL prefix', () => {
    expect(stripDataUrl('data:image/png;base64,AAAA')).toBe('AAAA');
    expect(stripDataUrl('AAAA')).toBe('AAAA');
  });

  it('maps MIME types and extensions to accepted image types', () => {
    expect(imageMediaType('image/jpg')).toBe('image/jpeg');
    expect(imageMediaType('image/png')).toBe('image/png');
    expect(imageMediaType(undefined, 'file:///photo.JPEG')).toBe('image/jpeg');
    expect(imageMediaType(null, 'https://x/y.webp?token=1')).toBe('image/webp');
  });

  it('rejects unsupported images (HEIC)', () => {
    expect(() => imageMediaType('image/heic', 'IMG_1.HEIC')).toThrow(AppError);
  });

  it('rejects a set of attachments too large for one request', () => {
    const big = (n: number): PickedAttachment => ({ attachment: { kind: 'pdf', data: 'A'.repeat(n), name: 'a.pdf' }, label: 'a.pdf' });
    expect(() => checkTotalSize([big(5_000_000), big(5_000_000)])).not.toThrow();
    expect(() => checkTotalSize([big(5_000_000), big(5_000_000), big(5_000_000)])).toThrow(
      expect.objectContaining({ code: 'file_too_large' }),
    );
  });
});
