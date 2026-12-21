import { useEffect, useMemo, useRef, useState } from "react";
import { DoneDialog, FinishedScreen } from "../done/DoneDialog";
import type { MediaKind, Note, ServerState, Shape } from "../api/types";
import type { useServerState } from "../api/useServerState";
import { DEFAULT_TOOL, type Tool } from "../drawing/tools";
import { frameAt } from "../model/frames";
import { AUDIO_ARROW_STEP, AUDIO_STEPS_PER_SECOND, compositionEngine, mediaOf, NOTE_KINDS } from "../model/media";
import { countMovedNotes, cutsIn, isOpen, openNoteCount, placeNotes, savedShapesOn } from "../model/notes";
import { type NoteFilter, NotesPanel } from "../notes/NotesPanel";
import type { Playable } from "../player/playable";
import { Player } from "../player/Player";
import { useHyperframesPlayer } from "../player/useHyperframesPlayer";
import { speedLabel, useSpeed } from "../player/useSpeed";
import { useClock } from "../player/useClock";
import { useClickAwayDiscard, useDiscardOnFrameChange } from "../review/useClickAwayDiscard";
import { useCurrentVideo } from "../review/useCurrentVideo";
import { useDraft } from "../review/useDraft";
import { useFollowNewRenders } from "../review/useFollowNewRenders";
import { useKeyboardShortcuts } from "../review/useKeyboardShortcuts";
import { useHistory } from "../review/useHistory";
import { useNoteActions } from "../review/useNoteActions";
import { usePlayback } from "../review/usePlayback";
import type { CommentDraft } from "../review/types";
import { SendDialog } from "../send/SendDialog";
import { useSavedFlag } from "../shared/storage";
import { useToast } from "../shared/useToast";
import type { Theme } from "../theme/useTheme";
import { Timeline } from "../timeline/Timeline";
import { useTimelineZoom, ZOOM_STEP } from "../timeline/useTimelineZoom";
import { VideoList } from "../videos/VideoList";
import type { Mic } from "../voice/MicButton";
import { useDictation, withSpoken } from "../voice/useDictation";
import { useHoldToTalk } from "../voice/useHoldToTalk";
import { AwayBanner, ErrorBanner, OutdatedBanner, StoppedBanner, SwitchedBanner } from "./Banners";
import { TopBar } from "./TopBar";

/**
 * Where the page loads a file from. A file comes from this server; a composition plays from NotVid's
 * stage server, another origin, so its scripts can't reach this page (crates/notvid/src/server/stage.rs):
 * a HyperFrames one from its project folder, a Remotion one from its current build.
 */
function mediaUrl(file: string, media: MediaKind, v: number, state: ServerState | null): string | null {
  if (media !== "composition") return `/media/${encodeURIComponent(file)}?v=${v}`;
  const stage = state?.stage;
  if (!stage) return null;
  if (compositionEngine(file) === "remotion") {
    const page = state.players?.[file];
    return page ? `${stage}${page}&v=${v}` : null;
  }
  return `${stage}/${file.split("/").map(encodeURIComponent).join("/")}?v=${v}`;
}

/** A range spoken on a playing video or sound is at least this long, so a quick press still makes a visible bar. */
const MIN_TALK_SECONDS = 0.5;

interface Props {
  server: ReturnType<typeof useServerState>;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  /** A newer NotVid tab took over (app/useOneTab.ts). */
  away: boolean;
  /** Let go of the page: called when `away` and nothing unsaved would be lost. */
  onStepAside: () => void;
  /** Make this tab the live one again. */
  onTakeOver: () => void;
}

/**
 * The review: files on the left, the player and timeline in the middle, notes on the right.
 * A file is a video, an image (no timeline, no playing) or a sound (no picture, no drawing).
 * This component connects the pieces; the logic lives in the `review/` hooks.
 */
