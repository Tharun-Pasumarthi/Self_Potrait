import { useCallback, useEffect, useRef, useState } from 'react';
import { Share2, Sparkles } from 'lucide-react';
import { people as defaultPeople, Person } from './data/names';
import { ParticleEngine } from './engine/ParticleEngine';
import { createPortraitShareUrl, readSharedPortrait } from './engine/PortraitShare';
import { useAnimation } from './hooks/useAnimation';
import { ParticleCanvas } from './components/ParticleCanvas';
import { IntroScene } from './components/IntroScene';
import { FinalScene } from './components/FinalScene';
import { ExperienceControls } from './components/ExperienceControls';
import { NameSearch } from './components/NameSearch';
import { PortraitCreator } from './components/PortraitCreator';

export function App() {
  const [sharedPortrait] = useState(() => readSharedPortrait(window.location.hash));
  const [people, setPeople] = useState<Person[]>(() => sharedPortrait?.people ?? defaultPeople);
  const [portraitImage, setPortraitImage] = useState<string | undefined>(() => sharedPortrait?.image);
  const [isCreatorOpen, setIsCreatorOpen] = useState(false);
  const [isCustomPortrait, setIsCustomPortrait] = useState(() => sharedPortrait !== null);
  const [shareMessage, setShareMessage] = useState('');
  const engineRef = useRef<ParticleEngine | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isProgrammaticScrollRef = useRef(false);

  const [selectedPersonIdx, setSelectedPersonIdx] = useState<number | null>(null);
  const [occurrenceIndex, setOccurrenceIndex] = useState(0);
  const [occurrenceCount, setOccurrenceCount] = useState(0);

  const handleCreatePortrait = useCallback((nextPeople: Person[], image: string) => {
    setPeople(nextPeople);
    setPortraitImage(image);
    setIsCustomPortrait(true);
    setIsCreatorOpen(false);
    setSelectedPersonIdx(null);
    setOccurrenceIndex(0);
    setOccurrenceCount(0);
    engineRef.current?.setSearchTarget(null);
    try {
      const shareUrl = createPortraitShareUrl(image, nextPeople);
      window.history.replaceState(null, '', shareUrl);
      setShareMessage('Portrait link ready to share');
    } catch (error) {
      setShareMessage(error instanceof Error ? error.message : 'Could not create a share link.');
    }
  }, []);

  const handleShare = useCallback(async () => {
    if (!portraitImage) return;
    try {
      const url = createPortraitShareUrl(portraitImage, people);
      window.history.replaceState(null, '', url);
      if (navigator.share) {
        await navigator.share({ title: 'A portrait of our people', url });
        setShareMessage('Shared');
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setShareMessage('Portrait link copied');
      } else {
        setShareMessage('Copy the page address to share this portrait');
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setShareMessage(error instanceof Error ? error.message : 'Could not share this portrait.');
    }
  }, [people, portraitImage]);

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
  } = useAnimation(handleReplayCanvas);

  // Wire search occurrence counter callback
  useEffect(() => {
    engineRef.current?.setOnSearchMatchCount(setOccurrenceCount);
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
          <span role="status" className="max-w-48 text-right text-[10px] text-white/65 sm:max-w-none sm:text-xs">
            {shareMessage}
          </span>
        )}
        {isCustomPortrait && (
          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label="Share this portrait"
            title="Share this portrait"
            className="flex h-10 w-10 items-center justify-center border border-white/15 bg-black/50 text-white/80 backdrop-blur-md transition-colors hover:border-pink-200/50 hover:text-pink-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-200"
          >
            <Share2 className="h-4 w-4" />
          </button>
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

      {/* Native Scroll Scrubbing Track for Portrait Camera Tour */}
      {uiState.scene === 'portrait' && (
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          onPointerMove={(e) => {
            engineRef.current?.setPointer(e.clientX, e.clientY, true);
          }}
          onPointerDown={(e) => {
            engineRef.current?.setPointer(e.clientX, e.clientY, true);
          }}
          onPointerLeave={() => {
            engineRef.current?.setPointer(-9999, -9999, false);
          }}
          aria-label="Scroll or hover to explore the typographic portrait"
          className="fixed inset-0 z-10 overflow-y-auto overscroll-y-contain"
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
        onSeekProgress={handleSeekProgress}
        onReplay={() => replay(false)}
      />

      {/* Minimal Floating Controls */}
      <ExperienceControls
        scene={uiState.scene}
        isPaused={uiState.isPaused}
        soundEnabled={uiState.soundEnabled}
        isFullscreen={uiState.isFullscreen}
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
