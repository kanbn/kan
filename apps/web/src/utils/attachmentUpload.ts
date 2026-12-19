import { uploadFile } from "~/utils/uploadFile";

export async function uploadAttachment(
  cardPublicId: string,
  file: File,
): Promise<{ publicId: string }> {
  const response = await uploadFile(
    `/cards/${encodeURIComponent(cardPublicId)}/attachments`,
    file,
    file.name,
  );

  if (!response.ok) throw new Error("Upload failed");

  const attachment = (await response.json()) as { publicId?: string };
  if (!attachment.publicId) throw new Error("Invalid upload response");

  return { publicId: attachment.publicId };
}
