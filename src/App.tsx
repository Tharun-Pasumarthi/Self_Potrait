import { useCallback, useEffect, useRef, useState } from 'react';
import { Bookmark, QrCode, Share2, Sparkles } from 'lucide-react';
import { people as defaultPeople, Person } from './data/names';
import { FaceRegion } from './engine/FaceDetector';
import { ParticleEngine } from './engine/ParticleEngine';
import { exportPortraitPng, recordPortraitVideo } from './engine/PortraitExport';
import {
  deleteAudioBlob,
  getAudioBlob,
  saveAudioBlob,
} from './engine/AudioStorage';
import {
  buildCloudPortraitUrl,
  fetchPortraitFromCloud,
  publishPortraitToCloud,
  readCloudPortraitId,
} from './engine/PortraitCloud';
import {
  copyTextSafely,
  createOptimizedShareUrl,
  readSavedPortraitId,
  readSharedPortrait,
} from './engine/PortraitShare';
import {
  SavedPortraitRecord,
  deleteSavedPortrait,
  generateSavedPortraitId,
  getSavedPortrait,
  listSavedPortraits,
  savePortraitRecord,
} from './engine/SavedPortraits';
import { useAnimation } from './hooks/useAnimation';
import { ParticleCanvas } from './components/ParticleCanvas';
import { IntroScene } from './components/IntroScene';
import { FinalScene } from './components/FinalScene';
import { ExperienceControls } from './components/ExperienceControls';
import { NameSearch } from './components/NameSearch';
import { CustomAudioSelection, PortraitCreator } from './components/PortraitCreator';
import { SavedPortraitsPanel } from './components/SavedPortraitsPanel';
import { QrCodeModal } from './components/QrCodeModal';

interface InitialPortraitState {
  people: Person[];
  image?: string;
  isCustom: boolean;
  savedId: string | null;
  shareUrl: string | null;
  audioUrl?: string;
  hasLocalAudio?: boolean;
}

function resolveInitialPortrait(): InitialPortraitState {
  const hash = window.location.hash;
  const shared = readSharedPortrait(hash);
  if (shared) {
    return {
      people: shared.people,
      image: shared.image,
      isCustom: true,
      savedId: null,
      shareUrl: window.location.href,
      audioUrl: shared.audioUrl,
      hasLocalAudio: false,
    };
  }

  const savedId = readSavedPortraitId(hash);
  if (savedId) {
    const record = getSavedPortrait(savedId);
    if (record) {
      return {
        people: record.people,
        image: record.image,
        isCustom: true,
        savedId: record.id,
        shareUrl: record.shareUrl,
        audioUrl: record.audioUrl,
        hasLocalAudio: record.hasLocalAudio,
      };
    }
  }

  return {
    people: defaultPeople,
    image: undefined,
    isCustom: false,
    savedId: null,
    shareUrl: null,
  };
}

