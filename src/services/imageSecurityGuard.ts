/**
 * Shared client + server security validator for image attachments.
 * Ported from Android DocumentSecurityGuard.kt principles:
 * - Never trusts filename extension or browser MIME type alone.
 * - Verifies actual magic bytes AND container structural integrity (JPEG / PNG / WEBP).
 * - Blocks HTML, SVG, scripts, executables, and other non-image payloads.
 * - Enforces 10 MB per image, max 5 images per message, and 20 MB total inline payload.
 * - Rejects MIME / extension mismatches to prevent spoofing and polyglot uploads.
 */

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB exact (matches Android)
export const MAX_IMAGES_PER_MESSAGE = 5; // 5 attachments per message (matches Android)
export const MAX_TOTAL_INLINE_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB total decoded image payload per request
export const MAX_IMAGE_DIMENSION_PX = 32_768;

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type SupportedImageMimeType = (typeof SUPPORTED_IMAGE_MIME_TYPES)[number];

export const SUPPORTED_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const;

export type ImageValidationErrorCode =
  | 'EMPTY_FILE'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FORMAT'
  | 'CORRUPTED_IMAGE'
  | 'MIME_MISMATCH'
  | 'EXTENSION_MISMATCH'
  | 'TOO_MANY_IMAGES'
  | 'INVALID_BASE64'
  | 'PAYLOAD_TOO_LARGE';

export interface ValidatedImageInfo {
  sanitizedFileName: string;
  canonicalMimeType: SupportedImageMimeType;
  sizeBytes: number;
  width?: number;
  height?: number;
}

export type ImageValidationResult =
  | { ok: true; value: ValidatedImageInfo }
  | { ok: false; code: ImageValidationErrorCode; error: string };

export interface ValidatedServerImage {
  fileName: string;
  mimeType: SupportedImageMimeType;
  data: string; // clean base64 (no data: URL prefix)
  sizeBytes: number;
}

export type ServerImagesValidationResult =
  | { ok: true; value: ValidatedServerImage[] }
  | { ok: false; code: ImageValidationErrorCode; error: string };

const EXTENSION_TO_MIME: Readonly<Record<string, SupportedImageMimeType>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const CANONICAL_MIME_SET = new Set<string>(SUPPORTED_IMAGE_MIME_TYPES);

export function sanitizeImageFileName(rawName?: string | null, fallback = 'image'): string {
  const withoutPath = (rawName ?? '')
    .split('/')
    .pop()
    ?.split('\\')
    .pop()
    ?? '';

  const cleaned = withoutPath
    .replace(/[^A-Za-z0-9._\- ()\u0600-\u06FF]/g, '_')
    .replace(/\.{2,}/g, '.')
    .trim()
    .slice(0, 120);

  return cleaned || fallback;
}

export function normalizeDeclaredImageMime(rawMime?: string | null): string {
  const lower = (rawMime ?? '').trim().toLowerCase().split(';')[0].trim();
  if (lower === 'image/jpg' || lower === 'image/pjpeg') return 'image/jpeg';
  return lower;
}

function extractExtension(fileName: string): string {
  const dotIdx = fileName.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === fileName.length - 1) return '';
  return fileName.slice(dotIdx + 1).toLowerCase();
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  let out = '';
  const end = Math.min(bytes.length, start + length);
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    ((bytes[offset + 1] << 16) >>> 0) +
    ((bytes[offset + 2] << 8) >>> 0) +
    (bytes[offset + 3] >>> 0)
  );
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] >>> 0) +
    ((bytes[offset + 1] << 8) >>> 0) +
    ((bytes[offset + 2] << 16) >>> 0) +
    ((bytes[offset + 3] << 24) >>> 0)
  );
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 8) | bytes[offset + 1]) >>> 0;
}

/**
 * Checks whether bytes begin with HTML, SVG, XML, script, or executable signatures
 * so spoofed dangerous files are rejected unambiguously.
 */
function looksLikeDangerousNonImage(bytes: Uint8Array): boolean {
  if (bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) return true; // PE / EXE ("MZ")
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x46
  ) {
    return true; // ELF binary
  }
  if (bytes.length >= 2 && bytes[0] === 0x23 && bytes[1] === 0x21) return true; // Shebang script (#!)

  const head = readAscii(bytes, 0, Math.min(bytes.length, 256)).trimStart().toLowerCase();
  if (
    head.startsWith('<!doctype') ||
    head.startsWith('<html') ||
    head.startsWith('<svg') ||
    head.startsWith('<script') ||
    head.startsWith('<?xml') ||
    head.startsWith('%pdf-')
  ) {
    return true;
  }
  return false;
}

