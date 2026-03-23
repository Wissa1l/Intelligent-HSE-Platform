// Service simulé pour la détection EPI (mock)

export async function detectEPI(imageBlob: Blob, cameraId?: string, watchedEpis?: string[]) {
  const formData = new FormData();
  formData.append('file', imageBlob, 'image.jpg');

  // Adapter l'URL si le backend tourne ailleurs
  const response = await fetch('http://localhost:8000/detect/', {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw new Error('Erreur lors de la détection EPI');
  }
  const data = await response.json();
  return data;
}
