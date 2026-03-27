// Lists video files from Azure Blob Storage container folders.
// The blob container has public read access, so we use the Blob Storage REST API directly.
//
// Folder structure: videos/epi/, videos/parking/, videos/walkway/, videos/waste/, videos/zones-dangereuses/
// Set VITE_VIDEOS_BLOB_URL in .env to the full container URL, e.g.:
//   https://stalexsysgitex2026vid.blob.core.windows.net/videos

const BLOB_BASE = (import.meta.env.VITE_VIDEOS_BLOB_URL ?? '').replace(/\/$/, '');

export interface BlobVideo {
  name: string;      // display name (e.g. "chantier_demo.mp4")
  url: string;       // full blob URL for playback
}

/**
 * List all .mp4/.webm/.avi videos in a blob "folder" (prefix).
 * Uses the Blob Storage List Blobs REST API with XML response.
 */
export async function listVideos(folder: string): Promise<BlobVideo[]> {
  if (!BLOB_BASE) return [];

  const listUrl = `${BLOB_BASE}?restype=container&comp=list&prefix=${encodeURIComponent(folder + '/')}`;
  const res = await fetch(listUrl);
  if (!res.ok) return [];

  const xml = await res.text();
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'application/xml');
  const blobs = doc.querySelectorAll('Blob > Name');

  const videos: BlobVideo[] = [];
  blobs.forEach((node) => {
    const fullName = node.textContent ?? '';
    if (fullName.endsWith('.keep')) return;
    if (!/\.(mp4|webm|avi|mov|mkv)$/i.test(fullName)) return;

    const fileName = fullName.split('/').pop() ?? fullName;
    videos.push({
      name: fileName,
      url: `${BLOB_BASE}/${fullName}`,
    });
  });

  return videos;
}
