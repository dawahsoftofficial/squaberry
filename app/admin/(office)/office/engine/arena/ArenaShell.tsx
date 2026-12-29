import { ArrowDownToLine, ChevronsUp, Crosshair, Heart, Maximize, Menu, Mic, MicOff, Minus, Plus, RotateCw, Rocket, Scan, Volume2, VolumeX, Zap } from 'lucide-react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import Logo from '@/components/Logo';

/** Office Arena's fixed parts. React draws them once and main.js fills them in, so this never re-renders. */
function ArenaShell() {
  return (
    <>
      <div id="a-stage">{/* The TV in the bazaar goes in here, under the picture (tv.js). */}<canvas id="a-view" aria-hidden="true" /></div>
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
        <h2 id="a-intro-title" tabIndex={-1}>Start a match</h2>
        <p id="a-who" role="status" />
        <div id="a-setup">
          <fieldset><legend>Arena</legend><div className="chips" id="a-pick-map" /></fieldset>
          <fieldset><legend>Length</legend><div className="chips" id="a-pick-minutes" /></fieldset>
          <fieldset><legend>Bots</legend><div className="step" id="a-bots"><button type="button" data-by="-" aria-label="One bot fewer"><Minus /></button><output>No bots</output><button type="button" data-by="+" aria-label="One more bot"><Plus /></button></div></fieldset>
          <fieldset><legend>How good the bots are</legend><div className="chips levels" id="a-pick-level" /></fieldset>
        </div>
        <label className="ar-row" id="a-voices-row"><b>People’s voices in the bazaar</b><input type="checkbox" id="a-voices" defaultChecked /></label>
        <fieldset id="a-look"><legend>Who you look like</legend><div className="chips" id="a-pick-look" /></fieldset>
        <p id="a-looks-like" hidden>You look like: <b id="a-look-name" /><button type="button" id="a-change-look">Change</button></p>
        <div className="acts" id="a-extras"><button type="button" className="ar-btn ghost" id="a-scores" hidden>All-time scores</button><button type="button" className="ar-btn ghost" id="a-share" hidden>Invite a guest</button></div>
        <div className="acts"><button className="ar-btn" id="a-play" disabled>Play</button><button type="button" className="ar-btn ghost" id="a-back">Back</button></div>
        <div id="a-loading"><div id="a-loadbar"><span /></div><p className="ar-note" id="a-load" role="status">Loading the street…</p></div>
      </form>
      <section id="a-controls" className="card" aria-labelledby="a-controls-title"><h2 id="a-controls-title">Controls</h2><dl className="keys" /></section>

      <section id="a-hud" hidden aria-label="Game">
        <div id="a-top"><span id="a-clock">5:00</span><span id="a-place" /></div>
        <div id="a-side"><ol id="a-stand" aria-label="Most kills" /><ol id="a-feed" aria-live="off" /></div>
        <div id="a-cross" aria-hidden="true"><i /><i /><i /><i /><b /></div><div id="a-lob" aria-hidden="true" hidden>{[10, 20, 30].map((m) => <i key={m} data-m={m}><small>{m} m</small></i>)}</div><div id="a-mark" aria-hidden="true" /><div id="a-dirs" aria-hidden="true" />
        <p id="a-call" role="status" /><p id="a-big" role="status" /><div id="a-ring" aria-hidden="true" hidden><b /></div><p id="a-msg" role="status" />
        <button type="button" id="a-take" hidden />
        <div id="a-vitals">
          <div className="vital hp"><i><Heart /></i><div className="track" role="meter" aria-label="Health" aria-valuemin={0} aria-valuemax={100} aria-valuenow={100} id="a-hp"><span /></div><b id="a-hp-n">100</b></div>
          <div className="vital st"><i><Zap /></i><div className="track" role="meter" aria-label="Stamina" aria-valuemin={0} aria-valuemax={100} aria-valuenow={100} id="a-st"><span /></div></div>
          <p id="a-boots" hidden><Rocket />Jump boots</p>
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
          <div className="ar-field"><label htmlFor="a-speed">Look speed</label><input id="a-speed" type="range" min="0.3" max="2.5" step="0.1" defaultValue="1" /></div>
          <div className="ar-row"><b>Bots</b><div className="step" id="a-menu-bots"><button type="button" data-by="-" aria-label="One bot fewer"><Minus /></button><output>No bots</output><button type="button" data-by="+" aria-label="One more bot"><Plus /></button></div></div>
          <fieldset className="ar-level"><legend>How good the bots are</legend><div className="chips levels" id="a-menu-level" /></fieldset>
          <button type="button" className="ar-btn ghost ar-revive" id="a-revive" hidden>Bring back the killed</button>
          <div className="acts"><button type="button" className="ar-btn" id="a-resume">Carry on</button><button type="button" className="ar-btn ghost" id="a-open-sounds">Sounds</button><button type="button" className="ar-btn ghost" id="a-menu-share">Invite a guest</button><button type="button" className="ar-btn ghost" id="a-quit">Leave the match</button></div>
          <p className="ar-note" id="a-lock-note" role="status" />
          <dl className="keys" />
        </div>
      </div>

      <div id="a-sounds" className="over" hidden>
        <div className="card" role="dialog" aria-labelledby="a-sounds-title">
          <h2 id="a-sounds-title">Sounds</h2>
          <label className="ar-row"><b>All sounds</b><input type="checkbox" id="a-sound-on" defaultChecked /></label>
          <div id="a-sliders" />
          <div className="acts"><button type="button" className="ar-btn" id="a-sounds-done">Done</button></div>
        </div>
      </div>

      <div id="a-best" className="over" hidden>
        <div className="card" role="dialog" aria-labelledby="a-best-title">
          <h2 id="a-best-title" tabIndex={-1}>All-time scores</h2><p id="a-best-sub" role="status" />
          <table><thead><tr><th scope="col">Player</th><th scope="col">Kills</th><th scope="col">Deaths</th><th scope="col">Wins</th><th scope="col">Best spree</th></tr></thead><tbody id="a-best-rows" /></table>
          <div className="acts"><button type="button" className="ar-btn" id="a-best-done">Done</button><button type="button" className="ar-btn ghost" id="a-reset" hidden>Reset all scores</button></div>
        </div>
      </div>

      <div id="a-invite" className="over" hidden>
        <form className="card" role="dialog" aria-labelledby="a-invite-title" autoComplete="off">
          <h2 id="a-invite-title" tabIndex={-1}>Invite a guest</h2>
          <p>Anyone with the link and the password can join your matches from their browser. They can’t see anything else of ours.</p>
          <div id="a-invite-new"><label htmlFor="a-invite-pass">Choose a password</label><input id="a-invite-pass" type="text" minLength={4} maxLength={60} autoCapitalize="off" spellCheck={false} /></div>
          <dl id="a-invite-open" hidden><div><dt>Link</dt><dd id="a-invite-link" /></div><div><dt>Password</dt><dd id="a-invite-word" /></div></dl>
          <p className="ar-note" id="a-invite-note" role="status" />
          <div className="acts"><button className="ar-btn" id="a-invite-go">Make the link</button><button type="button" className="ar-btn ghost" id="a-invite-stop" hidden>Close the link</button><button type="button" className="ar-btn ghost" id="a-invite-done">Done</button></div>
        </form>
      </div>

      <div id="a-board" className="over" hidden>
        <div className="card" role="dialog" aria-labelledby="a-board-title">
          <h2 id="a-board-title">Scores</h2><p id="a-board-sub" />
          <table><thead><tr><th scope="col">Player</th><th scope="col">Kills</th><th scope="col">Deaths</th></tr></thead><tbody id="a-rows" /></table>
          <div className="acts"><button type="button" className="ar-btn" id="a-again">Play again</button><button type="button" className="ar-btn ghost" id="a-again-setup">Change arena</button><button type="button" className="ar-btn ghost" id="a-done">Leave</button></div>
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
