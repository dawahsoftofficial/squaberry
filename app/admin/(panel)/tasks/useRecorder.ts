'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// Records a voice note and hands it to `deliver`: the AI manager's chat sends it as a message, and the
// speak page (/speak) turns it into tasks. If that fails, the recording is held (in memory only) so it can
// be tried again without repeating it all.

const MAX_SECONDS = 10 * 60;
const formats = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];

function micProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'The microphone is blocked. Allow it for this site in your browser’s address bar, then try again.';
  if (name === 'NotFoundError') return 'No microphone was found. Plug one in, or type the note.';
  if (name === 'NotReadableError') return 'Another app is using the microphone. Close it, then try again.';
  return 'The microphone couldn’t be started. Try again, or type the note.';
}

/** Sends a recording on. Returns something to tell the person, or null; throws if it should be tried again. */
type Deliver = (audio: Blob) => Promise<string | null>;

/** Turns a recording into text. Throws with something to tell the person. */
export async function transcribeNote(projectId: number, audio: Blob): Promise<string> {
  const body = new FormData();
  body.set('project', String(projectId));
  body.set('audio', audio, 'note');
  const response = await fetch('/admin/tasks/transcribe', { method: 'POST', body });
  const reply = (await response.json().catch(() => ({}))) as { text?: string; error?: string };
  if (!response.ok || reply.text === undefined) throw new Error(reply.error || (response.status === 413 ? 'That recording is too long for the server.' : 'The recording couldn’t be sent.'));
  if (!reply.text) throw new Error('No words were heard in this note.');
  return reply.text;
}

export function useRecorder(onAudio: Deliver) {
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const starting = useRef(false);
  const unsent = useRef<Blob | null>(null);
  const level = useRef<HTMLElement | null>(null);
  const alive = useRef(true);
  const cancelled = useRef(false);
  const deliver = useRef(onAudio);
  useEffect(() => { deliver.current = onAudio; });

  useEffect(() => {
    alive.current = true;
    setSupported(typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia));
    return () => { alive.current = false; if (recorder.current?.state === 'recording') recorder.current.stop(); };
  }, []);

  const send = useCallback(async (audio: Blob) => {
    unsent.current = audio;
    setCanRetry(false);
    setError(null);
    setTranscribing(true);
    try {
      setError(await deliver.current(audio));
      unsent.current = null;
    } catch (problem) {
      setError(`${problem instanceof Error && !(problem instanceof TypeError) ? problem.message : 'The recording couldn’t be sent. Check your connection.'} Your recording is still here.`);
      setCanRetry(true);
    }
    setTranscribing(false);
  }, []);

  const start = useCallback(async () => {
    if (starting.current || recorder.current) return;
    starting.current = true;
    cancelled.current = false;
    setError(null);
    setCanRetry(false);
    unsent.current = null;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (problem) {
      starting.current = false;
      setError(micProblem(problem));
      return;
    }
    starting.current = false;
    const release = () => stream.getTracks().forEach(track => track.stop());
    if (!alive.current) { release(); return; }

    // The microphone's level moves the ring round the button, and tells silence from speech.
    const meter = new AudioContext();
    const analyser = meter.createAnalyser();
    analyser.fftSize = 512;
    meter.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let loudest = 0;
    const watch = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const loudness = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
      loudest = Math.max(loudest, loudness);
      level.current?.style.setProperty('--level', Math.min(1, loudness * 8).toFixed(2));
    }, 80);

    const chunks: Blob[] = [];
    const media = new MediaRecorder(stream, { mimeType: formats.find(type => MediaRecorder.isTypeSupported(type)), audioBitsPerSecond: 32_000 });
    const limit = window.setTimeout(() => { if (media.state === 'recording') media.stop(); }, MAX_SECONDS * 1000);
    media.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    media.onstop = () => {
      window.clearInterval(watch);
      window.clearTimeout(limit);
      level.current?.style.removeProperty('--level');
      const running = meter.state === 'running';
      void meter.close();
      release();
      recorder.current = null;
      if (!alive.current) return;
      setListening(false);
      if (cancelled.current) return;
      // Silence would only come back as made-up words, so it isn't sent.
      if (running && loudest < 0.004) { setError('The microphone picked up no sound. Check it isn’t muted, and that the right one is chosen.'); return; }
      void send(new Blob(chunks, { type: media.mimeType }));
    };
    recorder.current = media;
    media.start(1000);
    setListening(true);
  }, [send]);

  const stop = useCallback(() => { if (recorder.current?.state === 'recording') recorder.current.stop(); }, []);
  /** Stops and throws the recording away. */
  const cancel = useCallback(() => { cancelled.current = true; stop(); }, [stop]);
  const retry = useCallback(() => { if (unsent.current) void send(unsent.current); }, [send]);

  return { supported, listening, transcribing, error, canRetry, level, start, stop, cancel, retry };
}
