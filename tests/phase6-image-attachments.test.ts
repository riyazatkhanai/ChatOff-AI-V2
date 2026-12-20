import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_MESSAGE,
  encodeBytesToBase64,
  validateImageBytes,
  validateServerImageAttachments,
} from '../src/services/imageSecurityGuard.ts';
import { buildGeminiContents, validateChatRequest } from '../server.ts';
import { getSubjectById } from '../src/data/subjects.ts';
import {
  MULTIMODAL_MATH_VISION_RULES,
  PROJECT_INSTRUCTIONS_HEADER,
} from '../src/services/promptCompositionEngine.ts';

// ---------------------------------------------------------------------------
// Valid Minimal Binary Generators (Real PNG, JPEG, WEBP headers + structure)
// ---------------------------------------------------------------------------

/** Minimal valid 1x1 RGB PNG (IHDR + IDAT + IEND) */
const MINIMAL_VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function makeValidPngBytes(): Uint8Array {
  return new Uint8Array(Buffer.from(MINIMAL_VALID_PNG_BASE64, 'base64'));
}

/**
 * Constructs a structurally valid PNG of exact target byte length by inserting
 * an ancillary `tEXt` chunk right before `IEND` (for 10 MB boundary tests).
 */
function makeValidPngOfExactSize(targetBytes: number): Uint8Array {
  const base = makeValidPngBytes();
  const iendLength = 12; // 4 len + 4 "IEND" + 4 crc
  const overhead = 12; // 4 len + 4 "tEXt" + 4 crc
  const neededDataLen = targetBytes - base.length - overhead;
  assert.ok(neededDataLen >= 0, 'targetBytes must be >= base.length + 12');

  const out = new Uint8Array(targetBytes);
  const insertAt = base.length - iendLength;
  out.set(base.subarray(0, insertAt), 0);

  const dv = new DataView(out.buffer, out.byteOffset, out.byteLength);
  dv.setUint32(insertAt, neededDataLen, false);
  out[insertAt + 4] = 0x74; // 't'
  out[insertAt + 5] = 0x45; // 'E'
  out[insertAt + 6] = 0x58; // 'X'
  out[insertAt + 7] = 0x74; // 't'
  // Leave payload bytes zeroed, write placeholder CRC (4 bytes)
  out.set(base.subarray(insertAt), insertAt + overhead + neededDataLen);

  assert.equal(out.byteLength, targetBytes);
  return out;
}

/** Minimal structurally valid 1x1 baseline JPEG (SOI + APP0 + SOF0 + SOS + EOI) */
function makeValidJpegBytes(): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x10, // APP0 length 16
    0x4a, 0x46, 0x49, 0x46, 0x00, // "JFIF\0"
    0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x0b, // SOF0 length 11
    0x08, // 8-bit precision
    0x00, 0x02, // height = 2
    0x00, 0x03, // width = 3
    0x01, 0x01, 0x11, 0x00,
    0xff, 0xda, 0x00, 0x08, // SOS length 8
    0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    0x7f, 0x00, // minimal entropy-coded scan data
    0xff, 0xd9, // EOI
  ]);
}

/** Minimal valid 1x1 lossless WebP (RIFF....WEBPVP8L) */
const MINIMAL_VALID_WEBP_BASE64 =
  'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

function makeValidWebpBytes(): Uint8Array {
  return new Uint8Array(Buffer.from(MINIMAL_VALID_WEBP_BASE64, 'base64'));
}

// ---------------------------------------------------------------------------
// 1. Supported Formats & Structural Validation
// ---------------------------------------------------------------------------

