import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AboutPage } from "./components/AboutPage";
import { BuildTotals } from "./components/BuildTotals";
import { ChainStatus } from "./components/ChainStatus";
import { Footer } from "./components/Footer";
import { ExceptionNotes } from "./components/ExceptionNotes";
import { ExceptionsKey } from "./components/ExceptionsKey";
import { GhostClerk, type TourView } from "./components/GhostClerk";
import { Header } from "./components/Header";
import { InkFilters } from "./components/InkFilters";
import { LiveIndicator } from "./components/LiveIndicator";
import { PaperRoll } from "./components/PaperRoll";
import { Printer, type Light } from "./components/Printer";
import { PrintLine } from "./components/PrintLine";
import { PrintReport } from "./components/PrintReport";
import { RecordSwitch } from "./components/RecordSwitch";
import { ReplayControls } from "./components/ReplayControls";
import { SessionList } from "./components/SessionList";
import { StampLegend } from "./components/StampLegend";
import { ShowKeys } from "./components/ShowKeys";
import { TamperKeys } from "./components/TamperKeys";
import { TearOffButton } from "./components/TearOffButton";
import { useChainCheck } from "./hooks/useChainCheck";
import { POLL_MS, useEntries, type View } from "./hooks/useEntries";
import { useFreshLine } from "./hooks/useFreshLine";
import { useAutoStart } from "./hooks/useAutoStart";
import { usePickAutoStart } from "./hooks/usePickAutoStart";
import { usePrinterSounds } from "./hooks/usePrinterSounds";
import { useReducedMotion } from "./hooks/useReducedMotion";
import { SPEEDS, useReplay } from "./hooks/useReplay";
import type { Entry } from "./lib/chainCheck";
import { fingerprintText, rollSetupChanged } from "./lib/entryText";
import { exceptionsOnly } from "./lib/exceptions";
import { rollRangeText, splitRolls, turnLabel } from "./lib/rolls";
import { audioConstructor, createSounder, soundAvailable, type Sounder } from "./lib/sound";
import { stopLabel, tourStops } from "./lib/tour";
import { turnStateOf } from "./lib/turnState";
import { synthesiseUndeclared } from "./lib/synthesiseUndeclared";

const NO_ENTRIES: Entry[] = [];

