// Written by NotVid for `notvid review`. Safe to delete: NotVid writes it again.
//
// In a Remotion build, this takes the place of the Studio UI: it plays one composition
// (`?composition=<id>`) with @remotion/player, and the NotVid review page drives it
// with messages (play, pause, seek, speed, volume). It tells the page what it shows.
import { createElement as h, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Internals } from "remotion";
import { NoReactInternals } from "remotion/no-react";
import { Player } from "@remotion/player";

const TAG = "notvid-remotion";
const send = (message) => window.parent.postMessage({ [TAG]: true, ...message }, "*");

const waitForCompositions = async () => {
  for (let tries = 0; tries < 400; tries++) {
    try {
      const names = window.remotion_getCompositionNames();
      if (names.length > 0) return names;
    } catch {
      // Not registered yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("The project registered no compositions.");
};

const App = ({ composition, config }) => {
  const ref = useRef(null);
  const [rate, setRate] = useState(1);
  useEffect(() => {
    const player = ref.current;
    if (!player) return undefined;
    const state = () =>
      send({
        type: "state",
        frame: player.getCurrentFrame(),
        playing: player.isPlaying(),
        volume: player.getVolume(),
        muted: player.isMuted(),
      });
    const events = ["play", "pause", "seeked", "frameupdate", "volumechange", "mutechange", "ratechange"];
    events.forEach((name) => player.addEventListener(name, state));
    const ended = () => send({ type: "ended" });
    const failed = (event) => send({ type: "error", message: String(event.detail?.error?.message ?? "playback failed") });
    player.addEventListener("ended", ended);
    player.addEventListener("error", failed);
    const onMessage = (event) => {
      if (event.source !== window.parent || !event.data || event.data[TAG] !== true) return;
      const { cmd, value } = event.data;
      if (cmd === "play") player.play();
      else if (cmd === "pause") player.pause();
      else if (cmd === "seek") player.seekTo(value);
      else if (cmd === "rate") setRate(value);
      else if (cmd === "volume") player.setVolume(value);
      else if (cmd === "muted") {
        if (value) player.mute();
        else player.unmute();
      }
    };
    window.addEventListener("message", onMessage);
    send({
      type: "ready",
      fps: config.fps,
      durationInFrames: config.durationInFrames,
      width: config.width,
      height: config.height,
    });
    state();
    return () => {
      events.forEach((name) => player.removeEventListener(name, state));
      player.removeEventListener("ended", ended);
      player.removeEventListener("error", failed);
      window.removeEventListener("message", onMessage);
    };
  }, [config]);
  return h(Player, {
    ref,
    component: composition.component,
    inputProps: config.props,
    durationInFrames: config.durationInFrames,
    fps: config.fps,
    compositionWidth: config.width,
    compositionHeight: config.height,
    playbackRate: rate,
    style: { width: "100%", height: "100%" },
    controls: false,
    clickToPlay: false,
    doubleClickToFullscreen: false,
    spaceKeyToPlayOrPause: false,
    acknowledgeRemotionLicense: true,
  });
};

const start = async () => {
  const style = document.createElement("style");
  style.textContent =
    "html,body{margin:0;height:100%;background:#000;overflow:hidden}" +
    "#video-container{display:none}" +
    "#notvid-player{width:100vw;height:100vh;color:#f88;font:14px system-ui,sans-serif}";
  document.head.appendChild(style);
  const holder = document.createElement("div");
  holder.id = "notvid-player";
  document.body.appendChild(holder);
  try {
    const id = new URLSearchParams(window.location.search).get("composition");
    // Remotion's own render page lists the compositions and runs calculateMetadata().
    window.remotion_setBundleMode({ type: "evaluation" });
    const names = await waitForCompositions();
    if (!names.includes(id)) {
      throw new Error(`There is no composition "${id}". The project has: ${names.join(", ")}`);
    }
    const resolved = await window.remotion_calculateComposition(id);
    const composition = Internals.compositionsRef.current.getCompositions().find((c) => c.id === id);
    const props = NoReactInternals.deserializeJSONWithSpecialTypes(resolved.serializedResolvedPropsWithCustomSchema);
    createRoot(holder).render(h(App, { composition, config: { ...resolved, props } }));
  } catch (error) {
    const message = String(error?.message ?? error);
    send({ type: "error", message });
    holder.textContent = message;
  }
};

let started = false;
const NotVidPlayer = () => {
  useEffect(() => {
    if (!started) {
      started = true;
      start();
    }
  }, []);
  return null;
};

// What Remotion's render page expects from the Studio module it loads.
export const StudioInternals = { Studio: NotVidPlayer };
