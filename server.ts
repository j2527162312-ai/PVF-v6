import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { Album, MediaItem, GalleryResponse } from './src/types';

// Native global fetch is available in modern Node.js versions
const ROOT_FOLDER_ID = '1DQ7LOXkdgQRj9f5AYnBT69cNszNWiNVJ';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes cache

let galleryCache: GalleryResponse | null = null;
let lastCachedAt: number = 0;
let isFetchingPool: boolean = false;

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/**
 * Scrapes a public Google Drive folder to get subfolders or files list
 */
async function fetchGoogleDriveFolder(folderId: string): Promise<string> {
  const url = `https://drive.google.com/embeddedfolderview?hl=en&id=${folderId}`;
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch Drive page for id: ${folderId}. Status: ${response.status}`);
  }
  return response.text();
}

/**
 * Parses Drive subfolders (albums) from the root folder Html
 */
function parseAlbums(html: string): Album[] {
  const albums: Album[] = [];
  const folderRegex = /<div class="flip-entry" id="entry-([^"]+)"[^>]*>[\s\S]*?<a href="https:\/\/drive\.google\.com\/drive\/folders\/[^"]+"[^>]*>[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g;
  
  let match;
  while ((match = folderRegex.exec(html)) !== null) {
    albums.push({
      id: match[1],
      name: decodeHtmlEntities(match[2]),
    });
  }
  return albums;
}

/**
 * Parses files (images & videos) from a subfolder's Html page
 */
function parseMediaItems(html: string): MediaItem[] {
  const items: MediaItem[] = [];
  const fileRegex = /<div class="flip-entry" id="entry-([^"]+)"[^>]*>[\s\S]*?<a href="https:\/\/drive\.google\.com\/file\/d\/[^/]+\/view[^"]*"[^>]*>[\s\S]*?<img src="([^"]+)"(?: alt="([^"]*)")?[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g;
  
  const videoExtensions = ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', '3gp', 'flv', 'mpg', 'mpeg', 'wmv'];

  let match;
  while ((match = fileRegex.exec(html)) !== null) {
    const id = match[1];
    const thumbnail = match[2];
    const altText = match[3] || '';
    const title = decodeHtmlEntities(match[4]);
    
    // Determine the type: image or video
    const ext = title.split('.').pop()?.toLowerCase() || '';
    let type: 'image' | 'video' = 'image';
    
    if (
      videoExtensions.includes(ext) || 
      altText.toLowerCase().includes('video') || 
      html.toLowerCase().includes(`/type/video`)
    ) {
      type = 'video';
    }
    
    items.push({
      id,
      title,
      thumbnail,
      type
    });
  }
  return items;
}

/**
 * Fetches and aggregates the entire visual sync gallery
 */
async function buildGallery(): Promise<GalleryResponse> {
  console.log(`[Gallery Sync] Building fresh gallery starting from root: ${ROOT_FOLDER_ID}`);
  
  // 1. Fetch Root Folders
  const rootHtml = await fetchGoogleDriveFolder(ROOT_FOLDER_ID);
  const albums = parseAlbums(rootHtml);
  
  const mediaMap: Record<string, MediaItem[]> = {};
  
  // 2. Fetch files inside each album concurrently
  await Promise.all(
    albums.map(async (album) => {
      try {
        const subHtml = await fetchGoogleDriveFolder(album.id);
        mediaMap[album.id] = parseMediaItems(subHtml);
        console.log(`[Gallery Sync] Successfully synced "${album.name}" containing ${mediaMap[album.id].length} items.`);
      } catch (err: any) {
        console.error(`[Gallery Sync] Error fetching subfolder ${album.name} (${album.id}):`, err.message);
        mediaMap[album.id] = [];
      }
    })
  );

  return {
    albums,
    media: mediaMap,
    cachedAt: new Date().toISOString()
  };
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // JSON parsing and static assets configuration
  app.use(express.json());

  // API Route - Retrieve public gallery categories & files
  app.get('/api/gallery', async (req, res) => {
    const forceRefresh = req.query.force === 'true';
    const now = Date.now();
    
    if (galleryCache && !forceRefresh && (now - lastCachedAt < CACHE_TTL_MS)) {
      return res.json(galleryCache);
    }
    
    if (isFetchingPool) {
      // Return stale cache if already fetching, to prevent overlapping/rate limiting
      if (galleryCache) {
        return res.json(galleryCache);
      }
      // Wait for completion up to 10 seconds
      let attempts = 0;
      while (isFetchingPool && attempts < 20) {
        await new Promise(resolve => setTimeout(resolve, 500));
        attempts++;
      }
      if (galleryCache) {
        return res.json(galleryCache);
      }
    }
    
    try {
      isFetchingPool = true;
      const data = await buildGallery();
      galleryCache = data;
      lastCachedAt = Date.now();
      return res.json(data);
    } catch (err: any) {
      console.error('[API Error] Failed to generate sync gallery:', err);
      return res.status(500).json({ 
        error: 'Failed to retrieve media library from Google Drive', 
        details: err.message,
        fallback: galleryCache // Return cache if available, even if stale
      });
    } finally {
      isFetchingPool = false;
    }
  });

  // API Route - Clear server memory cache manually
  app.post('/api/gallery/refresh', async (req, res) => {
    try {
      isFetchingPool = true;
      const data = await buildGallery();
      galleryCache = data;
      lastCachedAt = Date.now();
      return res.json({ success: true, cachedAt: data.cachedAt, data });
    } catch (err: any) {
      console.error('[API Error] Manual refresh failed:', err);
      return res.status(500).json({ error: err.message });
    } finally {
      isFetchingPool = false;
    }
  });

  // API Route - Robust, seekable Google Drive video streaming proxy to bypass CORS/cookie/range blocks
  app.get('/api/video/:id', async (req, res) => {
    const { id } = req.params;
    const driveUrl = `https://drive.google.com/uc?export=download&id=${id}`;
    
    const requestHeaders: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Safari/537.36',
    };

    if (req.headers.range) {
      requestHeaders['Range'] = req.headers.range;
    }

    try {
      const driveRes = await fetch(driveUrl, {
        headers: requestHeaders,
        redirect: 'follow',
      });

      // Forward headers
      const contentType = driveRes.headers.get('content-type') || 'video/mp4';
      const contentRange = driveRes.headers.get('content-range');
      const contentLength = driveRes.headers.get('content-length');
      const acceptRanges = driveRes.headers.get('accept-ranges') || 'bytes';

      res.status(driveRes.status);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Accept-Ranges', acceptRanges);
      res.setHeader('Cache-Control', 'public, max-age=3600');

      if (contentRange) {
        res.setHeader('Content-Range', contentRange);
      }
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }

      if (driveRes.body) {
        const reader = driveRes.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }
          res.write(value);
        }
        res.end();
      } else {
        res.end();
      }
    } catch (err: any) {
      console.error(`[Video Stream Error] Failed to stream video ${id}:`, err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to access video stream', details: err.message });
      }
    }
  });

  // Vite integration
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] Production Node environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`[Server] Drive Media Gallery running on http://localhost:${PORT}`);
  });
}

startServer();
