// What the review page plays: a <video> (videos and sounds), a HyperFrames composition
// played live by <hyperframes-player>, or a Remotion composition played live by NotVid's
// player inside a Remotion build. The clock, playback, speed, volume and drawing code all
// work on this, so they don't care which one it is.

/** The parts of a <video> the page uses. An HTMLVideoElement is one as it is. */
export interface Playable extends EventTarget {
  currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  readonly ended: boolean;
  readonly seeking: boolean;
  /** 0 until the first frame can be shown. */
  readonly readyState: number;
  readonly videoWidth: number;
  readonly videoHeight: number;
  playbackRate: number;
  defaultPlaybackRate: number;
  volume: number;
  muted: boolean;
  play(): Promise<void> | void;
  pause(): void;
}

/** The parts of HyperFrames' <hyperframes-player> element used here (see @hyperframes/player's README). */
interface HyperframesPlayerElement extends HTMLElement {
  currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  readonly ready: boolean;
  readonly compositionWidth: number;
  readonly compositionHeight: number;
  playbackRate: number;
  volume: number;
  muted: boolean;
  play(): void;
  pause(): void;
  seek(time: number, options?: { keepPlaying?: boolean }): void;
}

/** Events the player fires with the same meaning as a <video>'s. */
const PASSED_ON = ["play", "pause", "timeupdate", "ended", "ratechange", "volumechange", "durationchange", "waiting", "playing"];

/**
 * A HyperFrames player, dressed as a <video>: `ready` becomes `loadedmetadata` and
 * `loadeddata`, a seek fires `seeked` once the player has moved, and the composition's
 * size is the video size.
 *
 * The composition runs on NotVid's stage server, another origin, so the page can't look
 * inside it: everything goes through the player's own API, which talks to it by messages.
 */
export class CompositionPlayable extends EventTarget implements Playable {
  readonly element: HyperframesPlayerElement;
  defaultPlaybackRate = 1;
  /** The frame rate HyperFrames renders at. Seeks and pauses land on the start of a frame, the moment a render draws. */
  fps = 30;
  /** Where a seek is going, until the player reports it got there. */
  private seekingTo: number | null = null;
  private ready = false;
  private atEnd = false;
  private readonly stop: AbortController;

  constructor(element: HTMLElement) {
    super();
    this.element = element as HyperframesPlayerElement;
    this.stop = new AbortController();
    const { signal } = this.stop;
    for (const type of PASSED_ON) {
      this.element.addEventListener(type, () => this.pass(type), { signal });
    }
    this.element.addEventListener("ready", () => this.becameReady(), { signal });
    this.element.addEventListener("resize", () => this.pass("resize"), { signal });
    if (this.element.ready) queueMicrotask(() => this.becameReady());
  }

  /** Stop listening to the player (it is leaving the page). */
  dispose() {
    this.stop.abort();
  }

  /** A new version of the composition is loading: it isn't ready until the player says so. */
  reloading() {
    this.ready = false;
    this.atEnd = false;
    this.seekingTo = null;
  }

  get currentTime() {
    return this.seekingTo ?? this.element.currentTime;
  }

  set currentTime(wanted: number) {
    const time = this.frameStart(wanted);
    this.atEnd = false;
    this.seekingTo = time;
    this.element.seek(time);
    // The player moves the composition by message; its time reads the new value at once.
    // Tell listeners after this task, as a <video> does.
    window.setTimeout(() => {
      if (this.seekingTo !== time) return;
      this.seekingTo = null;
      this.pass("seeked");
      this.pass("timeupdate");
    }, 0);
  }

  get duration() {
    return this.ready ? this.element.duration || 0 : 0;
  }

  get paused() {
    return this.element.paused;
  }

  get ended() {
    return this.atEnd && this.element.paused;
  }

  get seeking() {
    return this.seekingTo !== null;
  }

  get readyState() {
    return this.ready ? 4 : 0;
  }

  get videoWidth() {
    return this.ready ? this.element.compositionWidth : 0;
  }

  get videoHeight() {
    return this.ready ? this.element.compositionHeight : 0;
  }

  get playbackRate() {
    return this.element.playbackRate;
  }

  set playbackRate(rate: number) {
    this.element.playbackRate = rate;
  }

  get volume() {
    return this.element.volume;
  }

  set volume(volume: number) {
    this.element.volume = volume;
  }

  get muted() {
    return this.element.muted;
  }

  set muted(muted: boolean) {
    this.element.muted = muted;
  }

  play() {
    this.atEnd = false;
    this.element.play();
  }

  pause() {
    this.element.pause();
  }

  /** The start of the frame that time `t` falls in (a render draws frame n at n / fps). */
  private frameStart(t: number) {
    return Math.max(0, Math.floor(t * this.fps + 1e-4)) / this.fps;
  }

  /** Paused between two frames: step back to the start of the frame on screen, as a render would show it. */
  private settleOnFrame() {
    const t = this.element.currentTime;
    if (this.seekingTo !== null || Math.abs(this.frameStart(t) - t) <= 1e-4) return;
    const atEnd = this.atEnd;
    this.currentTime = t;
    this.atEnd = atEnd; // still at the end: Play starts over
  }

  private becameReady() {
    if (this.ready) return;
    this.ready = true;
    this.pass("loadedmetadata");
    this.pass("durationchange");
    this.pass("loadeddata");
  }

  private pass(type: string) {
    if (type === "ended") this.atEnd = true;
    if (type === "pause") this.settleOnFrame();
    this.dispatchEvent(new Event(type));
  }
}

/** What the player inside a Remotion build says (crates/notvid-core/src/remotion/player.mjs). */
type RemotionMessage =
  | { type: "ready"; fps: number; durationInFrames: number; width: number; height: number }
  | { type: "state"; frame: number; playing: boolean; volume: number; muted: boolean }
  | { type: "ended" }
  | { type: "error"; message: string };

