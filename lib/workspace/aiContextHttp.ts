import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { parseAiContextImportInput } from '@/lib/workspace/validation'
import type { AiContextImportInput } from '@/lib/workspace/types'

function decodeBase64(value: string): Uint8Array {
  try {
    return Uint8Array.from(Buffer.from(value, 'base64'))
  } catch {
    throw new WorkspaceValidationError(['fileBase64 must be valid base64.'])
  }
}

export async function readAiContextImportRequest(request: Request): Promise<AiContextImportInput> {
  const contentType = request.headers.get('content-type') || ''
  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData()
    const file = form.get('file')
    const bytes = file instanceof File ? new Uint8Array(await file.arrayBuffer()) : null
    return parseAiContextImportInput({
      provider: form.get('provider'),
      filename: file instanceof File ? file.name : form.get('filename'),
      text: form.get('text'),
      bytes,
    })
  }

  let body: unknown = null
  try {
    body = await request.json()
  } catch {
    body = null
  }
  const record = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {}
  const fileBase64 = typeof record.fileBase64 === 'string' ? record.fileBase64.trim() : ''
  return parseAiContextImportInput({
    provider: record.provider,
    filename: record.filename,
    text: record.text,
    bytes: fileBase64 ? decodeBase64(fileBase64) : null,
  })
}

export function bakeryIdFromAiContextBody(value: unknown): unknown {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>).bakeryId : undefined
}
