import { useCallback, useState } from "react"
import { env } from "@/app/config/env"
import { uploadToCloudinary, type CloudinaryUploadResult } from "@/services/upload/cloudinary"

export type UploadOutcome =
  | { ok: true; secureUrl: string; result: CloudinaryUploadResult }
  | { ok: false; message: string }

/**
 * File → Cloudinary upload with in-flight state. Files are uploaded through the
 * backend-signed Cloudinary flow; the resolved `secureUrl` is what callers
 * should persist.
 *
 * Against local data there is no backend to sign the request, so the file is kept in memory
 * instead and its object URL is returned. The attachment behaves normally while the session
 * lasts; reopening the workspace later only keeps the file name, because the object URL is
 * scoped to the page that created it.
 */
export function useCloudinaryUpload(options: { folder?: string } = {}) {
  const [uploading, setUploading] = useState(false)
  const folder = options.folder

  const upload = useCallback(
    async (file: File): Promise<UploadOutcome> => {
      setUploading(true)
      try {
        if (env.VITE_ENABLE_MOCKS) {
          const secureUrl = URL.createObjectURL(file)
          return {
            ok: true,
            secureUrl,
            result: {
              secureUrl,
              publicId: `local/${folder ?? "uploads"}/${file.name}`,
              resourceType: "auto",
              format: file.type || undefined,
              bytes: file.size,
            },
          }
        }
        const result = await uploadToCloudinary(file, { folder })
        return { ok: true, secureUrl: result.secureUrl, result }
      } catch (error) {
        return {
          ok: false,
          message: error instanceof Error ? error.message : "The upload failed. Please try again.",
        }
      } finally {
        setUploading(false)
      }
    },
    [folder],
  )

  return { upload, uploading }
}
