import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from '../../images/check.js'
import { createUploadToken } from '../../images/uploads.js'
import { limited, text, toolError, type ToolDeps } from './result.js'

export function registerCreateImageUpload(
  server: McpServer,
  { limiter, uploadOrigin, now }: ToolDeps
) {
  server.registerTool(
    'create_image_upload',
    {
      description:
        'Get a one-time link to upload an image (PNG, JPEG or WebP, at most 800 KB) that you have as a file. Within 10 minutes, PUT the raw file bytes to uploadUrl with the given Content-Type header (for example: curl -sS --fail -X PUT -H "Content-Type: image/webp" --data-binary @hero.webp "<uploadUrl>"). The PUT answers with { url, sha256, contentType, bytes, status }; use url unchanged as an Image node\'s src. Each link works once, even when the upload fails; a file over 800 KB gets 413, so compress it and ask for a new link.',
      inputSchema: z.object({
        contentType: z
          .enum(IMAGE_TYPES)
          .describe('The image type: image/png, image/jpeg or image/webp. It must match the file.'),
      }),
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    limited(limiter, 'Failed to create an image upload', async ({ contentType }) => {
      if (!uploadOrigin) return toolError('Internal error')
      const { token, expiresAt } = await createUploadToken(contentType, now())
      return text(
        JSON.stringify({
          uploadUrl: `${uploadOrigin}/uploads/${token}`,
          method: 'PUT',
          headers: { 'Content-Type': contentType },
          maxBytes: MAX_IMAGE_BYTES,
          expiresAt: expiresAt.toISOString(),
        })
      )
    })
  )
}
