/**
 * Spec-compliant binary padding utilities for exact file-size increase targets.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Inserts one or more valid JPEG COM (0xFF 0xFE) segments right after SOI (0xFF 0xD8).
 */
export async function padJpegToSize(blob: Blob, targetBytes: number): Promise<Blob> {
  if (blob.size >= targetBytes) return blob;

  const src = new Uint8Array(await blob.arrayBuffer());
  if (src.length < 2 || src[0] !== 0xff || src[1] !== 0xd8) {
    return blob;
  }

  let needed = targetBytes - src.length;
  const segments: Uint8Array[] = [];
  const maxPayloadPerSegment = 65533 - 4; // 0xFF 0xFE + 2-byte length

  while (needed > 0) {
    if (needed <= 4) {
      // Minimum COM segment is 4 bytes (FF FE 00 02)
      const seg = new Uint8Array(4);
      seg[0] = 0xff;
      seg[1] = 0xfe;
      seg[2] = 0x00;
      seg[3] = 0x02;
      segments.push(seg);
      needed = 0;
    } else {
      const payloadLen = Math.min(needed - 4, maxPayloadPerSegment);
      const segLen = payloadLen + 2;
      const seg = new Uint8Array(payloadLen + 4);
      seg[0] = 0xff;
      seg[1] = 0xfe;
      seg[2] = (segLen >> 8) & 0xff;
      seg[3] = segLen & 0xff;
      seg.fill(0x20, 4); // spaces
      segments.push(seg);
      needed -= seg.length;
    }
  }

  const totalExtra = segments.reduce((acc, s) => acc + s.length, 0);
  const out = new Uint8Array(src.length + totalExtra);
  out.set(src.subarray(0, 2), 0);

  let offset = 2;
  for (const seg of segments) {
    out.set(seg, offset);
    offset += seg.length;
  }
  out.set(src.subarray(2), offset);

  return new Blob([out], { type: 'image/jpeg' });
}

/**
 * Inserts a valid PNG tEXt chunk right before the final IEND chunk.
 */
export async function padPngToSize(blob: Blob, targetBytes: number): Promise<Blob> {
  if (blob.size >= targetBytes) return blob;

  const src = new Uint8Array(await blob.arrayBuffer());
  const iendOffset = src.length - 12;
  if (
    iendOffset < 8 ||
    src[iendOffset + 4] !== 0x49 ||
    src[iendOffset + 5] !== 0x45 ||
    src[iendOffset + 6] !== 0x4e ||
    src[iendOffset + 7] !== 0x44
  ) {
    return blob;
  }

  const needed = targetBytes - src.length;
  const keyword = new TextEncoder().encode('Comment\0');
  // Chunk overhead: 4 (length) + 4 (type) + 4 (crc) = 12 bytes
  const dataLen = Math.max(keyword.length, needed - 12);
  const chunk = new Uint8Array(12 + dataLen);

  // Length (big-endian)
  chunk[0] = (dataLen >>> 24) & 0xff;
  chunk[1] = (dataLen >>> 16) & 0xff;
  chunk[2] = (dataLen >>> 8) & 0xff;
  chunk[3] = dataLen & 0xff;

  // Type: tEXt
  chunk[4] = 0x74;
  chunk[5] = 0x45;
  chunk[6] = 0x58;
  chunk[7] = 0x74;

  // Data: keyword + spaces
  chunk.set(keyword, 8);
  chunk.fill(0x20, 8 + keyword.length, 8 + dataLen);

  // CRC32 over type + data
  const crc = crc32(chunk.subarray(4, 8 + dataLen));
  chunk[8 + dataLen] = (crc >>> 24) & 0xff;
  chunk[9 + dataLen] = (crc >>> 16) & 0xff;
  chunk[10 + dataLen] = (crc >>> 8) & 0xff;
  chunk[11 + dataLen] = crc & 0xff;

  const out = new Uint8Array(src.length + chunk.length);
  out.set(src.subarray(0, iendOffset), 0);
  out.set(chunk, iendOffset);
  out.set(src.subarray(iendOffset), iendOffset + chunk.length);

  return new Blob([out], { type: 'image/png' });
}

/**
 * Appends a valid PDF comment block before %%EOF so file size reaches targetBytes.
 */
export function padPdfToSize(pdfBytes: Uint8Array, targetBytes: number): Uint8Array {
  if (pdfBytes.length >= targetBytes) return pdfBytes;

  const needed = targetBytes - pdfBytes.length;
  // Build comment block: "\n% " + '0's + "\n"
  const prefix = new TextEncoder().encode('\n% ');
  const suffix = new TextEncoder().encode('\n');
  const overhead = prefix.length + suffix.length;
  const fillCount = Math.max(0, needed - overhead);
  const commentBlock = new Uint8Array(overhead + fillCount);
  commentBlock.set(prefix, 0);
  commentBlock.fill(0x30, prefix.length, prefix.length + fillCount);
  commentBlock.set(suffix, prefix.length + fillCount);

  // Find last %%EOF
  const tailSearchStart = Math.max(0, pdfBytes.length - 1024);
  const tailText = new TextDecoder('latin1').decode(pdfBytes.subarray(tailSearchStart));
  const eofRelIdx = tailText.lastIndexOf('%%EOF');

  if (eofRelIdx !== -1) {
    const eofIdx = tailSearchStart + eofRelIdx;
    const out = new Uint8Array(pdfBytes.length + commentBlock.length);
    out.set(pdfBytes.subarray(0, eofIdx), 0);
    out.set(commentBlock, eofIdx);
    out.set(pdfBytes.subarray(eofIdx), eofIdx + commentBlock.length);
    return out;
  }

  const out = new Uint8Array(pdfBytes.length + commentBlock.length);
  out.set(pdfBytes, 0);
  out.set(commentBlock, pdfBytes.length);
  return out;
}
