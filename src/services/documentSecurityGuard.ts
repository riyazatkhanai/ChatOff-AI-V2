import { Unzip, UnzipInflate, UnzipPassThrough } from 'fflate';
import type { AttachmentType } from '../types/chat.ts';
import {
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_MESSAGE,
  sanitizeImageFileName,
  validateImageBytes,
} from './imageSecurityGuard.ts';

/**
 * Unified client + server document security guard for CHATOFF AI.
 * Ported from Android DocumentSecurityGuard.kt and hardened for Web/Node:
 * - Images (JPG/JPEG, PNG, WEBP): max 10 MB
 * - PDF: max 20 MB
 * - DOCX: max 15 MB
 * - Blocks DOCM/macro-enabled documents, executables, scripts, SVG/HTML,
 *   spoofed extensions/MIME types, path traversal, XXE/DOCTYPE XML, and ZIP bombs.
 */

export const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB (matches Android)
export const MAX_DOCX_BYTES = 15 * 1024 * 1024; // 15 MB (matches Android)
export const MAX_ATTACHMENTS_PER_MESSAGE = MAX_IMAGES_PER_MESSAGE; // 5 attachments per message

export const MAX_ZIP_ENTRIES = 500;
export const MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES = 10 * 1024 * 1024; // 10 MB per entry
export const MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB total
export const MAX_ZIP_COMPRESSION_RATIO = 100; // Block >100:1 bomb expansion on entries > 64 KB
const RATIO_CHECK_MIN_UNCOMPRESSED_BYTES = 64 * 1024;

export const MAX_DOCX_EMBEDDED_IMAGES = 4;
export const MAX_DOCX_EMBEDDED_IMAGE_BYTES = 2 * 1024 * 1024;

export const PDF_MIME_TYPE = 'application/pdf';
export const DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const SUPPORTED_DOCUMENT_ACCEPT =
  '.jpg,.jpeg,.png,.webp,.pdf,.docx,image/jpeg,image/png,image/webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export type DocumentValidationErrorCode =
  | 'EMPTY_FILE'
  | 'FILE_TOO_LARGE'
  | 'MACRO_BLOCKED'
  | 'UNSUPPORTED_FORMAT'
  | 'CORRUPTED_DOCUMENT'
  | 'ENCRYPTED_PDF'
  | 'MIME_MISMATCH'
  | 'EXTENSION_MISMATCH'
  | 'ZIP_BOMB_DETECTED'
  | 'TOO_MANY_ENTRIES'
  | 'UNSAFE_PATH'
  | 'UNSAFE_XML';

export interface ValidatedDocumentInfo {
  sanitizedFileName: string;
  detectedType: AttachmentType;
  canonicalMimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  isEncryptedPdf?: boolean;
}

export type DocumentValidationResult =
  | { ok: true; value: ValidatedDocumentInfo }
  | { ok: false; code: DocumentValidationErrorCode; error: string };

export interface SafeDocxArchiveContents {
  documentXml: Uint8Array;
  relsXml?: Uint8Array;
  numberingXml?: Uint8Array;
  contentTypesXml?: Uint8Array;
  headerXmls: Array<{ name: string; bytes: Uint8Array }>;
  footerXmls: Array<{ name: string; bytes: Uint8Array }>;
  mediaEntries: Array<{ name: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; bytes: Uint8Array }>;
  entryCount: number;
  totalUncompressedBytes: number;
}

export type SafeDocxArchiveResult =
  | { ok: true; value: SafeDocxArchiveContents }
  | { ok: false; code: DocumentValidationErrorCode; error: string };

const SAFE_URL_SCHEMES = new Set(['http', 'https', 'mailto']);

export function sanitizeDocumentFileName(rawName?: string | null, fallback = 'document'): string {
  return sanitizeImageFileName(rawName, fallback);
}

export function isSafeHyperlink(url?: string | null): boolean {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return false;
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx <= 0) return false;
  const scheme = trimmed.slice(0, colonIdx).toLowerCase();
  return SAFE_URL_SCHEMES.has(scheme);
}

function getFileExtension(fileName: string): string {
  const dotIdx = fileName.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === fileName.length - 1) return '';
  return fileName.slice(dotIdx + 1).toLowerCase();
}

