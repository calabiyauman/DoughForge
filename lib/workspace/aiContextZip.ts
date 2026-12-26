import { inflateRawSync } from 'zlib'
import { WorkspaceValidationError } from '@/lib/workspace/errors'

const LOCAL_FILE_HEADER = 0x04034b50
const CENTRAL_DIRECTORY = 0x02014b50
const END_OF_CENTRAL_DIRECTORY = 0x06054b50
const MAX_ZIP_ENTRIES = 40
const MAX_UNCOMPRESSED_BYTES = 8_000_000

function readUInt16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8)
}

function readUInt32(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0
}

function decodeName(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/\\/g, '/')
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  const min = Math.max(0, bytes.length - 22 - 65535)
  for (let offset = bytes.length - 22; offset >= min; offset -= 1) {
    if (readUInt32(bytes, offset) === END_OF_CENTRAL_DIRECTORY) return offset
  }
  throw new WorkspaceValidationError(['That ZIP archive could not be read.'])
}

export function isZipArchive(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && readUInt32(bytes, 0) === LOCAL_FILE_HEADER
}

export function extractZipTextFiles(bytes: Uint8Array): Array<{ name: string; text: string }> {
  if (!isZipArchive(bytes)) {
    throw new WorkspaceValidationError(['Upload a JSON export or a ZIP that contains the export JSON.'])
  }
  const eocd = findEndOfCentralDirectory(bytes)
  const entryCount = readUInt16(bytes, eocd + 10)
  const centralOffset = readUInt32(bytes, eocd + 16)
  if (entryCount > MAX_ZIP_ENTRIES) {
    throw new WorkspaceValidationError(['That ZIP has too many files for a bakery context import.'])
  }

  const files: Array<{ name: string; text: string }> = []
  let offset = centralOffset
  for (let index = 0; index < entryCount; index += 1) {
    if (readUInt32(bytes, offset) !== CENTRAL_DIRECTORY) {
      throw new WorkspaceValidationError(['That ZIP archive could not be read.'])
    }
    const compression = readUInt16(bytes, offset + 10)
    const compressedSize = readUInt32(bytes, offset + 20)
    const uncompressedSize = readUInt32(bytes, offset + 24)
    const nameLength = readUInt16(bytes, offset + 28)
    const extraLength = readUInt16(bytes, offset + 30)
    const commentLength = readUInt16(bytes, offset + 32)
    const localOffset = readUInt32(bytes, offset + 42)
    const name = decodeName(bytes.subarray(offset + 46, offset + 46 + nameLength))
    offset += 46 + nameLength + extraLength + commentLength
    if (name.endsWith('/') || uncompressedSize === 0) continue
    if (uncompressedSize > MAX_UNCOMPRESSED_BYTES) {
      throw new WorkspaceValidationError(['An export file inside that ZIP is too large.'])
    }
    if (readUInt32(bytes, localOffset) !== LOCAL_FILE_HEADER) {
      throw new WorkspaceValidationError(['That ZIP archive could not be read.'])
    }
    const localNameLength = readUInt16(bytes, localOffset + 26)
    const localExtraLength = readUInt16(bytes, localOffset + 28)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize)
    let uncompressed: Uint8Array
    switch (compression) {
      case 0:
        uncompressed = compressed
        break
      case 8:
        uncompressed = inflateRawSync(compressed)
        break
      default:
        continue
    }
    const lower = name.toLowerCase()
    if (lower.endsWith('.json') || lower.endsWith('.txt') || lower.endsWith('.md')) {
      files.push({ name, text: new TextDecoder('utf-8', { fatal: false }).decode(uncompressed) })
    }
  }
  if (files.length === 0) {
    throw new WorkspaceValidationError(['That ZIP does not contain a readable JSON or text export.'])
  }
  return files
}
