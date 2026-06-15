export interface Album {
  id: string;
  name: string;
}

export interface MediaItem {
  id: string;
  title: string;
  thumbnail: string;
  type: 'image' | 'video';
}

export interface GalleryResponse {
  albums: Album[];
  media: Record<string, MediaItem[]>;
  cachedAt: string;
}