function hasDangerousExecutableOrScriptPrefix(bytes: Uint8Array): boolean {
  if (bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) return true; // PE / MZ
  if (bytes.length >= 4 && bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) return true; // ELF
  if (bytes.length >= 4 && ((bytes[0] === 0xcf && bytes[1] === 0xfa) || (bytes[0] === 0xfe && bytes[1] === 0xed))) return true; // Mach-O
  if (bytes.length >= 2 && bytes[0] === 0x23 && bytes[1] === 0x21) return true; // Shebang #!

  let offset = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    offset = 3;
  }
  while (offset < bytes.length && offset < 64 && (bytes[offset] === 0x20 || bytes[offset] === 0x09 || bytes[offset] === 0x0a || bytes[offset] === 0x0d)) {
    offset++;
  }
  const head = new TextDecoder('latin1')
    .decode(bytes.subarray(offset, Math.min(bytes.length, offset + 128)))
    .toLowerCase();
  if (
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<script') ||
    head.startsWith('<svg') ||
    head.startsWith('<?xml')
  ) {
    return true;
  }
  return false;
}

export function hasPdfSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  const scanLimit = Math.min(bytes.length - 5, 1024);
  for (let i = 0; i <= scanLimit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

export function hasZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

/**
 * Inspects PDF signature, structural integrity markers, and encryption dictionary.
 */
export function inspectPdfStructure(bytes: Uint8Array): {
  valid: boolean;
  isEncrypted: boolean;
  reason?: string;
} {
  if (!hasPdfSignature(bytes) || bytes.length < 24) {
    return { valid: false, isEncrypted: false, reason: 'Missing valid %PDF- file signature.' };
  }

  // Decode bounded slices (head + tail + full latin1 for structural markers)
  const headStr = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 2048)));
  const versionMatch = /%PDF-(\d+\.\d+)/.exec(headStr);
  if (!versionMatch) {
    return { valid: false, isEncrypted: false, reason: 'Invalid PDF header version.' };
  }

  const tailStart = Math.max(0, bytes.length - 4096);
  const tailStr = new TextDecoder('latin1').decode(bytes.subarray(tailStart));
  const hasEof = tailStr.includes('%%EOF');
  const fullInspectLimit = Math.min(bytes.length, 512 * 1024);
  const sampleStr = new TextDecoder('latin1').decode(bytes.subarray(0, fullInspectLimit));

  const hasStructuralMarkers =
    hasEof ||
    sampleStr.includes('endobj') ||
    sampleStr.includes('/Type') ||
    tailStr.includes('startxref') ||
    tailStr.includes('xref');

  if (!hasStructuralMarkers) {
    return {
      valid: false,
      isEncrypted: false,
      reason: 'The PDF file appears truncated or corrupted.',
    };
  }

  // Check both header/trailer windows for /Encrypt dictionary
  const isEncrypted =
    /\/Encrypt\b/.test(tailStr) ||
    /\/Encrypt\b/.test(headStr) ||
    /\/Filter\s*\/Standard\b/.test(sampleStr);

  return { valid: true, isEncrypted };
}

function isUnsafeArchiveEntryPath(entryName: string): boolean {
  if (!entryName || entryName.includes('\0')) return true;
  if (entryName.startsWith('/') || entryName.startsWith('\\')) return true;
  if (/^[a-zA-Z]:/.test(entryName)) return true;
  const normalized = entryName.replace(/\\/g, '/');
  const segments = normalized.split('/');
  return segments.some((seg) => seg === '..');
}

function isMacroOrActiveXEntry(entryName: string): boolean {
  const lower = entryName.replace(/\\/g, '/').toLowerCase();
  return (
    lower.includes('vbaproject.bin') ||
    lower.includes('vbadata.xml') ||
    (lower.endsWith('.bin') && lower.includes('macro')) ||
    lower.includes('activex/') ||
    lower.endsWith('.vba')
  );
}

function mediaMimeFromPath(lowerPath: string): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (lowerPath.endsWith('.png')) return 'image/png';
  if (lowerPath.endsWith('.jpg') || lowerPath.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerPath.endsWith('.webp')) return 'image/webp';
  return null;
}

function containsUnsafeXmlProlog(bytes: Uint8Array): boolean {
  const head = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.subarray(0, Math.min(bytes.length, 4096)))
    .toLowerCase();
  return head.includes('<!doctype') || head.includes('<!entity');
}

