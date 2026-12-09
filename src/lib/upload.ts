import { api } from "@convex/_generated/api";
import { convex } from "./convex";

/** Upload a file to Convex storage and return its public URL. */
export async function uploadFile(file: File): Promise<string> {
  const postUrl = await convex.mutation(api.files.generateUploadUrl, {});
  const res = await fetch(postUrl, {
    method: "POST",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  const { storageId } = await res.json();
  return await convex.mutation(api.files.saveUpload, { storageId });
}

/** Delete a file previously returned by uploadFile (no-op for other URLs). */
export async function deleteUploadedFile(url: string): Promise<void> {
  await convex.mutation(api.files.removeByUrl, { url });
}
