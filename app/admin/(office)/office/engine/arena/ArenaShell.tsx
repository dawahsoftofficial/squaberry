import { ArrowDownToLine, ChevronsUp, Crosshair, Heart, Maximize, Menu, Mic, MicOff, RotateCw, Scan, Volume2, VolumeX, Zap } from 'lucide-react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import Logo from '@/components/Logo';

/** Office Arena's fixed parts. React draws them once and main.js fills them in, so this never re-renders. */
function ArenaShell() {
  return (
    <>
      <div id="a-stage"><canvas id="a-view" aria-hidden="true" /></div>
      <div id="a-scope" aria-hidden="true" /><div id="a-ouch" aria-hidden="true" />

      <div className="bar">
        <div className="ar-brand"><span className="mark"><Logo variant="mark" local alt="" /></span><b>Office Arena</b></div>
        <p id="a-link" role="status" hidden />
        <div className="tools" role="group" aria-label="Game tools">
          <button type="button" data-act="mic" aria-pressed="false" aria-label="Talk"><i className="on"><Mic /></i><i className="off"><MicOff /></i></button>
          <button type="button" data-act="sound" aria-pressed="true" aria-label="Sound"><i className="on"><Volume2 /></i><i className="off"><VolumeX /></i></button>
          <button type="button" data-act="full" aria-label="Full screen"><Maximize /></button>
          <button type="button" data-act="menu" aria-label="Menu"><Menu /></button>
        </div>
      </div>

      <form id="a-intro" className="card" autoComplete="off" aria-labelledby="a-intro-title">
        <h2 id="a-intro-title" tabIndex={-1}>5-minute match</h2>
        <p id="a-who" role="status" />
        <fieldset><legend>Who you look like</legend><div className="chips" id="a-pick-look" /></fieldset>
        <div className="chips" id="a-bots-pick"><label className="pick"><input type="checkbox" id="a-with-bots" /><span>Add bots</span></label></div>
        <p className="ar-note" id="a-goal">The most knock-outs wins. Walk over a gun to pick it up.</p>
        <div className="acts"><button className="ar-btn" id="a-play" disabled>Play</button><button type="button" className="ar-btn ghost" id="a-back">Back</button></div>
        <div id="a-loading"><div id="a-loadbar"><span /></div><p className="ar-note" id="a-load" role="status">Loading the street…</p></div>
      </form>
      <section id="a-controls" className="card" aria-labelledby="a-controls-title"><h2 id="a-controls-title">Controls</h2><dl className="keys" /></section>

      <section id="a-hud" hidden aria-label="Game">
        <div id="a-top"><span id="a-clock">5:00</span><span id="a-place" /></div>
        <ol id="a-feed" aria-live="off" />
        <div id="a-cross" aria-hidden="true"><i /><i /><i /><i /><b /></div><div id="a-mark" aria-hidden="true" /><div id="a-dirs" aria-hidden="true" />
        <p id="a-big" role="status" /><p id="a-msg" role="status" />
        <button type="button" id="a-take" hidden />
        <div id="a-vitals">
          <div className="vital hp"><i><Heart /></i><div className="track" role="meter" aria-label="Health" aria-valuemin={0} aria-valuemax={100} aria-valuenow={100} id="a-hp"><span /></div><b id="a-hp-n">100</b></div>
          <div className="vital st"><i><Zap /></i><div className="track" role="meter" aria-label="Stamina" aria-valuemin={0} aria-valuemax={100} aria-valuenow={100} id="a-st"><span /></div></div>
        </div>
        <div id="a-arms"><div id="a-ammo"><small id="a-gun-name" /><p><b id="a-mag" /><span id="a-spare" /></p></div><div id="a-slots" /></div>
      </section>

      <div id="a-touch" hidden>
        <div id="a-joy" aria-hidden="true"><i /></div>
        <button type="button" id="a-t-fire" aria-label="Fire"><Crosshair /></button>
        <button type="button" id="a-t-aim" aria-label="Aim" aria-pressed="false"><Scan /><span>Aim</span></button>
        <button type="button" id="a-t-jump" aria-label="Jump"><ChevronsUp /><span>Jump</span></button>
        <button type="button" id="a-t-duck" aria-label="Crouch" aria-pressed="false"><ArrowDownToLine /><span>Duck</span></button>
        <button type="button" id="a-t-load" aria-label="Reload"><RotateCw /><span>Reload</span></button>
      </div>

      <div id="a-menu" className="over" hidden>
        <div className="card" role="dialog" aria-labelledby="a-menu-title">
          <h2 id="a-menu-title">Menu</h2>
          <p>The match carries on without you, and people can still hit you.</p>
          <dl className="keys" />
          <div className="ar-field"><label htmlFor="a-speed">Look speed</label><input id="a-speed" type="range" min="0.3" max="2.5" step="0.1" defaultValue="1" /></div>
          <div className="acts"><button type="button" className="ar-btn" id="a-resume">Carry on</button><button type="button" className="ar-btn ghost" id="a-bots">Add bots</button><button type="button" className="ar-btn ghost" id="a-quit">Leave the match</button></div>
          <p className="ar-note" id="a-lock-note" role="status" />
        </div>
      </div>

      <div id="a-board" className="over" hidden>
        <div className="card" role="dialog" aria-labelledby="a-board-title">
          <h2 id="a-board-title">Scores</h2><p id="a-board-sub" />
          <table><thead><tr><th scope="col">Player</th><th scope="col">Knock-outs</th><th scope="col">Times out</th></tr></thead><tbody id="a-rows" /></table>
          <div className="acts"><button type="button" className="ar-btn" id="a-again">Play again</button><button type="button" className="ar-btn ghost" id="a-done">Back to the office</button></div>
        </div>
      </div>
    </>
  );
}

/** Draws the Arena's page into `host` at once, and returns how to take it away. */
export function mountShell(host: HTMLElement): () => void {
  const root = createRoot(host);
  flushSync(() => root.render(<ArenaShell />));
  return () => root.unmount();
}