function concatChunks(chunks: Uint8Array[], totalLength: number): Uint8Array {
  const out = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Streams a DOCX ZIP archive through fflate with strict ZIP bomb, entry count,
 * path traversal, macro/DOCM, and XXE protections before returning safe XML/media entries.
 */
export function inspectAndExtractDocxZipSafely(bytes: Uint8Array): SafeDocxArchiveResult {
  if (!hasZipSignature(bytes)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FORMAT',
      error: 'The selected file is not a valid Word (.docx) archive.',
    };
  }

  let entryCount = 0;
  let totalUncompressedBytes = 0;
  let failure: { code: DocumentValidationErrorCode; error: string } | null = null;

  let documentXml: Uint8Array | undefined;
  let relsXml: Uint8Array | undefined;
  let numberingXml: Uint8Array | undefined;
  let contentTypesXml: Uint8Array | undefined;
  const headerXmls: Array<{ name: string; bytes: Uint8Array }> = [];
  const footerXmls: Array<{ name: string; bytes: Uint8Array }> = [];
  const mediaEntries: Array<{
    name: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    bytes: Uint8Array;
  }> = [];

  const fail = (code: DocumentValidationErrorCode, error: string) => {
    if (!failure) {
      failure = { code, error };
    }
  };

  try {
    const unzipper = new Unzip();
    unzipper.register(UnzipPassThrough);
    unzipper.register(UnzipInflate);

    unzipper.onfile = (file) => {
      if (failure) return;

      entryCount += 1;
      if (entryCount > MAX_ZIP_ENTRIES) {
        fail('TOO_MANY_ENTRIES', 'DOCX archive contains too many entries.');
        return;
      }

      const name = file.name;
      if (isUnsafeArchiveEntryPath(name)) {
        fail('UNSAFE_PATH', 'DOCX archive contains an unsafe file path.');
        return;
      }

      if (isMacroOrActiveXEntry(name)) {
        fail(
          'MACRO_BLOCKED',
          'Documents containing embedded macros or scripts are blocked for security.'
        );
        return;
      }

      const declaredOriginal = typeof file.originalSize === 'number' ? file.originalSize : 0;
      const declaredCompressed = typeof file.size === 'number' ? file.size : 0;

      if (declaredOriginal > MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES) {
        fail('ZIP_BOMB_DETECTED', 'DOCX document exceeds safe decompressed size limits.');
        return;
      }
      if (
        declaredOriginal > RATIO_CHECK_MIN_UNCOMPRESSED_BYTES &&
        declaredCompressed > 0 &&
        declaredOriginal / declaredCompressed > MAX_ZIP_COMPRESSION_RATIO
      ) {
        fail(
          'ZIP_BOMB_DETECTED',
          'DOCX archive has a suspicious compression ratio and was blocked for security.'
        );
        return;
      }

      const lower = name.replace(/\\/g, '/').toLowerCase();
      const mediaMime = lower.startsWith('word/media/') ? mediaMimeFromPath(lower) : null;
      const shouldKeep =
        lower === 'word/document.xml' ||
        lower === 'word/_rels/document.xml.rels' ||
        lower === 'word/numbering.xml' ||
        lower === '[content_types].xml' ||
        (lower.startsWith('word/header') && lower.endsWith('.xml')) ||
        (lower.startsWith('word/footer') && lower.endsWith('.xml')) ||
        (mediaMime !== null && mediaEntries.length < MAX_DOCX_EMBEDDED_IMAGES);

      const collected: Uint8Array[] = [];
      let entryUncompressed = 0;

      file.ondata = (err, chunk, final) => {
        if (failure) return;
        if (err) {
          fail(
            'CORRUPTED_DOCUMENT',
            'The Word (.docx) file appears corrupted and could not be opened.'
          );
          return;
        }

        if (chunk && chunk.length > 0) {
          entryUncompressed += chunk.length;
          totalUncompressedBytes += chunk.length;

          if (
            entryUncompressed > MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES ||
            totalUncompressedBytes > MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES
          ) {
            fail('ZIP_BOMB_DETECTED', 'DOCX document exceeds safe decompressed size limits.');
            return;
          }

          if (
            entryUncompressed > RATIO_CHECK_MIN_UNCOMPRESSED_BYTES &&
            declaredCompressed > 0 &&
            entryUncompressed / declaredCompressed > MAX_ZIP_COMPRESSION_RATIO
          ) {
            fail(
              'ZIP_BOMB_DETECTED',
              'DOCX archive has a suspicious compression ratio and was blocked for security.'
            );
            return;
          }

          if (shouldKeep) {
            if (mediaMime !== null && entryUncompressed > MAX_DOCX_EMBEDDED_IMAGE_BYTES) {
              // Skip oversized embedded image rather than failing the whole text document
              collected.length = 0;
            } else {
              collected.push(chunk);
            }
          }
        }

        if (final && shouldKeep && !failure) {
          const merged = concatChunks(collected, collected.reduce((sum, c) => sum + c.length, 0));
          if (lower.endsWith('.xml') && containsUnsafeXmlProlog(merged)) {
            fail(
              'UNSAFE_XML',
              'The Word (.docx) file contains disallowed XML DOCTYPE or ENTITY declarations.'
            );
            return;
          }

          if (lower === 'word/document.xml') {
            documentXml = merged;
          } else if (lower === 'word/_rels/document.xml.rels') {
            relsXml = merged;
          } else if (lower === 'word/numbering.xml') {
            numberingXml = merged;
          } else if (lower === '[content_types].xml') {
            contentTypesXml = merged;
            const ctText = new TextDecoder('utf-8', { fatal: false }).decode(merged).toLowerCase();
            if (ctText.includes('macroenabled') || ctText.includes('vbaproject')) {
              fail(
                'MACRO_BLOCKED',
                'Macro-enabled Word documents (.docm) are blocked for security. Please save as standard .docx and try again.'
              );
            }
          } else if (lower.startsWith('word/header') && lower.endsWith('.xml')) {
            headerXmls.push({ name, bytes: merged });
          } else if (lower.startsWith('word/footer') && lower.endsWith('.xml')) {
            footerXmls.push({ name, bytes: merged });
          } else if (mediaMime !== null && merged.length > 0 && mediaEntries.length < MAX_DOCX_EMBEDDED_IMAGES) {
            mediaEntries.push({
              name: name.split('/').pop() || 'embedded_image',
              mimeType: mediaMime,
              bytes: merged,
            });
          }
        }
      };

      file.start();
    };

    unzipper.push(bytes, true);
  } catch {
    if (!failure) {
      fail(
        'CORRUPTED_DOCUMENT',
        'The Word (.docx) file appears corrupted and could not be opened.'
      );
    }
  }

  const recordedFailure = failure as {
    code: DocumentValidationErrorCode;
    error: string;
  } | null;
  if (recordedFailure) {
    return { ok: false, code: recordedFailure.code, error: recordedFailure.error };
  }

  if (!documentXml || documentXml.length === 0) {
    return {
      ok: false,
      code: 'CORRUPTED_DOCUMENT',
      error: 'Invalid Word (.docx) file: missing word/document.xml.',
    };
  }

  return {
    ok: true,
    value: {
      documentXml,
      relsXml,
      numberingXml,
      contentTypesXml,
      headerXmls,
      footerXmls,
      mediaEntries,
      entryCount,
      totalUncompressedBytes,
    },
  };
}

