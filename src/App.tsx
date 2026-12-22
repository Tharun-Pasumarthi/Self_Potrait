import { useCallback, useEffect, useRef, useState } from 'react';
import { people } from './data/names';
import { ParticleEngine } from './engine/ParticleEngine';
import { useAnimation } from './hooks/useAnimation';
import { ParticleCanvas } from './components/ParticleCanvas';
import { IntroScene } from './components/IntroScene';
import { FinalScene } from './components/FinalScene';
import { ExperienceControls } from './components/ExperienceControls';
import { NameSearch } from './components/NameSearch';

export function App() {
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
        managerRef={managerRef}
        engineRef={engineRef}
        onFrameSync={syncFromSnapshot}
      />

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