export function hasJpegMagic(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export function hasPngMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

export function hasWebpMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  );
}

/**
 * Verifies PNG structural integrity:
 * - Valid 8-byte signature
 * - First chunk is IHDR (length 13) with valid non-zero width & height
 * - Well-formed chunk lengths within file bounds and an IEND chunk present
 */
function inspectPngStructure(bytes: Uint8Array): { valid: boolean; width?: number; height?: number } {
  if (!hasPngMagic(bytes) || bytes.length < 33) {
    return { valid: false };
  }

  const ihdrLen = readUint32BE(bytes, 8);
  const ihdrType = readAscii(bytes, 12, 4);
  if (ihdrLen !== 13 || ihdrType !== 'IHDR') {
    return { valid: false };
  }

  const width = readUint32BE(bytes, 16);
  const height = readUint32BE(bytes, 20);
  if (
    width <= 0 ||
    height <= 0 ||
    width > MAX_IMAGE_DIMENSION_PX ||
    height > MAX_IMAGE_DIMENSION_PX
  ) {
    return { valid: false };
  }

  let offset = 8;
  let sawIdat = false;
  let sawIend = false;
  let chunkCount = 0;

  while (offset + 12 <= bytes.length && chunkCount < 20_000) {
    const chunkLen = readUint32BE(bytes, offset);
    const chunkType = readAscii(bytes, offset + 4, 4);
    const nextOffset = offset + 12 + chunkLen;
    if (nextOffset > bytes.length || nextOffset <= offset) {
      return { valid: false };
    }
    if (chunkType === 'IDAT') sawIdat = true;
    if (chunkType === 'IEND') {
      sawIend = true;
      break;
    }
    offset = nextOffset;
    chunkCount++;
  }

  return sawIdat && sawIend ? { valid: true, width, height } : { valid: false };
}

/**
 * Verifies JPEG structural integrity:
 * - Valid SOI (FF D8) + valid marker segments
 * - Contains a Start-Of-Frame (SOF) segment with valid non-zero width & height
 * - Contains SOS (FF DA) and EOI (FF D9) markers
 */
function inspectJpegStructure(bytes: Uint8Array): { valid: boolean; width?: number; height?: number } {
  if (!hasJpegMagic(bytes) || bytes.length < 32) {
    return { valid: false };
  }

  // Must end with or contain EOI (FF D9) near the end
  let hasEoi = false;
  for (let i = bytes.length - 2; i >= Math.max(2, bytes.length - 64); i--) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) {
      hasEoi = true;
      break;
    }
  }
  if (!hasEoi) {
    return { valid: false };
  }

  let offset = 2;
  let width: number | undefined;
  let height: number | undefined;
  let sawSos = false;
  let guard = 0;

  while (offset + 4 <= bytes.length && guard < 10_000) {
    guard++;
    // Skip any fill 0xFF bytes
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset++;
    }
    if (offset >= bytes.length) break;

    const marker = bytes[offset++];
    if (marker === 0xd9) {
      // EOI
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      // Standalone marker without length
      continue;
    }
    if (offset + 2 > bytes.length) {
      return { valid: false };
    }

    const segmentLen = readUint16BE(bytes, offset);
    if (segmentLen < 2 || offset + segmentLen > bytes.length) {
      return { valid: false };
    }

    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSof) {
      if (segmentLen < 7) return { valid: false };
      height = readUint16BE(bytes, offset + 3);
      width = readUint16BE(bytes, offset + 5);
      if (
        width <= 0 ||
        height <= 0 ||
        width > MAX_IMAGE_DIMENSION_PX ||
        height > MAX_IMAGE_DIMENSION_PX
      ) {
        return { valid: false };
      }
    }

    if (marker === 0xda) {
      // Start of Scan: entropy-coded image data follows until EOI
      sawSos = true;
      break;
    }

    offset += segmentLen;
  }

  return sawSos && width && height ? { valid: true, width, height } : { valid: false };
}

/**
 * Verifies WEBP structural integrity:
 * - Valid RIFF + size + WEBP header
 * - Valid VP8 / VP8L / VP8X chunk header with non-zero dimensions
 */
