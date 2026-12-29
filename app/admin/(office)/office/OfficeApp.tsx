'use client';

import { ChevronDown, ChevronsUp, Crosshair, Eye, List, Mic, MicOff, Send, UserRound, Volume2, VolumeX } from 'lucide-react';
import { memo, useEffect, useRef, type CSSProperties } from 'react';
import { saveOfficeAction, tickOfficeTaskAction } from '../../office-actions';
import Logo from '@/components/Logo';
import type { OfficeState } from '@/lib/office';

const fonts = { '--of-head': 'var(--font-fraunces), Georgia, serif', '--of-body': 'var(--font-figtree), system-ui, sans-serif' } as CSSProperties;

/** The page's fixed parts. React draws them once and engine/main.js fills them in, so this never re-renders. */
const Shell = memo(function Shell({ name }: { name: string }) {
  return (
    <>
      <button className="of-skip" type="button" data-act="list">Use the simple list</button>
      <div id="stage" aria-hidden="true"><canvas id="view" /><div id="labels" /></div>

      <header className="bar">
        <a className="of-brand" href="/admin/tasks" title="Back to Tasks"><Logo variant="mark" local alt="" /><b>Squaberry Office</b><span className="beta">Beta</span><span className="sr">, back to Tasks</span></a>
        <p className="where" id="where" />
        <p className="berries" id="berries" hidden><i /><span /></p>
        <nav className="tools" aria-label="Office tools">
          <button type="button" data-act="mic" aria-pressed="false" title="Hold V to talk, or tap V to leave your mic on"><i className="on"><Mic /></i><i className="off"><MicOff /></i><span>Talk</span></button>
          <button type="button" id="view-button" data-act="view" aria-pressed="false"><Eye /><span id="view-label">First person</span></button>
          <button type="button" data-act="look"><UserRound /><span>Avatar</span></button>
          <button type="button" data-act="list" aria-pressed="false"><List /><span id="list-label">List view</span></button>
          <button type="button" data-act="sound" aria-pressed="true" aria-label="Sound"><i className="on"><Volume2 /></i><i className="off"><VolumeX /></i></button>
        </nav>
      </header>

      <main id="main">
        <h1 className="sr">Squaberry Office</h1>
        <form id="intro" className="card" autoComplete="off" aria-labelledby="intro-title">
          <h2 id="intro-title">Come on in, {name}</h2>
          <div className="scroll">
            <fieldset><legend>Your room</legend><div className="chips" id="pick-room" /></fieldset>
            <fieldset><legend>Skin</legend><div className="dots" id="pick-skin" /></fieldset>
            <fieldset><legend>Top</legend><div className="dots" id="pick-top" /></fieldset>
            <fieldset><legend>On your head</legend><div className="chips" id="pick-hat" /></fieldset>
          </div>
          <button className="of-btn" id="enter" disabled>Opening…</button>
          <p className="of-note" id="intro-note" role="status" />
        </form>

        <section id="list" hidden aria-labelledby="list-title">
          <div className="list-in"><h2 id="list-title">Rooms and to-dos</h2><p className="of-lead" id="list-lead" /><div id="cards" /></div>
        </section>

        <aside id="panel" className="card" hidden aria-label="This room">
          <button type="button" className="panel-head" id="panel-toggle" aria-expanded="true"><span><b id="panel-title" /><small id="panel-sub" /></span><i><ChevronDown /></i></button>
          <div id="panel-body" />
        </aside>

        <div id="prompt" className="card" hidden />
        <dialog id="games" className="card" aria-labelledby="games-title">
          <div className="games-head"><h2 id="games-title">Pick a game</h2><button type="button" className="of-btn ghost small" id="games-close">Close</button></div>
          <div id="games-cards" />
        </dialog>
        <div id="hud" hidden>
          <div className="score"><span className="of-team blue"><small id="t0" /><b id="s0">0</b></span><span className="clock" id="clock">60</span><span className="of-team pink"><b id="s1">0</b><small id="t1" /></span></div>
          <button type="button" className="of-btn ghost small" id="quit">Leave game</button>
          <p id="feed" /><p id="count" />
          <div id="result" className="card" hidden role="dialog" aria-labelledby="result-title"><h2 id="result-title" /><p id="result-text" /><div className="acts"><button type="button" className="of-btn" id="again">Play again</button><button type="button" className="of-btn ghost" id="leave">Back to the office</button></div></div>
        </div>
      </main>

      <div id="joy" aria-hidden="true"><i /></div>
      <p id="aim" aria-hidden="true" />
      <button id="jump" type="button"><ChevronsUp /><span>Jump</span></button>
      <button id="fire" type="button" hidden><Crosshair /><span>Fire</span></button>
      <p id="keys" aria-hidden="true" />
      <p id="link" role="status" hidden />
      <div id="toasts" role="status" aria-live="polite" />
      <span id="send-icon" hidden><Send /></span>
    </>
  );
}, () => true);

export default function OfficeApp({ state, live }: { state: OfficeState; live: string }) {
  const root = useRef<HTMLDivElement>(null);
  const start = useRef({ state, live });

  useEffect(() => {
    let stop: (() => void) | null = null, left = false;
    void (async () => {
      const { startOffice } = await import('./engine/main');
      if (left || !root.current) return;
      const end = await startOffice({ root: root.current, state: start.current.state, url: start.current.live, save: saveOfficeAction, tick: tickOfficeTaskAction });
      if (left) end(); else stop = end;
    })();
    return () => { left = true; stop?.(); };
  }, []);

  return <div className="office is-intro" ref={root} style={fonts}><Shell name={state.me.name} /></div>;
}