test('accepts valid JPEG, PNG, and WEBP with matching extensions and canonical MIME types', () => {
  const pngCheck = validateImageBytes(makeValidPngBytes(), {
    fileName: 'homework.png',
    declaredMimeType: 'image/png',
  });
  assert.equal(pngCheck.ok, true);
  if (pngCheck.ok) {
    assert.equal(pngCheck.value.canonicalMimeType, 'image/png');
    assert.equal(pngCheck.value.width, 1);
    assert.equal(pngCheck.value.height, 1);
  }

  const jpgCheck = validateImageBytes(makeValidJpegBytes(), {
    fileName: 'diagram.jpg',
    declaredMimeType: 'image/jpeg',
  });
  assert.equal(jpgCheck.ok, true);
  if (jpgCheck.ok) {
    assert.equal(jpgCheck.value.canonicalMimeType, 'image/jpeg');
    assert.equal(jpgCheck.value.width, 3);
    assert.equal(jpgCheck.value.height, 2);
  }

  const jpegAliasCheck = validateImageBytes(makeValidJpegBytes(), {
    fileName: 'photo.JPEG',
    declaredMimeType: 'image/jpg',
  });
  assert.equal(jpegAliasCheck.ok, true);
  if (jpegAliasCheck.ok) {
    assert.equal(jpegAliasCheck.value.canonicalMimeType, 'image/jpeg');
  }

  const webpCheck = validateImageBytes(makeValidWebpBytes(), {
    fileName: 'notes.webp',
    declaredMimeType: 'image/webp',
  });
  assert.equal(webpCheck.ok, true);
  if (webpCheck.ok) {
    assert.equal(webpCheck.value.canonicalMimeType, 'image/webp');
  }
});

// ---------------------------------------------------------------------------
// 2. Security Rejections: Invalid Magic Bytes, Scripts, Executables, SVG, PDF
// ---------------------------------------------------------------------------

test('rejects HTML, SVG, scripts, executables, PDFs, and arbitrary text disguised as images', () => {
  const payloads: Array<{ name: string; bytes: Uint8Array }> = [
    { name: 'xss.png', bytes: new TextEncoder().encode('<!DOCTYPE html><script>alert(1)</script>') },
    { name: 'vector.png', bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>') },
    { name: 'script.jpg', bytes: new TextEncoder().encode('#!/bin/sh\nrm -rf /') },
    { name: 'exe.webp', bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]) },
    { name: 'elf.png', bytes: new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]) },
    { name: 'doc.jpg', bytes: new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj') },
    { name: 'plain.png', bytes: new TextEncoder().encode('Not an image at all, just text.') },
  ];

  for (const sample of payloads) {
    const res = validateImageBytes(sample.bytes, {
      fileName: sample.name,
      declaredMimeType: 'image/png',
    });
    assert.equal(res.ok, false, `Expected ${sample.name} to be rejected`);
    if (!res.ok) {
      assert.equal(res.code, 'UNSUPPORTED_FORMAT');
    }
  }
});

// ---------------------------------------------------------------------------
// 3. MIME & Extension Mismatch Detection
// ---------------------------------------------------------------------------

test('rejects declared MIME mismatch and filename extension mismatch', () => {
  const pngBytes = makeValidPngBytes();

  const mimeMismatch = validateImageBytes(pngBytes, {
    fileName: 'diagram.png',
    declaredMimeType: 'image/jpeg',
  });
  assert.equal(mimeMismatch.ok, false);
  if (!mimeMismatch.ok) {
    assert.equal(mimeMismatch.code, 'MIME_MISMATCH');
  }

  const extMismatch = validateImageBytes(pngBytes, {
    fileName: 'diagram.jpg',
    declaredMimeType: 'image/png',
  });
  assert.equal(extMismatch.ok, false);
  if (!extMismatch.ok) {
    assert.equal(extMismatch.code, 'EXTENSION_MISMATCH');
  }

  const dangerousExt = validateImageBytes(pngBytes, {
    fileName: 'diagram.html',
    declaredMimeType: 'image/png',
  });
  assert.equal(dangerousExt.ok, false);
  if (!dangerousExt.ok) {
    assert.equal(dangerousExt.code, 'EXTENSION_MISMATCH');
  }
});

// ---------------------------------------------------------------------------
// 4. Corrupted / Truncated Image Rejection
// ---------------------------------------------------------------------------

