import { API_CONFIG } from '@/config/api';

export async function detectEPI(imageBlob: Blob, cameraId?: string, watchedEpis?: string[]) {
  const formData = new FormData();
  formData.append('file', imageBlob, 'image.jpg');

  const url = `${API_CONFIG.epi.baseUrl}${API_CONFIG.epi.endpoints.detect}`;
  const response = await fetch(url, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw new Error('Erreur lors de la détection EPI');
  }
  const data = await response.json();
  return data;
}
