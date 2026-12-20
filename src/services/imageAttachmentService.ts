import type { ChatAttachment } from '../types/chat';
import {
  MAX_IMAGE_BYTES,
  MAX_TOTAL_INLINE_IMAGE_BYTES,
  encodeBytesToBase64,
  validateImageBytes,
  type SupportedImageMimeType,
} from './imageSecurityGuard';

export interface InlineImagePayload {
  fileName: string;
  mimeType: SupportedImageMimeType;
  data: string;
}

const GEMINI_MAX_IMAGE_EDGE_PX = 1600; // Matches Android FirebaseAiLogicClient decodeScaledBitmap(..., 1600)
const TARGET_INLINE_BUDGET_BYTES = Math.floor(MAX_TOTAL_INLINE_IMAGE_BYTES * 0.72); // ~14.4 MB safety headroom

function createAttachmentUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `att-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Verifies that the browser's native image decoder can actually decode the Blob
 * with positive natural dimensions, catching truncated/corrupted bitstreams
 * (mirrors Android BitmapFactory.decodeFile bounds check).
 */
async function verifyBrowserImageDecode(
  blob: Blob
): Promise<{ width: number; height: number } | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      const dims = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return dims.width > 0 && dims.height > 0 ? dims : null;
    } catch {
      return null;
    }
  }

  if (typeof Image !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const dims = { width: img.naturalWidth, height: img.naturalHeight };
        URL.revokeObjectURL(url);
        resolve(dims.width > 0 && dims.height > 0 ? dims : null);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  }

  return null;
}

/**
 * Validates and ingests a browser File as a ready ChatAttachment with stored Blob.
 * Never trusts file extension or browser MIME alone.
 */
export async function ingestImageFile(
  file: File,
  context?: { conversationId?: string | null; projectId?: string | null }
): Promise<ChatAttachment> {
  if (file.size === 0) {
    throw new Error('The selected image is empty and cannot be attached.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image exceeds the maximum allowed size of 10 MB.');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const check = validateImageBytes(bytes, {
    fileName: file.name,
    declaredMimeType: file.type,
  });

  if (!check.ok) {
    throw new Error(check.error);
  }

  const canonicalBlob = new Blob([bytes], { type: check.value.canonicalMimeType });

  // Secondary browser decode verification (catches corrupted pixel streams)
  const decodedDims = await verifyBrowserImageDecode(canonicalBlob);
  if (!decodedDims) {
    throw new Error('The selected image is corrupted or unreadable.');
  }

  return {
    id: createAttachmentUuid(),
    conversationId: context?.conversationId ?? null,
    messageId: null,
    projectId: context?.projectId ?? null,
    fileName: check.value.sanitizedFileName,
    mimeType: check.value.canonicalMimeType,
    type: 'image',
    fileSizeBytes: check.value.sizeBytes,
    extractedText: '',
    pageCount: 1,
    isScannedOrVisual: true,
    processingStatus: 'ready',
    errorMessage: null,
    createdAt: Date.now(),
    blob: canonicalBlob,
    width: decodedDims.width || check.value.width,
    height: decodedDims.height || check.value.height,
  };
}

/**
 * Scales an image Blob to at most `maxEdge` pixels on the longest side when
 * needed for fast, crisp Gemini multimodal uploads (preserving aspect ratio).
 */
async function downscaleBlobIfNeeded(
  blob: Blob,
  mimeType: SupportedImageMimeType,
  maxEdge: number,
  forceReencode = false
): Promise<{ bytes: Uint8Array; mimeType: SupportedImageMimeType }> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    const raw = new Uint8Array(await blob.arrayBuffer());
    return { bytes: raw, mimeType };
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(blob);
    const maxDim = Math.max(bitmap.width, bitmap.height);
    if (!forceReencode && maxDim <= maxEdge) {
      const raw = new Uint8Array(await blob.arrayBuffer());
      return { bytes: raw, mimeType };
    }

    const scale = maxDim > maxEdge ? maxEdge / maxDim : 1;
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const raw = new Uint8Array(await blob.arrayBuffer());
      return { bytes: raw, mimeType };
    }

    // Fill white background only when encoding to JPEG so transparent handwriting stays readable
    const outputMime: SupportedImageMimeType =
      mimeType === 'image/png' && !forceReencode ? 'image/png' : 'image/jpeg';
    if (outputMime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    const encodedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, outputMime, outputMime === 'image/jpeg' ? 0.88 : undefined);
    });

    if (!encodedBlob) {
      const raw = new Uint8Array(await blob.arrayBuffer());
      return { bytes: raw, mimeType };
    }

    const encodedBytes = new Uint8Array(await encodedBlob.arrayBuffer());
    return { bytes: encodedBytes, mimeType: outputMime };
  } catch {
    const raw = new Uint8Array(await blob.arrayBuffer());
    return { bytes: raw, mimeType };
  } finally {
    bitmap?.close();
  }
}

function updateExtensionForMime(fileName: string, mimeType: SupportedImageMimeType): string {
  const targetExt =
    mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const dotIdx = fileName.lastIndexOf('.');
  if (dotIdx <= 0) return `${fileName}.${targetExt}`;
  return `${fileName.slice(0, dotIdx)}.${targetExt}`;
}

/**
 * Prepares persisted image ChatAttachments for genuine Gemini multimodal upload.
 * Keeps crisp legibility (up to 1600px, matching Android) and stays safely under
 * the server's 20 MB total inline payload limit.
 */
export async function prepareInlineImagesForGemini(
  attachments: ReadonlyArray<ChatAttachment>
): Promise<InlineImagePayload[]> {
  const imageAttachments = attachments.filter(
    (att) => att.type === 'image' && att.processingStatus === 'ready' && att.blob
  );
  if (imageAttachments.length === 0) return [];

  const totalRawBytes = imageAttachments.reduce((sum, att) => sum + (att.blob?.size ?? 0), 0);
  const needsBudgetCompression = totalRawBytes > TARGET_INLINE_BUDGET_BYTES;

  const payloads: InlineImagePayload[] = [];
  for (const att of imageAttachments) {
    if (!att.blob) continue;
    const origMime = (
      att.mimeType === 'image/png' || att.mimeType === 'image/webp'
        ? att.mimeType
        : 'image/jpeg'
    ) as SupportedImageMimeType;

    const prepared = await downscaleBlobIfNeeded(
      att.blob,
      origMime,
      needsBudgetCompression ? 1280 : GEMINI_MAX_IMAGE_EDGE_PX,
      needsBudgetCompression
    );

    const safeFileName =
      prepared.mimeType === origMime
        ? att.fileName
        : updateExtensionForMime(att.fileName, prepared.mimeType);

    payloads.push({
      fileName: safeFileName,
      mimeType: prepared.mimeType,
      data: encodeBytesToBase64(prepared.bytes),
    });
  }

  return payloads;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${Math.max(1, bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