export default function App({ repoUrl = __REPO_URL__ }: { repoUrl?: string } = {}) {
  const [view, setView] = useState<View>("demo");
  const { entries, source, buildInfo, tamper, restore, isTampered, forceRefresh } = useEntries(POLL_MS, view);
  const { result: chain, unavailable } = useChainCheck(entries);
  // One roll of paper per turn of each session.
  const rolls = useMemo(() => splitRolls(entries), [entries]);

  const [picked, setPicked] = useState<string | null>(null);
  // Goes up by one each time the visitor picks a different roll (not the tour).
  const [pickCount, setPickCount] = useState(0);
  const [tamperTarget, setTamperTarget] = useState<number | null>(null);
  // EXCEPTIONS ONLY: show only the lines that need a look. It only changes what is shown.
  const [onlyExceptions, setOnlyExceptions] = useState(false);
  // The guided tour: which stop the clerk is at, or null.
  const [tourStop, setTourStop] = useState<number | null>(null);
  // Sound is off until the visitor presses SOUND. Nothing else turns it on.
  const [soundOn, setSoundOn] = useState(false);
  const [sounder, setSounder] = useState<Sounder | null>(null);
  const canPlaySound = useMemo(soundAvailable, []);
  const reducedMotion = useReducedMotion();
  const nextRef = useRef<HTMLButtonElement>(null);
  const tourKeyRef = useRef<HTMLButtonElement>(null);

  // The static demo opens on the interesting session: the one that is CONTRADICTED.
  const demoDefault =
    source === "demo" || source === "build"
      ? (rolls.find((r) => r.overallVerdict === "CONTRADICTED") ?? rolls[0])?.key ?? null
      : null;
  const selected =
    picked !== null && rolls.some((r) => r.key === picked) ? picked : demoDefault;
  const selectedRoll = rolls.find((r) => r.key === selected) ?? null;

  const sessionEntries = selectedRoll ? selectedRoll.entries : NO_ENTRIES;
  const allLines = useMemo(() => synthesiseUndeclared(sessionEntries), [sessionEntries]);
  const brokenAt = chain && !chain.ok ? chain.brokenAt : null;
  const filtered = useMemo(
    () => (onlyExceptions ? exceptionsOnly(allLines, brokenAt) : { shown: allLines, hidden: 0 }),
    [onlyExceptions, allLines, brokenAt],
  );
  const lines = filtered.shown;
  // A different filter is a different paper: the replay starts again from the top.
  const paper = selected === null ? null : `${selected}|${onlyExceptions}`;
  const replay = useReplay(lines.length, paper, source === "api");

  // The paper splits at the broken line, if that line is on this session's paper.
  const tearIndex =
    brokenAt === null ? -1 : lines.findIndex((l) => !l._synthetic && l.seq === brokenAt);
  const torn = tearIndex >= 0;
  const freshIndex = useFreshLine(replay.cursor, torn);

  usePrinterSounds(sounder, soundOn, { paper, cursor: replay.cursor, torn }, lines);
  useEffect(() => () => sounder?.close(), [sounder]);

  function toggleSound() {
    if (soundOn) {
      setSoundOn(false);
      return;
    }
    // Made inside the key press: browsers only let a page make sound after the visitor asks.
    let made = sounder;
    if (made === null) {
      const Ctx = audioConstructor();
      if (Ctx === null) return;
      made = createSounder(Ctx);
      setSounder(made);
    }
    made.resume();
    setSoundOn(true);
  }

  // The tour shows the demo's rolls, so it is only offered on the static demo.
  const stops = useMemo(() => (source === "demo" && view === "demo" ? tourStops(rolls) : []), [source, view, rolls]);
  const stop = tourStop !== null ? stops[tourStop] ?? null : null;
  const doneStop = useRef<number | null>(null);

  // The demo starts printing by itself if nobody touches the page (never in LIVE,
  // never with reduced motion, never once a roll is picked or the tour is on).
  const autoStartPending = useAutoStart(
    source === "demo" && view === "demo" && picked === null && tourStop === null &&
      replay.state === "idle" && lines.length > 0 && !reducedMotion,
    () => {
      replay.setSpeed(SPEEDS.normal);
      replay.play();
    },
  );

  // A roll the visitor picks starts by itself after the same pause (never in LIVE, never
  // with reduced motion, never during the tour: the tour keeps control of its own steps).
  const pickAutoStartPending = usePickAutoStart(
    pickCount,
    source !== "api" && tourStop === null && replay.state === "idle" && lines.length > 0 && !reducedMotion,
    () => {
      replay.setSpeed(SPEEDS.normal);
      replay.play();
    },
  );
  function selectRoll(key: string) {
    if (key !== selected && tourStop === null) setPickCount((n) => n + 1);
    setPicked(key);
    setTamperTarget(null);
  }

  // Stable, so the memoised lines are not redrawn when something else changes.
  const toggleTarget = useCallback((seq: number) => {
    setTamperTarget((current) => (current === seq ? null : seq));
  }, []);

  function changeView(next: View) {
    setView(next);
    setPicked(null);
    setTamperTarget(null);
  }

  function tamperWithPaper() {
    // The picked line, else the cleanup command line of this session, else the last line.
    const fallback =
      sessionEntries.find((e) => e.kind === "tool" && e.data.tool_name === "execute_pwsh") ??
      sessionEntries[sessionEntries.length - 1] ??
      entries[entries.length - 1];
    const seq = tamperTarget ?? fallback?.seq;
    if (seq === undefined) return;
    tamper(seq);
    setTamperTarget(null);
  }

  function restorePaper() {
    restore();
    setTamperTarget(null);
  }

  function goToStop(index: number) {
    doneStop.current = null;
    setTourStop(index);
    setPicked(stops[index].rollKey);
    setTamperTarget(null);
  }

  function startTour() {
    if (stops.length === 0) return;
    setOnlyExceptions(false);
    goToStop(0);
  }

  function endTour() {
    if (stop?.id === "tamper" && isTampered) restorePaper();
    setTourStop(null);
    doneStop.current = null;
    tourKeyRef.current?.focus();
  }

  function nextStop() {
    if (tourStop === null) return;
    if (stop?.id === "tamper") restorePaper();
    if (tourStop + 1 >= stops.length) endTour();
    else goToStop(tourStop + 1);
  }

  // At each stop the clerk presses the keys himself, once, after the roll is on the printer.
  useEffect(() => {
    if (stop === null || tourStop === null || selected !== stop.rollKey || doneStop.current === tourStop) return;
    doneStop.current = tourStop;
    replay.skipToEnd();
    if (stop.id === "tamper") tamperWithPaper();
  });

  // Each stop puts the keyboard on NEXT (only when the stop changes, never while printing).
  useEffect(() => {
    if (tourStop !== null) nextRef.current?.focus();
  }, [tourStop]);

  // Escape leaves the tour. The handler reads the newest endTour through a ref.
  const endTourRef = useRef(endTour);
  endTourRef.current = endTour;
  const touring = tourStop !== null;
  useEffect(() => {
    if (!touring) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") endTourRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [touring]);

  const tourView: TourView | null =
    stop === null || tourStop === null
      ? null
      : {
          label: stopLabel(tourStop, stops.length),
          text: stop.text,
          expression: stop.expression,
          onNext: nextStop,
          onEnd: endTour,
          nextRef,
        };

  // What the paper status says, in words.
  let status;
  if (unavailable) {
    status = (
      <span className="chain-status chain-status--unknown">
        Paper not checked: this browser can't do it on this address
      </span>
    );
  } else if (chain) {
    status = <ChainStatus ok={chain.ok} brokenAt={brokenAt} />;
  } else if (entries.length > 0) {
    status = <span className="chain-status">Checking the paper…</span>;
  } else {
    status = <span className="chain-status">No paper yet</span>;
  }

  // The printer's light and the word on its display always agree.
  let light: Light = "ready";
  let printerState = "Ready";
  if (source === "loading") {
    light = "off";
    printerState = "Warming up";
  } else if (brokenAt !== null) {
    light = "error";
    printerState = "Jammed";
  } else if (entries.length === 0) {
    light = "off";
    printerState = "Tray empty";
  } else if (replay.state === "playing") {
    light = "busy";
    printerState = "Printing";
  } else if (replay.state === "paused") {
    printerState = "Paused";
  } else if (replay.state === "done") {
    printerState = "Finished";
  }

  const rows = lines.map((entry, i) => (
    <PrintLine
      key={entry._synthetic ? `u${i}` : entry.seq}
      entry={entry}
      visible={i < replay.cursor}
      isNext={i === replay.cursor}
      selected={tamperTarget === entry.seq}
      fresh={i === freshIndex}
      onSelect={toggleTarget}
    />
  ));

  const empty = (
    <li className="print-line print-line--empty">
      <span className="print-line__no" />
      <span className="print-line__text">
        {selected
          ? "Nothing printed for this session yet."
          : "Blank paper. Pick a session and I'll print something."}
      </span>
    </li>
  );

  return (
    <div className="app">
      <div className="screen-only">
        <InkFilters />
        <div className="stage">
          <Header repoUrl={repoUrl} />

          {/* The key to the stamps (a small closed line) and the rolls share the left column
              on wide screens; on narrow ones they sit above the printer. */}
          <div className="stage__side">
            <StampLegend />
            <SessionList
              sessions={rolls}
              selected={selected}
              source={source}
              onSelect={selectRoll}
              onVerified={forceRefresh}
              top={
                <>
                  <RecordSwitch view={view} onChange={changeView} />
                  {view === "build" && entries.length > 0 && <BuildTotals entries={entries} partial={buildInfo ? buildInfo.partial : null} />}
                </>
              }
            />
          </div>

          <main className="stage__main">
            {source === "error" && (
              <p className="notice" role="alert">
                The paper jammed, and I couldn't find any records. Check that the demo file is in
                place, then reload the page.
              </p>
            )}
            {source === "build-missing" && (
              <p className="notice">
                The build record has not been published yet, so there is nothing to show here. Choose
                Demo to look at the sample sessions.
              </p>
            )}
            {(source === "api" || source === "demo") && entries.length === 0 && (
              <p className="notice">
                The paper tray is empty: nothing has been recorded yet. Ask the agent to do
                something and it will print here.
              </p>
            )}

            {/* The clerk sits on the printer's corner. On a wide screen he is lifted out of the
                page flow, into the empty right side of the header row, so the paper starts higher. */}
            <div className="printer-stand">
            <GhostClerk
              source={source}
              hasRecords={entries.length > 0}
              hasSession={selected !== null}
              preloaded={(source === "demo" || source === "build") && picked === null}
              replayState={replay.state}
              chainOk={chain ? chain.ok : true}
              brokenAt={brokenAt}
              tampered={isTampered}
              tamperTarget={tamperTarget}
              overallVerdict={selectedRoll?.overallVerdict ?? null}
              setupChanged={rollSetupChanged(sessionEntries)}
              autoStart={autoStartPending || pickAutoStartPending}
              turnState={turnStateOf(selectedRoll, source)}
              tour={tourView}
            />

            <Printer
              light={light}
              display={
                <>
                  <span className="lcd__state">{printerState}</span>
                  <div className="lcd__status" role="status" aria-label="Paper status">
                    {status}
                    {source === "api" && <LiveIndicator />}
                  </div>
                </>
              }
            >
              <ReplayControls
                state={replay.state}
                speed={replay.speed}
                disabled={lines.length === 0}
                atEnd={replay.cursor >= lines.length}
                onPlay={replay.play}
                onPause={replay.pause}
                onStep={replay.step}
                onSkip={replay.skipToEnd}
                onSpeed={replay.setSpeed}
              />
              <TamperKeys
                canTamper={entries.length > 0}
                canRestore={isTampered}
                onTamper={tamperWithPaper}
                onRestore={restorePaper}
              />
              <ExceptionsKey
                on={onlyExceptions}
                onToggle={() => setOnlyExceptions((on) => !on)}
              />
              <ShowKeys
                soundOn={soundOn}
                soundAvailable={canPlaySound}
                onSound={toggleSound}
                touring={tourStop !== null}
                canTour={stops.length > 0}
                onTour={() => (tourStop === null ? startTour() : endTour())}
                tourKeyRef={tourKeyRef}
              />
              <TearOffButton />
            </Printer>
            </div>

            <PaperRoll
              torn={torn}
              range={selectedRoll ? rollRangeText(selectedRoll.entries) : null}
              upper={
                allLines.length === 0 ? (
                  empty
                ) : (
                  <>
                    {onlyExceptions && (
                      <ExceptionNotes hidden={filtered.hidden} nothingToFlag={lines.length === 0} />
                    )}
                    {torn ? rows.slice(0, tearIndex) : rows}
                  </>
                )
              }
              lower={torn ? rows.slice(tearIndex) : null}
            />

            <AboutPage />
          </main>

          <Footer repoUrl={repoUrl} />
        </div>
      </div>

      {selectedRoll && (
        <PrintReport
          sessionId={selectedRoll.sessionId}
          turn={turnLabel(selectedRoll)}
          title={selectedRoll.title}
          chain={chain}
          lines={allLines}
          fingerprint={fingerprintText(entries)}
        />
      )}
    </div>
  );
}
