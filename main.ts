import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as crypto from 'node:crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const imagePath = path.join(__dirname, 'entry.png');

function validateAndCopy() {
  if (!fs.existsSync(imagePath)) {
    console.error(`Error: entry.png not found at resolved path: ${imagePath}`);
    process.exit(1);
  }

  const stats = fs.statSync(imagePath);
  const fileSize = stats.size;
  const maxSizeBytes = 1024 * 1024; // 1 MiB

  if (fileSize > maxSizeBytes) {
    console.error(`Error: Image size (${fileSize} bytes) exceeds 1 MiB limit.`);
    process.exit(1);
  }

  const buffer = fs.readFileSync(imagePath);

  let isValid = false;
  let width = 0;
  let height = 0;

  // Check PNG: magic bytes 89 50 4E 47 0D 0A 1A 0A
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(pngMagic)) {
    if (buffer.length >= 24) {
      const chunkType = buffer.subarray(12, 16).toString('ascii');
      if (chunkType === 'IHDR') {
        width = buffer.readUInt32BE(16);
        height = buffer.readUInt32BE(20);
        if (width <= 1024 && height <= 1024) {
          isValid = true;
        } else {
          console.error(`Error: PNG dimensions (${width}x${height}) exceed 1024x1024.`);
          process.exit(1);
        }
      }
    }
  }

  // Check JPEG: SOI marker FF D8
  if (!isValid && buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset < buffer.length) {
      if (buffer[offset] !== 0xff) {
        break;
      }
      while (offset < buffer.length && buffer[offset] === 0xff) {
        offset++;
      }
      if (offset >= buffer.length) break;
      const marker = buffer[offset];
      offset++;

      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        continue;
      }

      if (offset + 2 > buffer.length) break;
      const length = buffer.readUInt16BE(offset);

      if (marker === 0xc0 || marker === 0xc2) {
        if (offset + length >= buffer.length) break;
        height = buffer.readUInt16BE(offset + 3);
        width = buffer.readUInt16BE(offset + 5);
        if (width <= 1024 && height <= 1024) {
          isValid = true;
        } else {
          console.error(`Error: JPEG dimensions (${width}x${height}) exceed 1024x1024.`);
          process.exit(1);
        }
        break;
      }

      offset += length;
    }
  }

  if (!isValid) {
    console.error('Error: Image is neither valid PNG nor valid JPEG within size and dimension limits (<= 1024x1024, <= 1 MiB).');
    process.exit(1);
  }

  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const destPath = path.join(outputDir, 'entry.png');
  fs.copyFileSync(imagePath, destPath);

  const sourceHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const destBuffer = fs.readFileSync(destPath);
  const destHash = crypto.createHash('sha256').update(destBuffer).digest('hex');

  if (sourceHash !== destHash) {
    console.error(`Error: Integrity check failed. SHA-256 mismatch between source (${sourceHash}) and destination (${destHash}).`);
    process.exit(1);
  }

  console.log(`Successfully validated and copied entry.png to ${destPath}`);
}

validateAndCopy();
