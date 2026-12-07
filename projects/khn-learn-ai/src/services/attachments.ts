/**
 * Picks an image, a photo or a document and turns it into an `Attachment`
 * for the AI gateway. Size and type are checked on the device first; the
 * gateway checks them again.
 */
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import type { Attachment } from '@shared/contracts';

import { MAX_UPLOAD_MB, base64Size } from './ai';
import { AppError } from './errors';

export type PickedAttachment = {
  attachment: Attachment;
  /** File name or a short label shown in the composer. */
  label: string;
  /** Local URI for an image thumbnail. */
  previewUri?: string;
};

const MAX_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const MAX_TEXT_CHARS = 120_000;
/** The chat request body is capped at 16 MB by the gateway (base64 grows files by a third). */
const MAX_TOTAL_BASE64_CHARS = 14_000_000;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
type ImageMediaType = (typeof IMAGE_TYPES)[number];

export function stripDataUrl(value: string): string {
  const marker = value.indexOf('base64,');
  return marker >= 0 ? value.slice(marker + 'base64,'.length) : value;
}

export function imageMediaType(mimeType: string | null | undefined, uri = ''): ImageMediaType {
  const mime = mimeType?.toLowerCase();
  if (mime === 'image/jpg') return 'image/jpeg';
  if (mime && (IMAGE_TYPES as readonly string[]).includes(mime)) return mime as ImageMediaType;
  const ext = uri.split('?')[0].split('.').pop()?.toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  throw new AppError('unsupported_file');
}

function checkBase64Size(base64: string) {
  if (base64Size(base64) > MAX_BYTES) throw new AppError('file_too_large');
}

/** Rejects a set of attachments that would not fit in one chat request. */
export function checkTotalSize(items: PickedAttachment[]): void {
  const total = items.reduce((sum, i) => sum + ('data' in i.attachment ? i.attachment.data.length : i.attachment.text.length), 0);
  if (total > MAX_TOTAL_BASE64_CHARS) throw new AppError('file_too_large');
}

/** Image from the library or a photo from the camera. Null when cancelled. */
export async function pickImage(source: 'library' | 'camera' = 'library'): Promise<PickedAttachment | null> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], base64: true, quality: 0.7, exif: false };
  let result: ImagePicker.ImagePickerResult;
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new AppError('camera_permission');
    result = await ImagePicker.launchCameraAsync(options);
  } else {
    result = await ImagePicker.launchImageLibraryAsync(options);
  }
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const data = asset.base64 ? stripDataUrl(asset.base64) : asset.uri.startsWith('data:') ? stripDataUrl(asset.uri) : null;
  if (!data) throw new AppError('unsupported_file');
  checkBase64Size(data);
  return {
    attachment: { kind: 'image', mediaType: imageMediaType(asset.mimeType, asset.fileName ?? asset.uri), data },
    label: asset.fileName ?? 'image',
    previewUri: asset.uri,
  };
}

async function readWebFile(file: Blob, as: 'base64' | 'text'): Promise<string> {
  if (as === 'text') return file.text();
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** PDF, plain text / Markdown, or an image file. Null when cancelled. */
export async function pickDocument(): Promise<PickedAttachment | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf', 'text/plain', 'text/markdown', 'image/jpeg', 'image/png', 'image/webp'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  if (asset.size && asset.size > MAX_BYTES) throw new AppError('file_too_large');
  const name = asset.name.slice(0, 200);
  const mime = asset.mimeType?.toLowerCase() ?? '';
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const webFile = Platform.OS === 'web' ? asset.file : undefined;

  const read = async (as: 'base64' | 'text'): Promise<string> => {
    if (webFile) return readWebFile(webFile, as);
    if (Platform.OS === 'web' && as === 'base64' && asset.uri.startsWith('data:')) return stripDataUrl(asset.uri);
    const file = new File(asset.uri);
    return as === 'text' ? file.text() : file.base64();
  };

  if (mime === 'application/pdf' || ext === 'pdf') {
    const data = await read('base64');
    checkBase64Size(data);
    return { attachment: { kind: 'pdf', data, name }, label: name };
  }
  if (mime.startsWith('text/') || ext === 'txt' || ext === 'md') {
    const text = (await read('text')).trim();
    if (!text) throw new AppError('unsupported_file');
    if (text.length > MAX_TEXT_CHARS) throw new AppError('file_too_large');
    return { attachment: { kind: 'text', text, name }, label: name };
  }
  if (mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) {
    const data = await read('base64');
    checkBase64Size(data);
    return { attachment: { kind: 'image', mediaType: imageMediaType(mime, name), data }, label: name, previewUri: asset.uri };
  }
  throw new AppError('unsupported_file');
}