const REMOTION_TAG = "notvid-remotion";

/**
 * A Remotion composition, dressed as a <video>. It plays in an <iframe> on NotVid's stage
 * server, inside the project's own build, with @remotion/player. The page and the player
 * talk only by messages: commands go in, the frame on screen and play state come out.
 *
 * Remotion counts whole frames: frame n is on screen from n / fps.
 */
export class RemotionPlayable extends EventTarget implements Playable {
  readonly iframe: HTMLIFrameElement;
  defaultPlaybackRate = 1;
  /** Why the player couldn't play, if it couldn't. */
  error: string | null = null;
  private fps = 30;
  private frames = 0;
  private width = 0;
  private height = 0;
  private frame = 0;
  private playing = false;
  private ready = false;
  private atEnd = false;
  private rate = 1;
  private level = 1;
  private silent = false;
  /** The frame a seek is going to, until the player reports it. */
  private seekingTo: number | null = null;
  private seekTimer = 0;
  private readonly stop = new AbortController();

  constructor(iframe: HTMLIFrameElement) {
    super();
    this.iframe = iframe;
    window.addEventListener("message", (event) => this.receive(event), { signal: this.stop.signal });
  }

  /** Stop listening (the player is leaving the page). */
  dispose() {
    this.stop.abort();
    window.clearTimeout(this.seekTimer);
  }

  /** A new build is loading: nothing is playable until it says it's ready. */
  reloading() {
    this.ready = false;
    this.playing = false;
    this.atEnd = false;
    this.seekingTo = null;
    this.error = null;
  }

  get currentTime() {
    return (this.seekingTo ?? this.frame) / this.fps;
  }

  set currentTime(wanted: number) {
    const last = Math.max(0, this.frames - 1);
    const frame = Math.min(last, Math.max(0, Math.floor(wanted * this.fps + 1e-4)));
    this.atEnd = false;
    this.seekingTo = frame;
    this.send({ cmd: "seek", value: frame });
    // The player reports the frame it moved to; if it was already there, it may not.
    window.clearTimeout(this.seekTimer);
    this.seekTimer = window.setTimeout(() => this.arrived(frame), frame === this.frame ? 0 : 300);
  }

  get duration() {
    return this.ready ? this.frames / this.fps : 0;
  }

  get paused() {
    return !this.playing;
  }

  get ended() {
    return this.atEnd && !this.playing;
  }

  get seeking() {
    return this.seekingTo !== null;
  }

  get readyState() {
    return this.ready ? 4 : 0;
  }

  get videoWidth() {
    return this.ready ? this.width : 0;
  }

  get videoHeight() {
    return this.ready ? this.height : 0;
  }

  get playbackRate() {
    return this.rate;
  }

  set playbackRate(rate: number) {
    this.rate = rate;
    this.send({ cmd: "rate", value: rate });
    this.fire("ratechange");
  }

  get volume() {
    return this.level;
  }

  set volume(volume: number) {
    this.level = volume;
    this.send({ cmd: "volume", value: volume });
    this.fire("volumechange");
  }

  get muted() {
    return this.silent;
  }

  set muted(muted: boolean) {
    this.silent = muted;
    this.send({ cmd: "muted", value: muted });
    this.fire("volumechange");
  }

  play() {
    if (!this.ready) return;
    if (this.atEnd) this.currentTime = 0; // like a <video>: Play at the end starts over
    this.atEnd = false;
    this.send({ cmd: "play" });
    if (!this.playing) {
      this.playing = true; // the player confirms in a moment; the page wants to know now
      this.fire("play");
    }
  }

  pause() {
    this.send({ cmd: "pause" });
    if (this.playing) {
      this.playing = false;
      this.fire("pause");
    }
  }

  private send(message: Record<string, unknown>) {
    this.iframe.contentWindow?.postMessage({ [REMOTION_TAG]: true, ...message }, "*");
  }

  private receive(event: MessageEvent) {
    if (event.source !== this.iframe.contentWindow) return;
    const data = event.data as (RemotionMessage & { [REMOTION_TAG]?: boolean }) | null;
    if (!data || data[REMOTION_TAG] !== true) return;
    if (data.type === "ready") {
      this.fps = data.fps;
      this.frames = data.durationInFrames;
      this.width = data.width;
      this.height = data.height;
      this.ready = true;
      this.error = null;
      // What the page chose before the player was there.
      this.send({ cmd: "rate", value: this.rate });
      this.send({ cmd: "volume", value: this.level });
      this.send({ cmd: "muted", value: this.silent });
      this.fire("loadedmetadata");
      this.fire("durationchange");
      this.fire("loadeddata");
    } else if (data.type === "state") {
      const moved = data.frame !== this.frame;
      this.frame = data.frame;
      if (data.playing !== this.playing) {
        this.playing = data.playing;
        this.fire(data.playing ? "play" : "pause");
      }
      if (this.seekingTo !== null && data.frame === this.seekingTo) this.arrived(data.frame);
      else if (moved) this.fire("timeupdate");
    } else if (data.type === "ended") {
      this.atEnd = true;
      this.playing = false;
      this.fire("pause");
      this.fire("ended");
    } else if (data.type === "error") {
      this.error = data.message;
      this.fire("error");
    }
  }

  private arrived(frame: number) {
    if (this.seekingTo !== frame) return;
    window.clearTimeout(this.seekTimer);
    this.seekingTo = null;
    this.frame = frame;
    this.fire("seeked");
    this.fire("timeupdate");
  }

  private fire(type: string) {
    this.dispatchEvent(new Event(type));
  }
}
