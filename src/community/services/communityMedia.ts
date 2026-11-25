import { supabase } from "../../lib/supabaseClient";

export type CommunityMediaKind = "image" | "video";

export type UploadedCommunityMedia = {
  url: string;
  kind: CommunityMediaKind;
};

const MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const VIDEO_TYPES = new Set(["video/mp4", "video/webm"]);

function client() {
  if (!supabase) throw new Error("Community is unavailable right now.");
  return supabase;
}

function extensionFor(file: File, kind: CommunityMediaKind): string {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) return fromName;
  if (kind === "video") return file.type === "video/webm" ? "webm" : "mp4";
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  if (file.type === "image/gif") return "gif";
  return "jpg";
}

export function mediaKindForFile(file: File): CommunityMediaKind | null {
  if (IMAGE_TYPES.has(file.type)) return "image";
  if (VIDEO_TYPES.has(file.type)) return "video";
  return null;
}

/** Upload to the public community-media bucket. Path is scoped to the signed-in user. */
export async function uploadCommunityMedia(file: File): Promise<UploadedCommunityMedia> {
  const kind = mediaKindForFile(file);
  if (!kind) throw new Error("Use a photo (JPG, PNG, WebP, GIF) or a short MP4/WebM video.");
  if (file.size > MAX_BYTES) throw new Error("Keep media under 5 MB.");

  const { data: sessionData } = await client().auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error("Sign in to continue.");

  const path = `${userId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${extensionFor(file, kind)}`;
  const { error } = await client().storage.from("community-media").upload(path, file, {
    cacheControl: "3600",
    contentType: file.type,
    upsert: false,
  });
  if (error) {
    if (/Bucket not found|not found/i.test(error.message)) {
      throw new Error("Photo upload is not ready yet. Run the community media migration first.");
    }
    if (/row-level security|policy/i.test(error.message)) {
      throw new Error("Accept the community guidelines before uploading media.");
    }
    throw new Error(error.message || "Could not upload that file.");
  }

  const { data } = client().storage.from("community-media").getPublicUrl(path);
  if (!data.publicUrl) throw new Error("Could not get a public link for that upload.");
  return { url: data.publicUrl, kind };
}