function inspectWebpStructure(bytes: Uint8Array): { valid: boolean; width?: number; height?: number } {
  if (!hasWebpMagic(bytes) || bytes.length < 24) {
    return { valid: false };
  }

  const riffSize = readUint32LE(bytes, 4);
  if (riffSize < 12 || riffSize + 8 > bytes.length + 1) {
    return { valid: false };
  }

  const chunkHeader = readAscii(bytes, 12, 4);
  const chunkSize = readUint32LE(bytes, 16);
  if (chunkSize === 0 || 20 + chunkSize > bytes.length + 1) {
    return { valid: false };
  }

  if (chunkHeader === 'VP8 ') {
    // Lossy VP8 bitstream: frame tag (3 bytes) + start code 9D 01 2A at offset 23..25
    if (bytes.length < 30) return { valid: false };
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
      return { valid: false };
    }
    const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
    const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
    if (width <= 0 || height <= 0 || width > MAX_IMAGE_DIMENSION_PX || height > MAX_IMAGE_DIMENSION_PX) {
      return { valid: false };
    }
    return { valid: true, width, height };
  }

  if (chunkHeader === 'VP8L') {
    // Lossless VP8L: signature byte 0x2F at offset 20, followed by 14-bit width-1 & height-1
    if (bytes.length < 25 || bytes[20] !== 0x2f) return { valid: false };
    const b1 = bytes[21];
    const b2 = bytes[22];
    const b3 = bytes[23];
    const b4 = bytes[24];
    const width = 1 + (((b2 & 0x3f) << 8) | b1);
    const height = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
    if (width <= 0 || height <= 0 || width > MAX_IMAGE_DIMENSION_PX || height > MAX_IMAGE_DIMENSION_PX) {
      return { valid: false };
    }
    return { valid: true, width, height };
  }

  if (chunkHeader === 'VP8X') {
    // Extended WEBP: canvas width-1 (24-bit LE at 24..26) & height-1 (24-bit LE at 27..29)
    if (bytes.length < 30) return { valid: false };
    const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
    const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    if (width <= 0 || height <= 0 || width > MAX_IMAGE_DIMENSION_PX || height > MAX_IMAGE_DIMENSION_PX) {
      return { valid: false };
    }
    return { valid: true, width, height };
  }

  return { valid: false };
}

/**
 * Validates raw image bytes against magic bytes, structural integrity, size bounds,
 * and filename/MIME consistency. Safe for both browser and Node.js server runtimes.
 */
export function validateImageBytes(
  bytes: Uint8Array,
  options?: { fileName?: string | null; declaredMimeType?: string | null }
): ImageValidationResult {
  if (!bytes || bytes.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_FILE',
      error: 'The selected image is empty and cannot be attached.',
    };
  }

  if (bytes.length > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      error: 'Image exceeds the maximum allowed size of 10 MB.',
    };
  }

  if (looksLikeDangerousNonImage(bytes)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FORMAT',
      error: 'Unsupported or unsafe file content. Only JPG, JPEG, PNG, and WEBP images are supported.',
    };
  }

  const sanitizedFileName = sanitizeImageFileName(options?.fileName, 'image');
  const ext = extractExtension(sanitizedFileName);
  const declaredMime = normalizeDeclaredImageMime(options?.declaredMimeType);

  let detectedMime: SupportedImageMimeType | null = null;
  let width: number | undefined;
  let height: number | undefined;

  if (hasJpegMagic(bytes)) {
    const info = inspectJpegStructure(bytes);
    if (!info.valid) {
      return {
        ok: false,
        code: 'CORRUPTED_IMAGE',
        error: 'The selected JPEG image appears corrupted or incomplete.',
      };
    }
    detectedMime = 'image/jpeg';
    width = info.width;
    height = info.height;
  } else if (hasPngMagic(bytes)) {
    const info = inspectPngStructure(bytes);
    if (!info.valid) {
      return {
        ok: false,
        code: 'CORRUPTED_IMAGE',
        error: 'The selected PNG image appears corrupted or incomplete.',
      };
    }
    detectedMime = 'image/png';
    width = info.width;
    height = info.height;
  } else if (hasWebpMagic(bytes)) {
    const info = inspectWebpStructure(bytes);
    if (!info.valid) {
      return {
        ok: false,
        code: 'CORRUPTED_IMAGE',
        error: 'The selected WEBP image appears corrupted or incomplete.',
      };
    }
    detectedMime = 'image/webp';
    width = info.width;
    height = info.height;
  } else {
    return {
      ok: false,
      code: 'UNSUPPORTED_FORMAT',
      error: 'Unsupported or invalid image format. Supported formats are JPG, JPEG, PNG, and WEBP.',
    };
  }

  // Enforce extension consistency when a filename extension is present
  if (ext) {
    const expectedFromExt = EXTENSION_TO_MIME[ext];
    if (!expectedFromExt || expectedFromExt !== detectedMime) {
      return {
        ok: false,
        code: 'EXTENSION_MISMATCH',
        error: `File extension (.${ext}) does not match the actual image format (${detectedMime}).`,
      };
    }
  }

  // Enforce declared MIME consistency when a concrete MIME type is provided
  if (declaredMime && declaredMime !== 'application/octet-stream') {
    if (!CANONICAL_MIME_SET.has(declaredMime) || declaredMime !== detectedMime) {
      return {
        ok: false,
        code: 'MIME_MISMATCH',
        error: `Declared MIME type (${declaredMime}) does not match the actual image format (${detectedMime}).`,
      };
    }
  }

  return {
    ok: true,
    value: {
      sanitizedFileName,
      canonicalMimeType: detectedMime,
      sizeBytes: bytes.length,
      width,
      height,
    },
  };
}