test('rejects corrupted or truncated PNG, JPEG, and WEBP files with valid magic headers', () => {
  // PNG missing IEND
  const fullPng = makeValidPngBytes();
  const truncatedPng = fullPng.subarray(0, fullPng.length - 12);
  const pngRes = validateImageBytes(truncatedPng, {
    fileName: 'broken.png',
    declaredMimeType: 'image/png',
  });
  assert.equal(pngRes.ok, false);
  if (!pngRes.ok) {
    assert.equal(pngRes.code, 'CORRUPTED_IMAGE');
  }

  // JPEG missing EOI
  const fullJpeg = makeValidJpegBytes();
  const truncatedJpeg = fullJpeg.subarray(0, fullJpeg.length - 2);
  const jpgRes = validateImageBytes(truncatedJpeg, {
    fileName: 'broken.jpg',
    declaredMimeType: 'image/jpeg',
  });
  assert.equal(jpgRes.ok, false);
  if (!jpgRes.ok) {
    assert.equal(jpgRes.code, 'CORRUPTED_IMAGE');
  }

  // WEBP truncated header only ("RIFF....WEBP")
  const truncatedWebp = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x20, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
  ]);
  const webpRes = validateImageBytes(truncatedWebp, {
    fileName: 'broken.webp',
    declaredMimeType: 'image/webp',
  });
  assert.equal(webpRes.ok, false);
  if (!webpRes.ok) {
    assert.equal(webpRes.code, 'CORRUPTED_IMAGE');
  }
});

// ---------------------------------------------------------------------------
// 5. Exact 10 MB Size Boundary Enforcement
// ---------------------------------------------------------------------------

test('enforces exact 10 MB per-image maximum (accepts 10 MB, rejects 10 MB + 1 byte)', () => {
  const exactLimitPng = makeValidPngOfExactSize(MAX_IMAGE_BYTES);
  const passRes = validateImageBytes(exactLimitPng, {
    fileName: 'exact10mb.png',
    declaredMimeType: 'image/png',
  });
  assert.equal(passRes.ok, true);

  const overLimitPng = makeValidPngOfExactSize(MAX_IMAGE_BYTES + 1);
  const failRes = validateImageBytes(overLimitPng, {
    fileName: 'over10mb.png',
    declaredMimeType: 'image/png',
  });
  assert.equal(failRes.ok, false);
  if (!failRes.ok) {
    assert.equal(failRes.code, 'FILE_TOO_LARGE');
  }
});

// ---------------------------------------------------------------------------
// 6. 5-Image Maximum & 6-Image Rejection + Total Inline Payload Cap
// ---------------------------------------------------------------------------

test('accepts up to 5 images per message and rejects 6 images', () => {
  const pngB64 = encodeBytesToBase64(makeValidPngBytes());
  const jpgB64 = encodeBytesToBase64(makeValidJpegBytes());
  const webpB64 = encodeBytesToBase64(makeValidWebpBytes());

  const fiveImages = [
    { fileName: 'img1.png', mimeType: 'image/png', data: pngB64 },
    { fileName: 'img2.jpg', mimeType: 'image/jpeg', data: jpgB64 },
    { fileName: 'img3.webp', mimeType: 'image/webp', data: webpB64 },
    { fileName: 'img4.png', mimeType: 'image/png', data: pngB64 },
    { fileName: 'img5.jpg', mimeType: 'image/jpeg', data: jpgB64 },
  ];
  assert.equal(fiveImages.length, MAX_IMAGES_PER_MESSAGE);

  const fiveRes = validateServerImageAttachments(fiveImages);
  assert.equal(fiveRes.ok, true);
  if (fiveRes.ok) {
    assert.equal(fiveRes.value.length, 5);
  }

  const sixImages = [
    ...fiveImages,
    { fileName: 'img6.png', mimeType: 'image/png', data: pngB64 },
  ];
  const sixRes = validateServerImageAttachments(sixImages);
  assert.equal(sixRes.ok, false);
  if (!sixRes.ok) {
    assert.equal(sixRes.code, 'TOO_MANY_IMAGES');
  }
});

test('rejects combined multi-image inline payload exceeding 20 MB server budget', () => {
  const sevenMbPng = makeValidPngOfExactSize(7 * 1024 * 1024);
  const sevenMbB64 = encodeBytesToBase64(sevenMbPng);

  // 3 * 7 MB = 21 MB > 20 MB combined cap
  const res = validateServerImageAttachments([
    { fileName: 'a.png', mimeType: 'image/png', data: sevenMbB64 },
    { fileName: 'b.png', mimeType: 'image/png', data: sevenMbB64 },
    { fileName: 'c.png', mimeType: 'image/png', data: sevenMbB64 },
  ]);
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'PAYLOAD_TOO_LARGE');
  }
});

// ---------------------------------------------------------------------------
// 7. Server Request Validation, Multimodal Payload Construction & Prompt Parity
// ---------------------------------------------------------------------------

