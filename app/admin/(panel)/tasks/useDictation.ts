'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// Speech to text with the browser's own recogniser (Chrome, Edge and Safari; Firefox has none). The
// browser sends the sound to its maker's speech service; this site never receives or stores audio.

type Alternative = { transcript: string };
type ResultList = { length: number; [index: number]: { isFinal: boolean; length: number; [index: number]: Alternative } };
type Recogniser = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: { resultIndex: number; results: ResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

const recogniser = () => {
  const scope = window as unknown as { SpeechRecognition?: new () => Recogniser; webkitSpeechRecognition?: new () => Recogniser };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
};

const problems: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it for this site in your browser’s address bar, then try again.',
  'service-not-allowed': 'This browser won’t allow speech recognition here. Try Chrome or Edge, or type the note.',
  'audio-capture': 'No microphone was found. Plug one in, or type the note.',
  network: 'Speech recognition needs an internet connection. Try again, or type the note.',
  'language-not-supported': 'This browser can’t recognise that language. Pick another, or type the note.',
};

/**
 * After a pause Chrome sometimes throws away a phrase it was still hearing and starts again with the
 * next words ("then send the new banners to" becomes "logos"). True when that has happened, so the
 * earlier words are kept.
 */
function dropped(before: string, now: string): boolean {
  const next = now.trim().toLowerCase();
  const last = before.toLowerCase();
  if (last.length < 12 || !next || next.length >= last.length * 0.6) return false;
  return !last.startsWith(next) && !last.includes(next);
}

/**
 * `onText` gets each finished phrase, with the recogniser's other guesses at it (used to correct
 * misheard words); `interim` is the phrase still being heard.
 */
export function useDictation(onText: (phrase: string, guesses: string[]) => void) {
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Recogniser | null>(null);
  const wanted = useRef(false);
  const pending = useRef('');
  const deliver = useRef(onText);
  useEffect(() => { deliver.current = onText; });

  useEffect(() => {
    setSupported(Boolean(recogniser()));
    return () => { wanted.current = false; if (current.current) current.current.onend = null; current.current?.abort(); };
  }, []);

  const start = useCallback((lang: string) => {
    const Recognition = recogniser();
    if (!Recognition || wanted.current) return;
    setError(null);
    wanted.current = true;
    let quickEnds = 0;

    const listen = () => {
      const speech = new Recognition();
      const began = Date.now();
      let heard = false;
      speech.lang = lang;
      // Android repeats phrases in continuous mode, so there it hears one phrase at a time and restarts.
      speech.continuous = !/Android/i.test(navigator.userAgent);
      speech.interimResults = true;
      speech.maxAlternatives = 5;
      speech.onresult = event => {
        heard = true;
        let partial = '';
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          const phrase = result[0]?.transcript ?? '';
          if (result.isFinal) {
            const guesses = Array.from({ length: result.length }, (_, item) => result[item]?.transcript.trim() ?? '').slice(1);
            if (dropped(pending.current, phrase)) deliver.current(pending.current, []);
            else if (pending.current && pending.current !== phrase.trim()) guesses.push(pending.current);
            pending.current = '';
            if (phrase.trim()) deliver.current(phrase.trim(), guesses.filter(Boolean));
          } else partial += phrase;
        }
        partial = partial.trim();
        if (dropped(pending.current, partial)) deliver.current(pending.current, []);
        pending.current = partial;
        setInterim(pending.current);
      };
      speech.onerror = event => {
        const message = problems[event.error];
        if (message) { wanted.current = false; setError(message); }
      };
      // Browsers stop by themselves after a silence: carry on until the person presses stop.
      speech.onend = () => {
        if (pending.current) deliver.current(pending.current, []);
        pending.current = '';
        setInterim('');
        quickEnds = heard || Date.now() - began > 1000 ? 0 : quickEnds + 1;
        if (quickEnds >= 4) { wanted.current = false; setError('The microphone keeps cutting out. Try again, or type the note.'); }
        if (wanted.current) listen();
        else { current.current = null; setListening(false); }
      };
      current.current = speech;
      try { speech.start(); } catch { wanted.current = false; setListening(false); }
    };
    setListening(true);
    listen();
  }, []);

  const stop = useCallback(() => {
    wanted.current = false;
    current.current?.stop();
  }, []);

  return { supported, listening, interim, error, start, stop };
}