export function decodeBase64ToBytes(rawBase64: string): Uint8Array | null {
  const cleaned = rawBase64.replace(/\s+/g, '');
  if (!cleaned || cleaned.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    return null;
  }

  // Node.js fast path
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(cleaned, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  // Browser fallback
  try {
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function encodeBytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

const MAX_SINGLE_BASE64_LENGTH = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 16;

/**
 * Authoritative server-side re-validation for image attachments submitted to
 * /api/chat and /api/chat/stream. Never trusts client MIME declarations.
 */
export function validateServerImageAttachments(rawImages: unknown): ServerImagesValidationResult {
  if (rawImages === undefined || rawImages === null) {
    return { ok: true, value: [] };
  }

  if (!Array.isArray(rawImages)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FORMAT',
      error: 'Image attachments must be provided as a list.',
    };
  }

  if (rawImages.length > MAX_IMAGES_PER_MESSAGE) {
    return {
      ok: false,
      code: 'TOO_MANY_IMAGES',
      error: `You can attach up to ${MAX_IMAGES_PER_MESSAGE} images per message.`,
    };
  }

  const validated: ValidatedServerImage[] = [];
  let totalDecodedBytes = 0;

  for (const item of rawImages) {
    if (!item || typeof item !== 'object') {
      return {
        ok: false,
        code: 'UNSUPPORTED_FORMAT',
        error: 'Each image attachment must be an object with image data.',
      };
    }

    const record = item as Record<string, unknown>;
    const rawData = typeof record.data === 'string' ? record.data.trim() : '';
    const fileName = typeof record.fileName === 'string' ? record.fileName : undefined;
    const declaredMime = typeof record.mimeType === 'string' ? record.mimeType : undefined;

    if (!rawData) {
      return {
        ok: false,
        code: 'EMPTY_FILE',
        error: 'Image attachment data cannot be empty.',
      };
    }

    // Reject data: URL prefixes — callers must send raw base64 bytes
    if (rawData.startsWith('data:')) {
      return {
        ok: false,
        code: 'INVALID_BASE64',
        error: 'Image attachment data must be raw base64 without a data URI prefix.',
      };
    }

    if (rawData.length > MAX_SINGLE_BASE64_LENGTH) {
      return {
        ok: false,
        code: 'FILE_TOO_LARGE',
        error: 'Image exceeds the maximum allowed size of 10 MB.',
      };
    }

    const bytes = decodeBase64ToBytes(rawData);
    if (!bytes) {
      return {
        ok: false,
        code: 'INVALID_BASE64',
        error: 'Image attachment contains invalid base64 encoding.',
      };
    }

    const check = validateImageBytes(bytes, {
      fileName,
      declaredMimeType: declaredMime,
    });
    if (!check.ok) {
      return check;
    }

    totalDecodedBytes += check.value.sizeBytes;
    if (totalDecodedBytes > MAX_TOTAL_INLINE_IMAGE_BYTES) {
      return {
        ok: false,
        code: 'PAYLOAD_TOO_LARGE',
        error: 'Total attached image size exceeds the 20 MB per-message limit. Remove or compress an image and try again.',
      };
    }

    validated.push({
      fileName: check.value.sanitizedFileName,
      mimeType: check.value.canonicalMimeType,
      data: rawData.replace(/\s+/g, ''),
      sizeBytes: check.value.sizeBytes,
    });
  }

  return { ok: true, value: validated };
}