export function App() {
  const [initialPortrait] = useState<InitialPortraitState>(() => resolveInitialPortrait());
  const [people, setPeople] = useState<Person[]>(initialPortrait.people);
  const [portraitImage, setPortraitImage] = useState<string | undefined>(initialPortrait.image);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(initialPortrait.savedId);
  const [activeShareUrl, setActiveShareUrl] = useState<string | null>(initialPortrait.shareUrl);
  const [activeAudioUrl, setActiveAudioUrl] = useState<string | undefined>(initialPortrait.audioUrl);
  const activeBlobUrlRef = useRef<string | null>(null);
  const [savedRecords, setSavedRecords] = useState<SavedPortraitRecord[]>(() => listSavedPortraits());
  const [isCreatorOpen, setIsCreatorOpen] = useState(false);
  const [isSavedOpen, setIsSavedOpen] = useState(false);
  const [isCustomPortrait, setIsCustomPortrait] = useState(initialPortrait.isCustom);
  const [shareMessage, setShareMessage] = useState('');
  const [faceRegions, setFaceRegions] = useState<FaceRegion[]>([]);
  const [glyphCount, setGlyphCount] = useState(0);
  const [isFreeExplore, setIsFreeExplore] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [recordingProgress, setRecordingProgress] = useState(0);
  const [qrTarget, setQrTarget] = useState<{
    title: string;
    url: string;
    image: string;
    people: Person[];
    audioUrl?: string;
    savedId?: string | null;
  } | null>(null);
  const recordingAbortRef = useRef<AbortController | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);
  const dragLastRef = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const engineRef = useRef<ParticleEngine | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isProgrammaticScrollRef = useRef(false);

  const [selectedPersonIdx, setSelectedPersonIdx] = useState<number | null>(null);
  const [occurrenceIndex, setOccurrenceIndex] = useState(0);
  const [occurrenceCount, setOccurrenceCount] = useState(0);

  const handleReplayCanvas = useCallback(() => {
    setSelectedPersonIdx(null);
    setOccurrenceIndex(0);
    setOccurrenceCount(0);
    if (scrollContainerRef.current) {
      isProgrammaticScrollRef.current = true;
      scrollContainerRef.current.scrollTop = 0;
      requestAnimationFrame(() => {
        isProgrammaticScrollRef.current = false;
      });
    }
    engineRef.current?.reset();
  }, []);

  const {
    managerRef,
    uiState,
    syncFromSnapshot,
    setPortraitScrollProgress,
    resumePortraitAutoTour,
    skipIntro,
    replay,
    togglePause,
    toggleSound,
    toggleFullscreen,
    jumpToScene,
    setAudioSource,
    setAudioErrorHandler,
  } = useAnimation(handleReplayCanvas);

  const revokeActiveBlobUrl = useCallback(() => {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }
  }, []);

  const applyRecordAudio = useCallback(
    async (record: { id?: string | null; audioUrl?: string; hasLocalAudio?: boolean }) => {
      revokeActiveBlobUrl();
      if (record.hasLocalAudio && record.id) {
        const stored = await getAudioBlob(record.id);
        if (stored) {
          const blobUrl = URL.createObjectURL(stored.blob);
          activeBlobUrlRef.current = blobUrl;
          setAudioSource(blobUrl);
          return;
        }
      }
      setAudioSource(record.audioUrl ?? null);
    },
    [revokeActiveBlobUrl, setAudioSource],
  );

  useEffect(() => {
    setAudioErrorHandler((msg) => setShareMessage(msg));
    void applyRecordAudio({
      id: initialPortrait.savedId,
      audioUrl: initialPortrait.audioUrl,
      hasLocalAudio: initialPortrait.hasLocalAudio,
    });
    return () => revokeActiveBlobUrl();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load shared portrait from Vercel Blob when URL contains ?p=<id>
  useEffect(() => {
    const cloudId = readCloudPortraitId(window.location.search);
    if (!cloudId) return;

    let cancelled = false;
    setShareMessage('Loading shared portrait...');
    void fetchPortraitFromCloud(cloudId).then((record) => {
      if (cancelled) return;
      if (!record) {
        setShareMessage('Shared portrait not found.');
        return;
      }

      const shortUrl = buildCloudPortraitUrl(record.id);
      setPeople(record.people);
      setPortraitImage(record.image);
      setIsCustomPortrait(true);
      setActiveShareUrl(shortUrl);
      setActiveAudioUrl(record.audioUrl);
      setFaceRegions([]);
      setGlyphCount(0);
      setSelectedPersonIdx(null);
      setOccurrenceIndex(0);
      setOccurrenceCount(0);
      engineRef.current?.setSearchTarget(null);
      void applyRecordAudio({ id: null, audioUrl: record.audioUrl, hasLocalAudio: false });

      // Cache locally in Saved for convenient reuse & QR access
      const localId = `cloud-${record.id}`;
      const saved = savePortraitRecord({
        id: localId,
        cloudId: record.id,
        title: record.title ?? `Shared portrait · ${record.id}`,
        createdAt: Date.now(),
        image: record.image,
        people: record.people,
        shareUrl: shortUrl,
        audioUrl: record.audioUrl,
        audioName: record.audioUrl ? 'Custom audio URL' : undefined,
      });
      setSavedRecords(saved.records);
      if (saved.saved) setActiveSavedId(localId);

      replay(true);
      setShareMessage(record.title ? `Opened "${record.title}"` : 'Shared portrait loaded');
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyUrlHashSafely = useCallback((urlOrHash: string, fallbackId?: string) => {
    try {
      window.history.replaceState(null, '', urlOrHash);
    } catch {
      if (fallbackId) {
        try {
          window.history.replaceState(null, '', `#saved=${fallbackId}`);
        } catch {
          // ignore history errors
        }
      }
    }
  }, []);

  const handleCreatePortrait = useCallback(
    (
      nextPeople: Person[],
      image: string,
      title?: string,
      audio?: CustomAudioSelection,
    ) => {
      setPeople(nextPeople);
      setPortraitImage(image);
      setIsCustomPortrait(true);
      setIsCreatorOpen(false);
      setSelectedPersonIdx(null);
      setOccurrenceIndex(0);
      setOccurrenceCount(0);
      setFaceRegions([]);
      setGlyphCount(0);
      engineRef.current?.setSearchTarget(null);
      replay(true);
      setShareMessage('Creating & saving link...');

      // Immediately activate chosen audio for playback
      revokeActiveBlobUrl();
      if (audio?.file) {
        const blobUrl = URL.createObjectURL(audio.file);
        activeBlobUrlRef.current = blobUrl;
        setActiveAudioUrl(undefined);
        setAudioSource(blobUrl);
      } else if (audio?.url) {
        setActiveAudioUrl(audio.url);
        setAudioSource(audio.url);
      } else {
        setActiveAudioUrl(undefined);
        setAudioSource(null);
      }

      void (async () => {
        try {
          const defaultTitle =
            title ||
            `Portrait · ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;

          // 1. Try publishing to Vercel Blob for a short unique ?p=<id> link & scannable QR
          const cloud = await publishPortraitToCloud({
            image,
            people: nextPeople,
            title: defaultTitle,
            audioUrl: audio?.url,
          });

          // 2. Fallback to compressed inline #portrait= hash if cloud isn't configured (e.g. local dev)
          const share = cloud
            ? {
                url: cloud.url,
                length: cloud.url.length,
                compressed: true,
                isLocalhost: window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1',
              }
            : await createOptimizedShareUrl(image, nextPeople, undefined, audio?.url);

          const id = cloud ? `cloud-${cloud.id}` : generateSavedPortraitId();

          let hasLocalAudio = false;
          if (audio?.file) {
            hasLocalAudio = await saveAudioBlob(id, audio.file, audio.file.name);
          }

          const saved = savePortraitRecord({
            id,
            cloudId: cloud?.id,
            title: defaultTitle,
            createdAt: Date.now(),
            image,
            people: nextPeople,
            shareUrl: share.url,
            audioName: audio?.name,
            audioUrl: audio?.url,
            hasLocalAudio,
          });
          setSavedRecords(saved.records);
          setActiveSavedId(saved.saved ? id : null);
          setActiveShareUrl(share.url);

          // Use the clean short ?p=<id> URL whenever available!
          if (cloud) {
            applyUrlHashSafely(cloud.url);
          } else if (saved.saved) {
            applyUrlHashSafely(`#saved=${id}`);
          } else if (share.url.length <= 64_000) {
            applyUrlHashSafely(share.url);
          }

          if (!saved.saved && saved.error) {
            setShareMessage(`Link ready (not saved: ${saved.error})`);
          } else if (cloud) {
            setShareMessage('Unique link & QR code ready');
          } else if (audio?.file && !hasLocalAudio) {
            setShareMessage('Portrait saved (audio kept for this session)');
          } else if (share.isLocalhost) {
            setShareMessage('Saved · deploy to Vercel for unique QR links');
          } else {
            setShareMessage('Portrait saved & link ready');
          }
        } catch (error) {
          setActiveShareUrl(null);
          setShareMessage(error instanceof Error ? error.message : 'Could not create a share link.');
        }
      })();
    },
    [applyUrlHashSafely, replay, revokeActiveBlobUrl, setAudioSource],
  );

  const handleShare = useCallback(async () => {
    if (!portraitImage) return;
    try {
      let url = activeShareUrl;
      let isLocal = false;
      let warning: string | undefined;

      if (!url) {
        const share = await createOptimizedShareUrl(
          portraitImage,
          people,
          undefined,
          activeAudioUrl,
        );
        url = share.url;
        isLocal = share.isLocalhost;
        warning = share.warning;
        setActiveShareUrl(url);
      } else {
        try {
          const parsed = new URL(url);
          isLocal =
            parsed.hostname === 'localhost' ||
            parsed.hostname === '127.0.0.1' ||
            parsed.hostname === '::1';
        } catch {
          isLocal = false;
        }
      }

      // Ensure shared portrait is also saved for future reuse
      if (!activeSavedId) {
        const id = generateSavedPortraitId();
        const saved = savePortraitRecord({
          id,
          title: `Shared portrait · ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
          createdAt: Date.now(),
          image: portraitImage,
          people,
          shareUrl: url,
          audioUrl: activeAudioUrl,
          audioName: activeAudioUrl ? 'Custom audio URL' : undefined,
        });
        setSavedRecords(saved.records);
        if (saved.saved) {
          setActiveSavedId(id);
        }
      }

      // Native share only handles reasonably short public HTTPS links reliably
      const canUseNativeShare =
        typeof navigator.share === 'function' &&
        window.isSecureContext &&
        !isLocal &&
        url.length <= 8_000;

      if (canUseNativeShare) {
        try {
          await navigator.share({ title: 'A portrait of our people', url });
          setShareMessage('Shared & saved');
          return;
        } catch (error) {
          if (error instanceof Error && error.name === 'AbortError') return;
          // Fall through to clipboard copy below
        }
      }

      const copied = await copyTextSafely(url);
      if (copied) {
        if (isLocal) {
          setShareMessage('Copied & saved (localhost only)');
        } else if (warning) {
          setShareMessage(`Copied & saved · ${Math.round(url.length / 1000)} KB`);
        } else {
          setShareMessage('Share link copied & saved');
        }
      } else {
        if (url.length <= 64_000) {
          applyUrlHashSafely(url);
        }
        setShareMessage('Open Saved to copy the link');
      }
    } catch (error) {
      setShareMessage(error instanceof Error ? error.message : 'Could not share this portrait.');
    }
  }, [activeAudioUrl, activeSavedId, activeShareUrl, applyUrlHashSafely, people, portraitImage]);

  const handleOpenSavedPortrait = useCallback(
    (record: SavedPortraitRecord) => {
      setPeople(record.people);
      setPortraitImage(record.image);
      setIsCustomPortrait(true);
      setActiveSavedId(record.id);
      setActiveShareUrl(record.shareUrl);
      setActiveAudioUrl(record.audioUrl);
      setIsSavedOpen(false);
      setSelectedPersonIdx(null);
      setOccurrenceIndex(0);
      setOccurrenceCount(0);
      setFaceRegions([]);
      setGlyphCount(0);
      engineRef.current?.setSearchTarget(null);
      applyUrlHashSafely(`#saved=${record.id}`);
      void applyRecordAudio(record);
      replay(true);
      setShareMessage(`Opened "${record.title}"`);
    },
    [applyRecordAudio, applyUrlHashSafely, replay],
  );

  const handleDeleteSavedPortrait = useCallback(
    (id: string) => {
      void deleteAudioBlob(id);
      const next = deleteSavedPortrait(id);
      setSavedRecords(next);
      if (activeSavedId === id) {
        setActiveSavedId(null);
      }
    },
    [activeSavedId],
  );

  // Sync portrait when hash changes in the same tab (e.g. pasting a #portrait= or #saved= link)
  useEffect(() => {
    const onHashChange = () => {
      const next = resolveInitialPortrait();
      if (!next.isCustom) return;
      setPeople(next.people);
      setPortraitImage(next.image);
      setIsCustomPortrait(true);
      setActiveSavedId(next.savedId);
      setActiveShareUrl(next.shareUrl);
      setActiveAudioUrl(next.audioUrl);
      setSelectedPersonIdx(null);
      setOccurrenceIndex(0);
      setOccurrenceCount(0);
      engineRef.current?.setSearchTarget(null);
      void applyRecordAudio({
        id: next.savedId,
        audioUrl: next.audioUrl,
        hasLocalAudio: next.hasLocalAudio,
      });
      replay(true);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [applyRecordAudio, replay]);

  // Wire search occurrence counter, live portrait metadata, and explore mode callbacks
  useEffect(() => {
    engineRef.current?.setOnSearchMatchCount(setOccurrenceCount);
    engineRef.current?.setOnPortraitMeta(({ faces, glyphCount: nextGlyphs }) => {
      setFaceRegions(faces);
      setGlyphCount(nextGlyphs);
    });
    engineRef.current?.setOnFreeExploreChange(setIsFreeExplore);
  }, []);

  // Abort any in-progress video recording on unmount
  useEffect(() => {
    return () => {
      recordingAbortRef.current?.abort();
    };
  }, []);

  const handleExportPng = useCallback(async () => {
    const renderData = engineRef.current?.getPortraitRenderData();
    if (!renderData) {
      setShareMessage('Portrait is still loading...');
      return;
    }
    setIsExportingPng(true);
    try {
      const currentRecord = activeSavedId
        ? savedRecords.find((r) => r.id === activeSavedId)
        : undefined;
      const result = await exportPortraitPng(
        renderData,
        currentRecord?.title ?? 'One unforgettable journey',
      );
      setShareMessage(`Saved PNG (${result.width}×${result.height})`);
    } catch (error) {
      setShareMessage(error instanceof Error ? error.message : 'PNG export failed.');
    } finally {
      setIsExportingPng(false);
    }
  }, [activeSavedId, savedRecords]);

  const handleToggleRecordVideo = useCallback(async () => {
    if (isRecordingVideo) {
      recordingAbortRef.current?.abort();
      return;
    }
    const engine = engineRef.current;
    if (!engine) return;

    const controller = new AbortController();
    recordingAbortRef.current = controller;
    setIsRecordingVideo(true);
    setRecordingProgress(0);
    setSelectedPersonIdx(null);
    setOccurrenceIndex(0);
    engine.setSearchTarget(null);
    engine.setRecordingMode(true);
    replay(true);
    setShareMessage('Recording journey video...');

    try {
      const currentRecord = activeSavedId
        ? savedRecords.find((r) => r.id === activeSavedId)
        : undefined;
      const result = await recordPortraitVideo(engine.getCanvas(), {
        durationMs: 16_000,
        endHoldMs: 1_800,
        maxDurationMs: 45_000,
        fps: 30,
        title: currentRecord?.title ?? 'one-unforgettable-journey',
        signal: controller.signal,
        getProgress: () => managerRef.current.getSnapshot().portraitBuildProgress,
        onProgress: setRecordingProgress,
      });
      setShareMessage(`Video saved (${Math.round(result.sizeBytes / 1024)} KB)`);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setShareMessage('Video recording cancelled');
      } else {
        setShareMessage(error instanceof Error ? error.message : 'Video export failed.');
      }
    } finally {
      engine.setRecordingMode(false);
      recordingAbortRef.current = null;
      setIsRecordingVideo(false);
      setRecordingProgress(0);
    }
  }, [activeSavedId, isRecordingVideo, replay, savedRecords]);

  const handleShowActiveQr = useCallback(() => {
    if (!portraitImage) return;
    const currentRecord = activeSavedId
      ? savedRecords.find((r) => r.id === activeSavedId)
      : undefined;
    const url = activeShareUrl ?? window.location.href;
    setQrTarget({
      title: currentRecord?.title ?? 'One unforgettable journey',
      url,
      image: portraitImage,
      people,
      audioUrl: activeAudioUrl,
      savedId: activeSavedId,
    });
  }, [activeAudioUrl, activeSavedId, activeShareUrl, people, portraitImage, savedRecords]);

  const handleUpgradeQrToCloudLink = useCallback(async (): Promise<string | null> => {
    if (!qrTarget) return null;
    const cloud = await publishPortraitToCloud({
      image: qrTarget.image,
      people: qrTarget.people,
      title: qrTarget.title,
      audioUrl: qrTarget.audioUrl,
    });
    if (!cloud) return null;

    // Persist the short unique URL back into the saved record & active state
    if (qrTarget.savedId) {
      const existing = getSavedPortrait(qrTarget.savedId);
      if (existing) {
        const updated = savePortraitRecord({
          ...existing,
          cloudId: cloud.id,
          shareUrl: cloud.url,
        });
        setSavedRecords(updated.records);
      }
    }
    if (qrTarget.savedId === activeSavedId) {
      setActiveShareUrl(cloud.url);
      applyUrlHashSafely(cloud.url);
    }
    setQrTarget((prev) => (prev ? { ...prev, url: cloud.url } : prev));
    return cloud.url;
  }, [activeSavedId, applyUrlHashSafely, qrTarget]);

  const handleResetExplore = useCallback(() => {
    engineRef.current?.exitFreeExplore();
  }, []);

  const handleCanvasWheel = useCallback((event: React.WheelEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    if (!engine) return;
    // Zoom smoothly on trackpad pinch (ctrlKey) or whenever already in explore mode
    if (event.ctrlKey || event.metaKey || engine.isFreeExplore()) {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.0028);
      engine.zoomAtScreenPoint(factor, event.clientX, event.clientY);
    }
  }, []);

  const handleOverlayPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    if (!engine) return;
    activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    engine.setPointer(event.clientX, event.clientY, true);

    if (activePointersRef.current.size === 2) {
      const [a, b] = Array.from(activePointersRef.current.values());
      pinchDistRef.current = Math.hypot(a.x - b.x, a.y - b.y);
      dragLastRef.current = null;
    } else if (activePointersRef.current.size === 1) {
      dragLastRef.current = { x: event.clientX, y: event.clientY };

      // Double-tap / double-click zoom toggle
      const now = performance.now();
      const prev = lastTapRef.current;
      if (prev && now - prev.time < 300 && Math.hypot(event.clientX - prev.x, event.clientY - prev.y) < 30) {
        engine.toggleZoomAtPoint(event.clientX, event.clientY);
        lastTapRef.current = null;
      } else {
        lastTapRef.current = { time: now, x: event.clientX, y: event.clientY };
      }
    }
  }, []);

  const handleOverlayPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setPointer(event.clientX, event.clientY, true);

    if (!activePointersRef.current.has(event.pointerId)) return;
    activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (activePointersRef.current.size === 2) {
      const [a, b] = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5;
      if (pinchDistRef.current && pinchDistRef.current > 8) {
        const factor = dist / pinchDistRef.current;
        engine.zoomAtScreenPoint(factor, midX, midY);
      }
      pinchDistRef.current = dist;
    } else if (activePointersRef.current.size === 1 && engine.isFreeExplore() && dragLastRef.current) {
      const dx = event.clientX - dragLastRef.current.x;
      const dy = event.clientY - dragLastRef.current.y;
      dragLastRef.current = { x: event.clientX, y: event.clientY };
      engine.panByScreenDelta(dx, dy);
    }
  }, []);

  const handleOverlayPointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(event.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchDistRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      dragLastRef.current = null;
    }
  }, []);

  // Reset scroll when entering Portrait stage
  useEffect(() => {
    if (uiState.scene === 'portrait' && scrollContainerRef.current) {
      isProgrammaticScrollRef.current = true;
      scrollContainerRef.current.scrollTop = 0;
      requestAnimationFrame(() => {
        isProgrammaticScrollRef.current = false;
      });
    }
  }, [uiState.scene]);

  const handleScroll = useCallback(() => {
    if (isProgrammaticScrollRef.current) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 0) return;
    const progress = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
    setPortraitScrollProgress(progress);
  }, [setPortraitScrollProgress]);

  const handleSeekProgress = useCallback(
    (progress: number) => {
      setSelectedPersonIdx(null);
      setOccurrenceIndex(0);
      engineRef.current?.setSearchTarget(null);
      engineRef.current?.exitFreeExplore();
      setPortraitScrollProgress(progress);
      const el = scrollContainerRef.current;
      if (el) {
        const maxScroll = el.scrollHeight - el.clientHeight;
        isProgrammaticScrollRef.current = true;
        el.scrollTop = maxScroll * progress;
        requestAnimationFrame(() => {
          isProgrammaticScrollRef.current = false;
        });
      }
    },
    [setPortraitScrollProgress],
  );

  const handleSelectPerson = useCallback(
    (personIdx: number) => {
      if (uiState.scene === 'intro') {
        skipIntro();
      }
      setSelectedPersonIdx(personIdx);
      setOccurrenceIndex(0);
      engineRef.current?.setOnSearchMatchCount(setOccurrenceCount);
      engineRef.current?.setSearchTarget(personIdx, 0);
    },
    [uiState.scene, skipIntro],
  );

  const handleCycleOccurrence = useCallback(
    (delta: number) => {
      if (selectedPersonIdx === null || occurrenceCount <= 0) return;
      const nextOcc =
        (occurrenceIndex + delta + occurrenceCount) % occurrenceCount;
      setOccurrenceIndex(nextOcc);
      engineRef.current?.setSearchTarget(selectedPersonIdx, nextOcc);
    },
    [selectedPersonIdx, occurrenceCount, occurrenceIndex],
  );

  const handleClearSearch = useCallback(() => {
    setSelectedPersonIdx(null);
    setOccurrenceIndex(0);
    setOccurrenceCount(0);
    engineRef.current?.setSearchTarget(null);
  }, []);

  const searchedName =
    selectedPersonIdx !== null ? people[selectedPersonIdx]?.name ?? null : null;

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-[#050505] select-none">
      {/* Interactive HTML5 Canvas typographic portrait engine */}
      <ParticleCanvas
        people={people}
        portraitImage={portraitImage}
        managerRef={managerRef}
        engineRef={engineRef}
        onFrameSync={syncFromSnapshot}
      />

      <div className="fixed right-4 top-4 z-30 flex items-center gap-2 sm:right-6 sm:top-5">
        {shareMessage && (
          <span role="status" className="max-w-48 text-right text-[10px] text-white/75 sm:max-w-xs sm:text-xs">
            {shareMessage}
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            setSavedRecords(listSavedPortraits());
            setIsSavedOpen(true);
          }}
          aria-label="Open saved portraits"
          title="Saved portraits & links"
          className="relative flex h-10 items-center gap-1.5 border border-white/15 bg-black/50 px-2.5 text-[10px] font-medium tracking-[0.1em] text-white/80 uppercase backdrop-blur-md transition-colors hover:border-amber-200/50 hover:text-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-200 sm:px-3 sm:text-xs"
        >
          <Bookmark className="h-3.5 w-3.5 text-amber-200" />
          <span className="hidden sm:inline">Saved</span>
          {savedRecords.length > 0 && (
            <span className="rounded-full bg-amber-200/20 px-1.5 font-mono text-[9px] text-amber-200">
              {savedRecords.length}
            </span>
          )}
        </button>
        {isCustomPortrait && (
          <>
            <button
              type="button"
              onClick={handleShowActiveQr}
              aria-label="Show QR code for this portrait"
              title="QR code"
              className="flex h-10 w-10 items-center justify-center border border-white/15 bg-black/50 text-white/80 backdrop-blur-md transition-colors hover:border-amber-200/50 hover:text-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-200"
            >
              <QrCode className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="Share this portrait"
              title="Share & copy link"
              className="flex h-10 w-10 items-center justify-center border border-white/15 bg-black/50 text-white/80 backdrop-blur-md transition-colors hover:border-pink-200/50 hover:text-pink-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-200"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => { setShareMessage(''); setIsCreatorOpen(true); }}
          className="inline-flex h-10 items-center gap-2 border border-pink-100/25 bg-[#171114]/85 px-3 text-[10px] font-medium tracking-[0.1em] text-[#fff8f2]/90 uppercase shadow-lg backdrop-blur-md transition-colors hover:border-pink-100/55 hover:bg-[#26161c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-200 sm:px-4 sm:text-xs"
        >
          <Sparkles className="h-3.5 w-3.5 text-pink-200" />
          <span>Create portrait</span>
        </button>
      </div>

      {isCreatorOpen && (
        <PortraitCreator onClose={() => setIsCreatorOpen(false)} onCreate={handleCreatePortrait} />
      )}

      {isSavedOpen && (
        <SavedPortraitsPanel
          records={savedRecords}
          activeId={activeSavedId}
          onClose={() => setIsSavedOpen(false)}
          onOpen={handleOpenSavedPortrait}
          onShowQr={(record) =>
            setQrTarget({
              title: record.title,
              url: record.shareUrl,
              image: record.image,
              people: record.people,
              audioUrl: record.audioUrl,
              savedId: record.id,
            })
          }
          onDelete={handleDeleteSavedPortrait}
        />
      )}

      {qrTarget && (
        <QrCodeModal
          title={qrTarget.title}
          url={qrTarget.url}
          onUpgradeToCloudLink={handleUpgradeQrToCloudLink}
          onClose={() => setQrTarget(null)}
        />
      )}

      {/* Native Scroll Scrubbing Track + Pinch-to-Zoom & Drag Pan */}
      {uiState.scene === 'portrait' && (
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          onWheel={handleCanvasWheel}
          onPointerMove={handleOverlayPointerMove}
          onPointerDown={handleOverlayPointerDown}
          onPointerUp={handleOverlayPointerUp}
          onPointerCancel={handleOverlayPointerUp}
          onPointerLeave={(e) => {
            handleOverlayPointerUp(e);
            engineRef.current?.setPointer(-9999, -9999, false);
          }}
          aria-label="Scroll to tour, or pinch and drag to explore the typographic portrait"
          className={`fixed inset-0 z-10 overflow-y-auto overscroll-y-contain ${
            isFreeExplore ? 'touch-none cursor-grab active:cursor-grabbing overflow-y-hidden' : ''
          }`}
        >
          <div className="h-[260dvh] w-full" aria-hidden="true" />
        </div>
      )}

      {/* Scene 1: Cinematic Introduction */}
      <IntroScene
        visible={uiState.scene === 'intro'}
        lineIndex={uiState.introLineIndex}
        onSkip={skipIntro}
      />

      {/* Search any friend's name directly on the portrait */}
      <NameSearch
        people={people}
        selectedIndex={selectedPersonIdx}
        occurrenceIndex={occurrenceIndex}
        occurrenceCount={occurrenceCount}
        onSelectPerson={handleSelectPerson}
        onCycleOccurrence={handleCycleOccurrence}
        onClear={handleClearSearch}
      />

      {/* Scene 2: Portrait Camera HUD, Milestones & Final Reveal */}
      <FinalScene
        isPortraitScene={uiState.scene === 'portrait'}
        buildProgress={uiState.portraitBuildProgress}
        messageVisible={uiState.finalMessageVisible}
        isSearching={selectedPersonIdx !== null}
        searchedName={searchedName}
        nameCount={people.length}
        glyphCount={glyphCount}
        faceRegions={faceRegions}
        isFreeExplore={isFreeExplore}
        onResetExplore={handleResetExplore}
        onSeekProgress={handleSeekProgress}
        onReplay={() => replay(false)}
      />

      {/* Minimal Floating Controls */}
      <ExperienceControls
        scene={uiState.scene}
        isPaused={uiState.isPaused}
        soundEnabled={uiState.soundEnabled}
        isFullscreen={uiState.isFullscreen}
        isExportingPng={isExportingPng}
        isRecordingVideo={isRecordingVideo}
        recordingProgress={recordingProgress}
        onTogglePause={() => {
          if (uiState.scene === 'portrait' && uiState.isPaused) {
            resumePortraitAutoTour();
          } else {
            togglePause();
          }
        }}
        onReplay={() => replay(false)}
        onToggleSound={toggleSound}
        onToggleFullscreen={toggleFullscreen}
        onExportPng={() => void handleExportPng()}
        onToggleRecordVideo={() => void handleToggleRecordVideo()}
        onJumpToScene={jumpToScene}
      />

      {/* Accessible representation of every unique person */}
      <section className="sr-only" aria-label="Included friends and members">
        <h2>One Unforgettable Journey — All Names</h2>
        <ul>
          {people.map((person) => (
            <li key={person.id}>{person.name}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}

export default App;
