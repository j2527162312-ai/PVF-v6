import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Folder, 
  Image as ImageIcon, 
  Play, 
  RefreshCw, 
  Clock, 
  AlertCircle,
  Heart,
  ChevronDown,
  Check,
  Volume2,
  VolumeX,
  Maximize,
  Minimize
} from 'lucide-react';
import { Album, MediaItem, GalleryResponse } from './types';

export default function App() {
  const [data, setData] = useState<GalleryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  
  // Navigation & active state
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>('all');
  const [activeItem, setActiveItem] = useState<MediaItem | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  
  // Favorites storage
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('dg_favorites') || '[]');
    } catch {
      return [];
    }
  });

  // Keep favorites persisted
  useEffect(() => {
    localStorage.setItem('dg_favorites', JSON.stringify(favorites));
  }, [favorites]);

  const [timeAgo, setTimeAgo] = useState<string>('');

  // Fetch data
  const fetchGallery = async (force: boolean = false) => {
    try {
      if (force) {
        setSyncing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      const url = `/api/gallery${force ? '?force=true' : ''}`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error('Failed to retrieve media library. Ensure folder is publicly shared.');
      }
      
      const resData: GalleryResponse = await res.json();
      setData(resData);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Error occurred while loading Google Drive library');
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  };

  useEffect(() => {
    fetchGallery();

    // Auto-sync in the background every 3 minutes
    const syncInterval = setInterval(() => {
      // Pass true to trigger a server-side force-refresh of Google Drive cache
      fetchGallery(true);
    }, 180000);

    return () => clearInterval(syncInterval);
  }, []);

  // Toggle Fullscreen function
  const triggerFullscreen = () => {
    const docEl = document.documentElement;
    if (!document.fullscreenElement && 
        !(document as any).webkitFullscreenElement && 
        !(document as any).mozFullScreenElement && 
        !(document as any).msFullscreenElement) {
      
      const req = docEl.requestFullscreen || 
                  (docEl as any).webkitRequestFullscreen || 
                  (docEl as any).mozRequestFullScreen || 
                  (docEl as any).msRequestFullscreen;
                  
      if (req) {
        req.call(docEl)
          .then(() => setIsFullscreen(true))
          .catch((err) => console.log('Fullscreen failed:', err));
      }
    } else {
      const exit = document.exitFullscreen || 
                   (document as any).webkitExitFullscreen || 
                   (document as any).mozCancelFullScreen || 
                   (document as any).msExitFullscreen;
                   
      if (exit) {
        exit.call(document)
          .then(() => setIsFullscreen(false))
          .catch((err) => console.log('Exit fullscreen failed:', err));
      }
    }
  };

  // Immediate full-screen trigger on user touch/tap to comply with browser gesture mandates
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(
        !!(document.fullscreenElement || 
           (document as any).webkitFullscreenElement || 
           (document as any).mozFullScreenElement || 
           (document as any).msFullscreenElement)
      );
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    const tryFullscreenImmediate = () => {
      const docEl = document.documentElement;
      const req = docEl.requestFullscreen || 
                  (docEl as any).webkitRequestFullscreen || 
                  (docEl as any).mozRequestFullScreen || 
                  (docEl as any).msRequestFullscreen;
      if (req && !document.fullscreenElement) {
        req.call(docEl)
          .then(() => {
            console.log('Immediate gesture fullscreen enabled!');
            cleanupGestureListeners();
          })
          .catch(err => {
            console.log('User interaction pending for fullscreen:', err);
          });
      }
    };

    const cleanupGestureListeners = () => {
      document.removeEventListener('click', tryFullscreenImmediate);
      document.removeEventListener('touchstart', tryFullscreenImmediate);
      document.removeEventListener('touchend', tryFullscreenImmediate);
    };

    document.addEventListener('click', tryFullscreenImmediate);
    document.addEventListener('touchstart', tryFullscreenImmediate);
    document.addEventListener('touchend', tryFullscreenImmediate);

    // Prompt right away on mount in case environment lets it pass
    tryFullscreenImmediate();

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
      cleanupGestureListeners();
    };
  }, []);

  // Format Sync Age info
  useEffect(() => {
    if (!data?.cachedAt) return;
    
    const updateTimeAgo = () => {
      const cachedTime = new Date(data.cachedAt).getTime();
      const diffSecs = Math.floor((Date.now() - cachedTime) / 1000);
      
      if (diffSecs < 10) setTimeAgo('just now');
      else if (diffSecs < 60) setTimeAgo(`${diffSecs}s ago`);
      else if (diffSecs < 3600) setTimeAgo(`${Math.floor(diffSecs / 60)}m ago`);
      else setTimeAgo(`${Math.floor(diffSecs / 3600)}h ago`);
    };

    updateTimeAgo();
    const interval = setInterval(updateTimeAgo, 5000);
    return () => clearInterval(interval);
  }, [data?.cachedAt]);

  // Combined flat list of all items
  const activeMediaListAll = useMemo(() => {
    if (!data) return [];
    const allMedia = Object.values(data.media).flat() as MediaItem[];
    const seen = new Set<string>();
    return allMedia.filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [data]);

  // Generate Favorite items list
  const favoriteMedia = useMemo(() => {
    return activeMediaListAll.filter(item => favorites.includes(item.id));
  }, [activeMediaListAll, favorites]);

  // Filter items based on selected album or album folders
  const activeMediaList = useMemo(() => {
    if (!data) return [];
    if (selectedAlbumId === 'all') {
      return activeMediaListAll;
    }
    if (selectedAlbumId === 'favorites') {
      return favoriteMedia;
    }
    return data.media[selectedAlbumId] || [];
  }, [data, selectedAlbumId, activeMediaListAll, favoriteMedia]);

  const currentAlbumName = useMemo(() => {
    if (selectedAlbumId === 'all') return 'All Media';
    if (selectedAlbumId === 'favorites') return 'Favorites';
    return data?.albums.find(a => a.id === selectedAlbumId)?.name || 'Playlist';
  }, [selectedAlbumId, data]);

  // Handle auto-active state when categories/folders are modified
  useEffect(() => {
    if (activeMediaList.length > 0) {
      setActiveItem(activeMediaList[0]);
    } else {
      setActiveItem(null);
    }
  }, [selectedAlbumId, data]);

  // Auto scroll to top of feed when selectedAlbumId changes
  useEffect(() => {
    const timer = setTimeout(() => {
      const container = document.getElementById('vertical-feed');
      if (container) {
        container.scrollTop = 0;
      }
    }, 50);
    return () => clearTimeout(timer);
  }, [selectedAlbumId]);

  // Setup vertical observer to automatically set active item on scroll snapshot
  useEffect(() => {
    const container = document.getElementById('vertical-feed');
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const itemId = entry.target.getAttribute('data-id');
            const item = activeMediaList.find(m => m.id === itemId);
            if (item) {
              setActiveItem(item);
            }
          }
        });
      },
      {
        root: container,
        threshold: 0.60, // requires 60% visibility to register active snap
      }
    );

    const children = container.querySelectorAll('[data-feed-item]');
    children.forEach((child) => observer.observe(child));

    return () => {
      observer.disconnect();
    };
  }, [activeMediaList]);

  // Drive picture sharp sizing helper - Always uses the robust googleusercontent CDN url instead of drive.google.com fallback to bypass CORS/iframe cookie blocks!
  const getMediaUrl = (item: MediaItem, size: number = 600) => {
    if (!item.thumbnail) {
      return `https://drive.google.com/thumbnail?id=${item.id}&sz=w${size}`;
    }
    // If it's a googleusercontent CDN link, it contains "=s" or similar size parameters at the end
    if (item.thumbnail.includes('googleusercontent.com') || item.thumbnail.includes('lh3.google.com')) {
      const scaleIndex = item.thumbnail.lastIndexOf('=');
      if (scaleIndex !== -1) {
        return item.thumbnail.substring(0, scaleIndex) + `=s${size}`;
      }
    }
    // Safeguard fallback that also has a search replacement
    const matchesMatch = item.thumbnail.match(/=s\d+/);
    if (matchesMatch) {
      return item.thumbnail.replace(/=s\d+/, `=s${size}`);
    }
    return item.thumbnail;
  };

  // Clean raw drive titles nicely
  const cleanTitle = (title: string) => {
    const withoutExt = title.substring(0, title.lastIndexOf('.')) || title;
    return withoutExt
      .replace(/[_-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const toggleFavorite = (itemId: string) => {
    setFavorites(prev => {
      if (prev.includes(itemId)) {
        return prev.filter(id => id !== itemId);
      } else {
        return [...prev, itemId];
      }
    });
  };

  const handleMediaSelect = (item: MediaItem) => {
    setActiveItem(item);
    const element = document.getElementById(`feed-item-${item.id}`);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-[#080808] text-white font-sans selection:bg-white/20 flex items-center justify-center sm:py-6 overflow-hidden">
      
      {/* 
        PREMIUM RESPONSIVE smartphone wrapper!
        On desktop, mock a modern device display centered perfectly.
        On phone, render smooth edge-to-edge content matching native screen height perfectly.
      */}
      <div className="w-full max-w-md h-screen sm:h-[90vh] sm:max-h-[880px] bg-[#0c0c0c] sm:rounded-[36px] sm:border-[6px] sm:border-neutral-800 shadow-[0_25px_80px_-15px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden relative">
        <div className="atmosphere pointer-events-none" />

        {/* Core Media Display Workspace */}
        {loading && !data ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#0d0d0d]">
            <RefreshCw className="w-6 h-6 text-neutral-600 animate-spin mb-3" />
            <p className="text-xs text-neutral-400 font-medium font-sans">Syncing workspace...</p>
          </div>
        ) : error ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-[#0d0d0d] space-y-4">
            <AlertCircle className="w-8 h-8 text-rose-500" />
            <div>
              <h3 className="font-sans font-semibold text-rose-200 text-xs">Drive Sync Interrupted</h3>
              <p className="text-[10px] text-neutral-500 mt-1 max-w-xs leading-relaxed">
                Ensure this Google Drive folder is publicly viewable.
              </p>
            </div>
            <button 
              onClick={() => fetchGallery(false)}
              className="bg-white/10 hover:bg-white/15 text-white border border-white/5 font-semibold text-xs px-3 py-1.5 rounded-xl transition cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <div className="flex-1 w-full h-full relative bg-black overflow-hidden flex flex-col">
            
            {/* 1. Elegant Custom Dropdown overlay (Replaces chips rail) */}
            <div className="absolute top-4 left-4 z-40">
              <div className="relative">
                <button
                  onClick={() => setDropdownOpen(!dropdownOpen)}
                  className="bg-black/35 backdrop-blur-md border border-white/[0.08] px-3.5 py-1.5 rounded-full text-[11px] font-bold text-white shadow-xl flex items-center space-x-1.5 hover:bg-black/55 transition cursor-pointer active:scale-95"
                >
                  <span className="tracking-wide uppercase text-[10px] text-zinc-300 mr-0.5">ALBUMS:</span>
                  <span>{currentAlbumName}</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${dropdownOpen ? 'rotate-180' : ''}`} />
                  {syncing && (
                    <RefreshCw className="w-3 h-3 text-rose-400 animate-spin ml-1.5" />
                  )}
                </button>

                <AnimatePresence>
                  {dropdownOpen && (
                    <>
                      {/* Global invisible dismiss backdrop */}
                      <div 
                        className="fixed inset-0 z-45 cursor-default" 
                        onClick={() => setDropdownOpen(false)} 
                      />
                      <motion.div
                        initial={{ opacity: 0, y: -8, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="absolute left-0 mt-2 w-48 rounded-xl bg-black/85 backdrop-blur-lg border border-white/[0.08] shadow-[0_12px_32px_rgba(0,0,0,0.65)] py-1.5 z-50 overflow-hidden"
                      >
                        <button
                          onClick={() => {
                            setSelectedAlbumId('all');
                            setDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3.5 py-2 text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                            selectedAlbumId === 'all' 
                              ? 'bg-white/10 text-white font-bold' 
                              : 'text-neutral-400 hover:text-white hover:bg-white/5'
                          }`}
                        >
                          <span>All Media ({activeMediaListAll.length})</span>
                          {selectedAlbumId === 'all' && <Check className="w-3.5 h-3.5 text-white" />}
                        </button>

                        <button
                          onClick={() => {
                            setSelectedAlbumId('favorites');
                            setDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3.5 py-2 text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                            selectedAlbumId === 'favorites' 
                              ? 'bg-rose-500/15 text-rose-400 font-bold' 
                              : 'text-neutral-400 hover:text-white hover:bg-white/5'
                          }`}
                        >
                          <span className="flex items-center space-x-1.5">
                            <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
                            <span>Favorites ({favoriteMedia.length})</span>
                          </span>
                          {selectedAlbumId === 'favorites' && <Check className="w-3.5 h-3.5 text-rose-400" />}
                        </button>

                        {data?.albums.map((album) => {
                          const cnt = data.media[album.id]?.length || 0;
                          const isSel = selectedAlbumId === album.id;
                          return (
                            <button
                              key={album.id}
                              onClick={() => {
                                setSelectedAlbumId(album.id);
                                setDropdownOpen(false);
                              }}
                              className={`w-full text-left px-3.5 py-2 text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                                isSel 
                                  ? 'bg-white/10 text-white font-bold' 
                                  : 'text-neutral-400 hover:text-white hover:bg-white/5'
                              }`}
                            >
                              <span className="truncate max-w-[125px]">{album.name} ({cnt})</span>
                              {isSel && <Check className="w-3.5 h-3.5 text-white" />}
                            </button>
                          );
                        })}
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* 1.5 Header Buttons (Opposite dropdown) */}
            {activeItem && (
              <div className="absolute top-4 right-4 z-40 flex items-center space-x-1.5">
                {activeItem.type === 'video' && (
                  <button
                    onClick={() => setIsMuted(!isMuted)}
                    className="bg-black/35 backdrop-blur-md hover:bg-black/55 active:scale-95 border border-white/[0.08] p-2.5 rounded-full shadow-xl transition pointer-events-auto cursor-pointer flex items-center justify-center"
                    title={isMuted ? "Unmute Video" : "Mute Video"}
                  >
                    {isMuted ? (
                      <VolumeX className="w-4 h-4 text-red-400" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-emerald-400" />
                    )}
                  </button>
                )}

                <button
                  onClick={triggerFullscreen}
                  className="bg-black/35 backdrop-blur-md hover:bg-black/55 active:scale-95 border border-white/[0.08] p-2.5 rounded-full shadow-xl transition pointer-events-auto cursor-pointer flex items-center justify-center"
                  title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
                >
                  {isFullscreen ? (
                    <Minimize className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Maximize className="w-4 h-4 text-white/70 hover:text-white" />
                  )}
                </button>

                <button
                  onClick={() => toggleFavorite(activeItem.id)}
                  className="bg-black/35 backdrop-blur-md hover:bg-black/55 active:scale-95 border border-white/[0.08] p-2.5 rounded-full shadow-xl transition pointer-events-auto cursor-pointer flex items-center justify-center"
                  title={favorites.includes(activeItem.id) ? "Remove from Favorites" : "Save to Favorites"}
                >
                  <Heart 
                    className={`w-4 h-4 transition duration-200 ${
                      favorites.includes(activeItem.id) 
                        ? 'text-red-500 fill-red-500 scale-110 filter drop-shadow-[0_0_5px_rgba(239,68,68,0.55)]' 
                        : 'text-white/70 hover:text-white'
                    }`} 
                  />
                </button>
              </div>
            )}

            {/* 2. PORTRAIT VIEWER: FULL-SCREEN snapping video/media player backstage (zero gaps, zero border, zero rounded) */}
            <div className="absolute inset-0 w-full h-full z-0 bg-black overflow-hidden flex items-center justify-center">
              {activeMediaList.length === 0 ? (
                <div className="w-full h-full bg-[#0a0a0a] flex flex-col items-center justify-center text-center p-6 space-y-2">
                  <ImageIcon className="w-8 h-8 text-neutral-700" />
                  <p className="text-xs text-neutral-500 font-sans tracking-wide">No media items in this list</p>
                </div>
              ) : (
                <div 
                  id="vertical-feed"
                  className="w-full h-full overflow-y-auto snap-y snap-mandatory no-scrollbar"
                  style={{ scrollbarWidth: 'none' }}
                >
                  {activeMediaList.map((item) => {
                    const isActive = activeItem?.id === item.id;
                    
                    return (
                      <div
                        key={item.id}
                        id={`feed-item-${item.id}`}
                        data-id={item.id}
                        data-feed-item
                        className="relative w-full h-full shrink-0 snap-start bg-[#050505] overflow-hidden flex items-center justify-center"
                      >
                        {/* Immersive blurred copy for visual aesthetics */}
                        <img 
                          src={getMediaUrl(item, 150)} 
                          alt="" 
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover filter blur-3xl opacity-30 select-none pointer-events-none"
                        />

                        {/* Interactive active media vs static thumbnail fallback */}
                        {isActive ? (
                          item.type === 'video' ? (
                            <div 
                              onClick={() => setIsMuted(prev => !prev)}
                              className="w-full h-full relative z-10 bg-[#050505] flex items-center justify-center overflow-hidden cursor-pointer group"
                            >
                              <video
                                key={item.id}
                                ref={(el) => {
                                  if (el) {
                                    el.muted = isMuted;
                                    el.play().catch((err) => {
                                      console.log("Autoplay failed, playing muted:", err);
                                      el.muted = true;
                                      el.play().catch(e => console.log("Muted autoplay failed:", e));
                                    });
                                  }
                                }}
                                src={`/api/video/${item.id}`}
                                className="w-full h-full object-cover relative z-10 select-none pointer-events-none"
                                loop
                                playsInline
                              />
                              {/* Visual overlay indicator of speaker state on hover or tap */}
                              <div className="absolute inset-x-0 bottom-16 flex justify-center z-20 pointer-events-none opacity-0 group-hover:opacity-100 transition duration-300">
                                <div className="bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-full text-[10px] font-bold text-white flex items-center space-x-1 border border-white/15">
                                  {isMuted ? (
                                    <>
                                      <VolumeX className="w-3 h-3 text-red-400" />
                                      <span>TAP TO UNMUTE</span>
                                    </>
                                  ) : (
                                    <>
                                      <Volume2 className="w-3 h-3 text-emerald-400" />
                                      <span>SOUND ON</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <img
                              src={getMediaUrl(item, 1200)}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover relative z-10 select-none pointer-events-none animate-ken-burns"
                            />
                          )
                        ) : (
                          <img
                            src={getMediaUrl(item, 600)}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover relative z-10 opacity-75 select-none pointer-events-none"
                          />
                        )}

                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3. GALLERY SLIDER SECTION AT THE BOTTOM - Floating Clean overlay without background */}
            <div className="absolute bottom-2 inset-x-2 z-30">
              
              {/* HORIZONTAL SWIPABLE PORTRAIT RAIL / SLIDER WITH MINIMIZED GAPS */}
              {activeMediaList.length === 0 ? (
                <div className="py-2 text-center text-neutral-400 text-[10px] font-medium bg-black/35 backdrop-blur-md rounded-xl border border-white/5">
                  {selectedAlbumId === 'favorites' ? 'No favorites saved yet. Tap the heart.' : 'Album contains no items.'}
                </div>
              ) : (
                <div className="flex items-center space-x-1 overflow-x-auto py-1 no-scrollbar">
                  {activeMediaList.map((item) => {
                    const isActive = activeItem?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => handleMediaSelect(item)}
                        className={`relative aspect-[3/4] h-14 rounded-lg overflow-hidden shrink-0 transition-all border cursor-pointer ${
                          isActive 
                            ? 'border-white scale-[1.02] ring-1 ring-white/20 shadow-md' 
                            : 'border-white/10 hover:border-white/20'
                        }`}
                      >
                        <img 
                          src={getMediaUrl(item, 200)} 
                          alt="" 
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover select-none pointer-events-none"
                          loading="lazy"
                        />
                        {item.type === 'video' && (
                          <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                            <Play className="w-2.5 h-2.5 text-white fill-white" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

            </div>

          </div>
        )}

      </div>
    </div>
  );
}