export function ReviewScreen({ server, theme, onThemeChange, away, onStepAside, onTakeOver }: Props) {
  const { state, connected, error } = server;
  const project = state?.project ?? null;
  const videos = useMemo(() => project?.videos ?? [], [project]);

  // ---------- what's on screen ----------
  const current = useCurrentVideo(videos);
  const { video, version, newest, isOutdated } = current;
  const media = mediaOf(video);
  // A sound has no frames; the page counts it in hundredths of a second (see model/media.ts).
  const fps = media === "audio" ? AUDIO_STEPS_PER_SECOND : version?.fps || 30;
  // A HyperFrames composition needs HyperFrames' player, loaded the first time one is opened. Until then there's nothing to play.
  const isHyperframes = media === "composition" && !!video && compositionEngine(video.file) === "hyperframes";
  const hyperframes = useHyperframesPlayer(isHyperframes);
  const playable = !isHyperframes || hyperframes.ready;
  const src = video && !video.missing && version && playable ? mediaUrl(video.file, media, version.v, state ?? null) : null;

  const videoRef = useRef<Playable>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  /** The image's size, once it has loaded (ffprobe may not have told us). */
  const [imageSize, setImageSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => setImageSize(null), [src]);
  // Frame callbacks need a <video> showing pictures; a composition's player reports its time instead.
  const clock = useClock(videoRef, src ?? "", media === "video");
  const playback = usePlayback(videoRef, fps);
  /** ← / →: a frame of a video, a tenth of a second of a sound. */
  const step = media === "audio" ? (steps: number) => playback.step(steps * AUDIO_ARROW_STEP) : playback.step;
  const duration = clock.duration || version?.duration || 0;
  const speed = useSpeed(videoRef, media !== "image" ? src : null);
  const timelineZoom = useTimelineZoom(duration, video?.file ?? null);
  const frame = frameAt(clock.t, fps);
  const pictureSize = media === "image" ? (imageSize ?? (version?.width ? { w: version.width, h: version.height } : null)) : clock.size;
  const aspect = version?.width && version.height ? version.width / version.height : pictureSize ? pictureSize.w / pictureSize.h : 16 / 9;

  useEffect(() => {
    if (state) document.title = `${state.name} · NotVid`;
  }, [state]);

  // ---------- what you're doing ----------
  const draft = useDraft();
  const [tool, setTool] = useState<Tool>(DEFAULT_TOOL);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  /** The note whose text is open for editing in the Notes panel. */
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [filter, setFilter] = useState<NoteFilter>("all");
  const [showResolved, setShowResolved] = useSavedFlag("resolved");
  const [sendOpen, setSendOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  /** Set after "Done"; cleared when NotVid starts again and the page reconnects. */
  const [finished, setFinished] = useState<{ agentWasWaiting: boolean } | null>(null);
  const wasConnected = useRef(connected);
  useEffect(() => {
    if (connected && !wasConnected.current) {
      setFinished(null);
      // A video that failed to load while NotVid was away stays broken until it is loaded again.
      const player = videoRef.current;
      if (player instanceof HTMLVideoElement && player.error) {
        const at = player.currentTime;
        player.load();
        player.currentTime = at;
      }
    }
    wasConnected.current = connected;
  }, [connected]);
  const [toast, showToast] = useToast();
  const dictation = useDictation(showToast);
  const history = useHistory(showToast);
  /** While R is held on a playing video: when you started talking. The range note grows from here. */
  const [talkingFrom, setTalkingFrom] = useState<number | null>(null);
  /** You can't comment on an old version: its file was replaced on disk. */
  const canComment = !!src && !isOutdated;

  const { notice, dismissNotice } = useFollowNewRenders({
    video,
    newest,
    isOutdated,
    isEditing: draft.comment !== null || draft.hasShapes,
    showVersion: current.showVersion,
  });

  const notes = useNoteActions({
    project,
    history,
    video,
    version,
    fps,
    videoRef,
    imageRef,
    draft,
    seek: playback.seek,
    setActiveNote: setActiveNoteId,
    showToast,
    onSaved: () => setTool(DEFAULT_TOOL),
  });

  // ---------- notes on this version ----------
  const placed = useMemo(() => (video && version ? placeNotes(video, version.v) : []), [video, version]);
  const notesOnTimeline = placed.filter(({ note }) => showResolved || isOpen(note) || note.id === activeNoteId);
  const savedShapes = clock.playing ? [] : savedShapesOn(placed, frame, fps, activeNoteId);
  const cuts = useMemo(() => cutsIn(version), [version]);
  const movedOnNewest = video && newest && isOutdated ? countMovedNotes(video, newest.v) : 0;

  // ---------- actions ----------
  function chooseVideo(file: string) {
    if (file === current.file) return;
    current.choose(file);
    draft.discard();
    setActiveNoteId(null);
    setEditingNoteId(null);
    // An image has no range notes: don't keep a filter that would hide everything.
    const next = videos.find((candidate) => candidate.file === file);
    if (filter !== "all" && !NOTE_KINDS[mediaOf(next)].includes(filter)) setFilter("all");
  }

  /** A note clicked on the timeline: jump there, and open its text for editing if it's still open. */
  function openNoteFromTimeline(note: Note) {
    notes.openNote(note);
    if (note.status !== "open") return;
    if (filter !== "all" && filter !== note.kind) setFilter("all"); // so its card is in the list
    setEditingNoteId(note.id);
  }

  /** A card clicked in the Notes panel: select it, and close another note's editor. */
  function pickNoteInPanel(note: Note) {
    notes.openNote(note);
    setEditingNoteId((editing) => (editing === note.id ? editing : null));
  }

  function editNote(note: Note | null) {
    if (note) notes.openNote(note);
    setEditingNoteId(note?.id ?? null);
  }

  function chooseTool(next: Tool) {
    setTool(next);
    if (next !== "select") playback.pause(); // you draw on a still frame
  }

  /** A new shape: select it and open the comment box. The tool stays, so you can draw more (V moves shapes). */
  function onDraw(shape: Shape, onFrame: number) {
    if (!canComment) return;
    draft.addShape(shape, onFrame);
  }

  /** "Comment…" or C: a frame note, or a range note if a range is picked and nothing is drawn. */
  function openComment() {
    if (!canComment) return;
    playback.pause();
    draft.setComment((open) => open ?? { kind: !draft.hasShapes && draft.range ? "range" : "frame", text: "" });
  }

  /** Switching the comment box to "Range" without a range picks two seconds from here. */
  function changeComment(comment: CommentDraft | null) {
    if (comment?.kind === "range" && !draft.range) {
      const now = videoRef.current?.currentTime ?? clock.t;
      draft.setRange({ start: now, end: Math.min(duration || now + 2, now + 2) });
    }
    draft.setComment(comment);
  }

  function onRangePicked() {
    playback.pause();
    if (canComment) draft.openComment("range");
  }

  /** Esc: drop the draft, else put the tool back to the pen, else unselect the note. */
  function escape() {
    if (draft.isPending) draft.discard();
    else if (tool !== DEFAULT_TOOL) setTool(DEFAULT_TOOL);
    else {
      setActiveNoteId(null);
      setEditingNoteId(null);
    }
  }

  // ---------- speaking notes ----------
  const COMMENT_MIC = "comment";

  /** What you say goes into the open comment box, after `before` (the text already there). */
  function dictateIntoComment(before: string) {
    dictation.start(COMMENT_MIC, (spoken) => draft.setComment((open) => (open ? { ...open, text: withSpoken(before, spoken) } : open)));
  }

  const commentMic: Mic = dictation.supported
    ? {
        listening: dictation.owner === COMMENT_MIC,
        toggle: () => (dictation.owner === COMMENT_MIC ? dictation.stop(COMMENT_MIC) : dictateIntoComment(draft.comment?.text ?? "")),
      }
    : null;

  /**
   * R went down. On a paused video or sound, or an image: open the comment box (as C does) and listen.
   * On a playing video or sound: keep playing, and grow a range from here until R comes up.
   */
  function startTalking() {
    const player = videoRef.current;
    if (!canComment || (!player && media !== "image")) return;
    if (!dictation.supported) {
      showToast("Speaking notes needs Chrome, Edge or Safari.");
      return;
    }
    setEditingNoteId(null);
    if (!player || player.paused) {
      openComment();
      dictateIntoComment(draft.comment?.text ?? "");
      return;
    }
    const from = player.currentTime;
    const before = draft.hasText ? draft.comment!.text : "";
    draft.discard();
    draft.setRange({ start: from, end: from + MIN_TALK_SECONDS });
    draft.setComment({ kind: "range", text: before });
    setTalkingFrom(from);
    dictateIntoComment(before);
  }

  /** R came up: stop listening (the last words still arrive), and on a playing video, end the range here. */
  function endTalking() {
    dictation.stop(COMMENT_MIC);
    if (talkingFrom === null) return;
    const player = videoRef.current;
    playback.pause();
    const end = player?.currentTime ?? clock.t;
    draft.setRange({ start: talkingFrom, end: Math.max(end, talkingFrom + MIN_TALK_SECONDS) });
    setTalkingFrom(null);
  }

  // The range follows the playhead while you talk.
  useEffect(() => {
    if (talkingFrom !== null && draft.comment) draft.setRange({ start: talkingFrom, end: Math.max(clock.t, talkingFrom + MIN_TALK_SECONDS) });
  }, [clock.t, talkingFrom]); // eslint-disable-line react-hooks/exhaustive-deps

  // The comment box closed (saved, discarded, Esc): stop listening.
  const commentOpen = draft.comment !== null;
  useEffect(() => {
    if (commentOpen) return;
    dictation.stop(COMMENT_MIC);
    setTalkingFrom(null);
  }, [commentOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useHoldToTalk({ enabled: canComment && !sendOpen && !doneOpen && finished === null, onStart: startTalking, onEnd: endTalking });

  useClickAwayDiscard({ isPending: draft.isPending, hasText: draft.hasText, discard: draft.discard, deselect: () => draft.setSelectedShape(null) });
  useDiscardOnFrameChange({ frame, shapesFrame: draft.shapesFrame, hasText: draft.hasText, discard: draft.discard });

  const selectedShape = draft.selectedShape;
  /** The selected note, if Delete may remove it: still open, and nothing is being drawn. */
  const activeNote = placed.find(({ note }) => note.id === activeNoteId)?.note;
  const deletableNote = activeNote?.status === "open" && !draft.isPending ? activeNote : null;
  useKeyboardShortcuts({
    disabled: sendOpen || doneOpen || finished !== null,
    togglePlay: playback.togglePlay,
    // Shift+arrow moves by `fps` steps: a second of a video; ten tenths of a second of a sound.
    fps: media === "audio" ? AUDIO_STEPS_PER_SECOND / AUDIO_ARROW_STEP : fps,
    step,
    openComment,
    deleteSelected: selectedShape !== null ? () => draft.removeShape(selectedShape) : deletableNote ? () => notes.deleteNote(deletableNote) : null,
    escape,
    chooseTool,
    // While you're drawing a note, ⌘Z / ⌘⇧Z work on its shapes; otherwise on the notes you changed.
    undo: () => (draft.isPending || draft.canRedoShape ? draft.undoLastShape() : history.undo()),
    redo: () => (draft.isPending || draft.canRedoShape ? draft.redoShape() : history.redo()),
    send: () => {
      if (openNoteCount(project) > 0) setSendOpen(true);
    },
    changeSpeed: (direction) => {
      if (media === "image") return;
      showToast(`Speed ${speedLabel(speed.stepSpeed(direction))}`);
    },
    zoomTimeline: (direction) => {
      if (media === "image") return;
      if (direction === 0) timelineZoom.reset();
      else timelineZoom.zoomAtPlayhead(direction > 0 ? ZOOM_STEP : 1 / ZOOM_STEP, duration ? clock.t / duration : 0);
    },
  });

  // ---------- another tab took over ----------
  // Stop playing, and let go of the page unless that would lose an unsaved note.
  useEffect(() => {
    if (!away) return;
    videoRef.current?.pause();
    if (!draft.isPending) onStepAside();
  }, [away, draft.isPending, onStepAside]);

  // ---------- page ----------
  if (finished) {
    return (
      <div className="app">
        <TopBar theme={theme} onThemeChange={onThemeChange} />
        <FinishedScreen agentWasWaiting={finished.agentWasWaiting} />
      </div>
    );
  }

  return (
    <div className="app">
      <TopBar dir={state?.dir} connected={connected} theme={theme} onThemeChange={onThemeChange} onDone={() => setDoneOpen(true)} />

      <div className="cols">
        <VideoList videos={videos} selected={current.file} onSelect={chooseVideo} />

        <main className="center">
          {away && <AwayBanner onTakeOver={onTakeOver} />}
          {!connected && !away && <StoppedBanner />}
          {error && connected && <ErrorBanner message={error} />}
          {hyperframes.error && isHyperframes && <ErrorBanner message={hyperframes.error} />}
          {state?.buildErrors?.map((failed) => (
            <ErrorBanner
              key={failed.project}
              message={`${failed.message}. Showing the last build that worked until it's fixed.`}
            />
          ))}
          {isOutdated && video && newest && (
            <OutdatedBanner file={video.file} newestVersion={newest.v} movedNotes={movedOnNewest} onReload={() => current.showVersion(video.file, newest.v)} />
          )}
          {notice && !isOutdated && notice.file === video?.file && <SwitchedBanner notice={notice} onDismiss={dismissNotice} />}

          <section className="panel player-card">
            <Player
              media={media}
              videoRef={videoRef}
              imageRef={imageRef}
              src={src}
              fileName={video?.file ?? null}
              codec={version?.codec}
              missing={!!video?.missing}
              fps={fps}
              time={clock.t}
              duration={duration}
              playing={clock.playing}
              pictureSize={pictureSize}
              onImageSize={setImageSize}
              tool={tool}
              onToolChange={chooseTool}
              draft={draft}
              savedShapes={savedShapes}
              canComment={canComment}
              saving={notes.saving}
              onDraw={onDraw}
              onCommentChange={changeComment}
              onOpenComment={openComment}
              onSaveComment={notes.saveComment}
              mic={commentMic}
              speed={speed}
              timelineWindow={timelineZoom}
              onTogglePlay={playback.togglePlay}
              onStep={step}
              onSkip={playback.skipBy}
            />
            {media !== "image" && (
              <Timeline
                media={media}
                src={src}
                duration={duration}
                time={clock.t}
                aspect={aspect}
                placed={notesOnTimeline}
                cuts={cuts}
                range={draft.range}
                setRange={draft.setRange}
                activeNoteId={activeNoteId}
                onSeek={playback.seek}
                onPickNote={openNoteFromTimeline}
                onMoveNote={notes.moveRange}
                onDeleteNote={notes.deleteNote}
                canEdit={canComment}
                onRangePicked={onRangePicked}
                zoom={timelineZoom}
              />
            )}
          </section>
        </main>

        <NotesPanel
          media={media}
          placed={placed}
          fps={fps}
          showResolved={showResolved}
          setShowResolved={setShowResolved}
          filter={filter}
          setFilter={setFilter}
          activeNoteId={activeNoteId}
          editingNoteId={editingNoteId}
          onPick={pickNoteInPanel}
          onEdit={editNote}
          onSaveText={notes.editText}
          onStatus={notes.setStatus}
          onDelete={notes.deleteNote}
          project={project}
          agentWaiting={!!state?.agentWaiting}
          onSend={() => setSendOpen(true)}
          dictation={dictation}
        />
      </div>

      {sendOpen && state && project && <SendDialog dir={state.dir} project={project} agentWaiting={!!state?.agentWaiting} connected={connected} onClose={() => setSendOpen(false)} />}
      {doneOpen && (
        <DoneDialog
          openNotes={openNoteCount(project)}
          agentWaiting={!!state?.agentWaiting}
          onClose={() => setDoneOpen(false)}
          onFinished={(agentWasWaiting) => {
            setDoneOpen(false);
            draft.discard();
            setFinished({ agentWasWaiting });
          }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