test('validateChatRequest + buildGeminiContents constructs multi-image inlineData parts and image-only defaults', () => {
  const pngB64 = encodeBytesToBase64(makeValidPngBytes());
  const jpgB64 = encodeBytesToBase64(makeValidJpegBytes());

  // Image-only message (empty text) defaults to Android prompt and auto-adds MULTIMODAL_MATH_VISION_RULES
  const validated = validateChatRequest({
    chatType: 'mathematics',
    history: [{ role: 'user', content: 'Earlier question' }],
    message: '   ',
    images: [
      { fileName: 'eq1.png', mimeType: 'image/png', data: pngB64 },
      { fileName: 'tri.jpg', mimeType: 'image/jpeg', data: jpgB64 },
    ],
  });

  assert.equal(validated.ok, true);
  if (!validated.ok) return;

  assert.equal(
    validated.value.message,
    'Please analyze the attached file(s) clearly and helpfully.'
  );
  assert.ok(validated.value.systemInstruction.includes(MULTIMODAL_MATH_VISION_RULES));
  assert.equal(validated.value.images.length, 2);

  const contents = buildGeminiContents(
    validated.value.history,
    validated.value.message,
    validated.value.images
  );
  assert.equal(contents.length, 2);

  const userTurn = contents[1];
  assert.equal(userTurn.role, 'user');
  assert.equal(userTurn.parts.length, 3);
  assert.deepEqual(userTurn.parts[0], {
    inlineData: { data: pngB64, mimeType: 'image/png' },
  });
  assert.deepEqual(userTurn.parts[1], {
    inlineData: { data: jpgB64, mimeType: 'image/jpeg' },
  });
  assert.deepEqual(userTurn.parts[2], {
    text: 'Please analyze the attached file(s) clearly and helpfully.',
  });
});

test('server-side validation rejects spoofed non-image payloads even with valid MIME claim', () => {
  const htmlB64 = Buffer.from('<html><body><script>alert(1)</script></body></html>').toString(
    'base64'
  );
  const res = validateChatRequest({
    chatType: 'science',
    message: 'Solve this',
    images: [{ fileName: 'spoof.png', mimeType: 'image/png', data: htmlB64 }],
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'UNSUPPORTED_FORMAT');
  }
});

test('multimodal prompt composition preserves exact Subject teacher prompt, math vision rules, and project context isolation', () => {
  const mathSubject = getSubjectById('mathematics');
  const validatedGeneral = validateChatRequest({
    chatType: 'mathematics',
    message: 'Solve the attached problem',
    images: [
      {
        fileName: 'problem.png',
        mimeType: 'image/png',
        data: encodeBytesToBase64(makeValidPngBytes()),
      },
    ],
  });
  assert.equal(validatedGeneral.ok, true);
  if (!validatedGeneral.ok) return;

  // Exact subject teacher prompt + multimodal math vision rules, NO project instructions
  assert.ok(validatedGeneral.value.systemInstruction.includes(mathSubject.systemPrompt));
  assert.ok(validatedGeneral.value.systemInstruction.includes(MULTIMODAL_MATH_VISION_RULES));
  assert.equal(
    validatedGeneral.value.systemInstruction.includes(PROJECT_INSTRUCTIONS_HEADER),
    false
  );

  // Project chat includes project instructions & retrieved context alongside vision rules
  const validatedProject = validateChatRequest({
    chatType: 'mathematics',
    message: 'Solve this using our project rubric',
    projectInstructions: 'Always verify units and show a final boxed answer.',
    projectRetrievedContext: '[Source: rubric.txt]\nShow every algebraic step.',
    images: [
      {
        fileName: 'problem.png',
        mimeType: 'image/png',
        data: encodeBytesToBase64(makeValidPngBytes()),
      },
    ],
  });
  assert.equal(validatedProject.ok, true);
  if (!validatedProject.ok) return;

  assert.ok(validatedProject.value.systemInstruction.includes(mathSubject.systemPrompt));
  assert.ok(validatedProject.value.systemInstruction.includes(MULTIMODAL_MATH_VISION_RULES));
  assert.ok(validatedProject.value.systemInstruction.includes(PROJECT_INSTRUCTIONS_HEADER));
  assert.ok(
    validatedProject.value.systemInstruction.includes(
      'Always verify units and show a final boxed answer.'
    )
  );
  assert.ok(
    validatedProject.value.systemInstruction.includes('Show every algebraic step.')
  );
});