/**
 * Validates raw bytes for any supported CHATOFF AI attachment:
 * JPG/JPEG, PNG, WEBP (<=10 MB), PDF (<=20 MB), DOCX (<=15 MB).
 * Enforces magic-byte verification, structure checks, and extension/MIME consistency.
 */
export function validateDocumentBytes(
  bytes: Uint8Array,
  options?: { fileName?: string | null; declaredMimeType?: string | null }
): DocumentValidationResult {
  if (!bytes || bytes.byteLength === 0) {
    return {
      ok: false,
      code: 'EMPTY_FILE',
      error: 'The selected file is empty and cannot be uploaded.',
    };
  }

  const sanitizedFileName = sanitizeDocumentFileName(options?.fileName, 'document');
  const ext = getFileExtension(sanitizedFileName);
  const declaredMime = (options?.declaredMimeType ?? '').trim().toLowerCase().split(';')[0].trim();

  // Block macro-enabled Word formats immediately
  if (ext === 'docm' || ext === 'dotm' || declaredMime.includes('macroenabled')) {
    return {
      ok: false,
      code: 'MACRO_BLOCKED',
      error:
        'Macro-enabled Word documents (.docm) are blocked for security. Please save as standard .docx and try again.',
    };
  }

  // Block legacy binary .doc or executables/HTML/SVG upfront
  if (hasDangerousExecutableOrScriptPrefix(bytes)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FORMAT',
      error:
        'Unsupported or unsafe file content. Supported formats are JPG, JPEG, PNG, WEBP, PDF, and Word (.docx).',
    };
  }

  // 1. PDF check
  if (hasPdfSignature(bytes)) {
    if (ext && ext !== 'pdf') {
      return {
        ok: false,
        code: 'EXTENSION_MISMATCH',
        error: `File extension (.${ext}) does not match the actual PDF file content.`,
      };
    }
    if (
      declaredMime &&
      declaredMime !== 'application/octet-stream' &&
      declaredMime !== PDF_MIME_TYPE &&
      declaredMime !== 'application/x-pdf'
    ) {
      return {
        ok: false,
        code: 'MIME_MISMATCH',
        error: `Declared MIME type (${declaredMime}) does not match the actual PDF content.`,
      };
    }
    if (bytes.byteLength > MAX_PDF_BYTES) {
      return {
        ok: false,
        code: 'FILE_TOO_LARGE',
        error: 'PDF document exceeds the maximum allowed size of 20 MB.',
      };
    }
    const pdfCheck = inspectPdfStructure(bytes);
    if (!pdfCheck.valid) {
      return {
        ok: false,
        code: 'CORRUPTED_DOCUMENT',
        error: pdfCheck.reason || 'The PDF file appears corrupted or malformed.',
      };
    }
    return {
      ok: true,
      value: {
        sanitizedFileName,
        detectedType: 'pdf',
        canonicalMimeType: PDF_MIME_TYPE,
        sizeBytes: bytes.byteLength,
        isEncryptedPdf: pdfCheck.isEncrypted,
      },
    };
  }

  // 2. DOCX (OOXML ZIP) check
  if (hasZipSignature(bytes)) {
    if (ext && ext !== 'docx') {
      return {
        ok: false,
        code: 'EXTENSION_MISMATCH',
        error: `File extension (.${ext}) does not match a valid Word (.docx) document.`,
      };
    }
    if (
      declaredMime &&
      declaredMime !== 'application/octet-stream' &&
      declaredMime !== 'application/zip' &&
      declaredMime !== 'application/x-zip-compressed' &&
      declaredMime !== DOCX_MIME_TYPE
    ) {
      return {
        ok: false,
        code: 'MIME_MISMATCH',
        error: `Declared MIME type (${declaredMime}) does not match a Word (.docx) document.`,
      };
    }
    if (bytes.byteLength > MAX_DOCX_BYTES) {
      return {
        ok: false,
        code: 'FILE_TOO_LARGE',
        error: 'Word document exceeds the maximum allowed size of 15 MB.',
      };
    }
    const archiveCheck = inspectAndExtractDocxZipSafely(bytes);
    if (!archiveCheck.ok) {
      return archiveCheck;
    }
    return {
      ok: true,
      value: {
        sanitizedFileName,
        detectedType: 'docx',
        canonicalMimeType: DOCX_MIME_TYPE,
        sizeBytes: bytes.byteLength,
      },
    };
  }

  // 3. Image check (JPG/JPEG, PNG, WEBP) — report EXTENSION_MISMATCH if a real image was renamed to .pdf/.docx
  const imageCheck = validateImageBytes(bytes, {
    fileName: sanitizedFileName,
    declaredMimeType: declaredMime,
  });

  if (ext === 'pdf' || ext === 'docx') {
    if (!imageCheck.ok && imageCheck.code === 'EXTENSION_MISMATCH') {
      return {
        ok: false,
        code: 'EXTENSION_MISMATCH',
        error: `File extension (.${ext}) does not match the actual image file content.`,
      };
    }
    return {
      ok: false,
      code: 'UNSUPPORTED_FORMAT',
      error: `The file "${sanitizedFileName}" does not have a valid ${ext.toUpperCase()} file signature.`,
    };
  }
  if (imageCheck.ok) {
    if (bytes.byteLength > MAX_IMAGE_BYTES) {
      return {
        ok: false,
        code: 'FILE_TOO_LARGE',
        error: 'Image exceeds the maximum allowed size of 10 MB.',
      };
    }
    return {
      ok: true,
      value: {
        sanitizedFileName: imageCheck.value.sanitizedFileName,
        detectedType: 'image',
        canonicalMimeType: imageCheck.value.canonicalMimeType,
        sizeBytes: imageCheck.value.sizeBytes,
        width: imageCheck.value.width,
        height: imageCheck.value.height,
      },
    };
  }

  const mappedCode: DocumentValidationErrorCode =
    imageCheck.code === 'FILE_TOO_LARGE'
      ? 'FILE_TOO_LARGE'
      : imageCheck.code === 'MIME_MISMATCH'
      ? 'MIME_MISMATCH'
      : imageCheck.code === 'EXTENSION_MISMATCH'
      ? 'EXTENSION_MISMATCH'
      : imageCheck.code === 'CORRUPTED_IMAGE'
      ? 'CORRUPTED_DOCUMENT'
      : 'UNSUPPORTED_FORMAT';

  return {
    ok: false,
    code: mappedCode,
    error: imageCheck.error,
  };
}
