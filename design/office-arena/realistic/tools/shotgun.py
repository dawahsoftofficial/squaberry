"""Makes shotgun3.mp3 and shotgun4.mp3 for public/office-arena/sound: the recorded shotgun and rifle shots (see
CREDITS.md) under a low thump, with a longer tail, then the pump. The first cut was nearly all hiss.
Run from the repository root. Needs ffmpeg and numpy."""
import subprocess, numpy as np
D = 'public/office-arena/sound/'; SR = 44100; N = int(1.75 * SR)
def load(n):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', D + n + '.mp3', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    a = np.frombuffer(raw, dtype=np.float32).copy(); s = int(np.argmax(np.abs(a) > 0.08)); return a[max(0, s - 60):]
def band(a, lo, hi):
    F = np.fft.rfft(a); f = np.fft.rfftfreq(len(a), 1 / SR); g = 1 / (1 + (np.maximum(lo, 1) / np.maximum(f, 1)) ** 4) * 1 / (1 + (f / hi) ** 4); return np.fft.irfft(F * g, len(a)).astype(np.float32)
def fit(a, at=0): o = np.zeros(N, np.float32); i = int(at * SR); n = min(len(a), N - i); o[i:i + n] = a[:n]; return o
def slow(a, k): return np.interp(np.arange(0, len(a) - 1, k), np.arange(len(a)), a).astype(np.float32)
def level(a): return a / max(1e-6, np.abs(a).max())
def make(n, seed, rate, out):
    r = np.random.default_rng(seed); t = np.arange(N) / SR
    crack = level(band(fit(load(n)[:int(0.35 * SR)]), 300, 7000)); rifle = level(band(fit(slow(load('sniper%d' % seed), rate)), 60, 2600))
    hz = 62 + 110 * np.exp(-t / 0.035); thump = np.sin(2 * np.pi * np.cumsum(hz) / SR) * np.exp(-t / 0.09) * np.minimum(1, t / 0.002)
    blast = level(band(r.standard_normal(N).astype(np.float32), 170, 1900)) * (np.exp(-t / 0.055) + 0.16 * np.exp(-t / 0.3)) * np.minimum(1, t / 0.001)
    shot = 0.8 * crack + 0.8 * rifle + 0.3 * thump + 1.7 * blast; shot = np.tanh(shot * 1.7) * 0.9
    pump = level(band(load('shotgun1')[int(0.62 * SR):int(1.25 * SR)], 250, 6500)); mix = shot + 0.26 * fit(pump, 0.52); mix *= np.minimum(1, (N - np.arange(N)) / (0.15 * SR)); mix = 0.93 * mix / np.abs(mix).max()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-i', '-', '-b:a', '96k', D + out + '.mp3'], input=mix.astype(np.float32).tobytes(), check=True)
    F = np.abs(np.fft.rfft(mix[:SR], SR)) ** 2; b = lambda lo, hi: F[lo:hi].sum() / F.sum(); e = lambda a, z: float(np.sqrt((mix[int(a * SR):int(z * SR)] ** 2).mean()))
    print(out, 'below 120 Hz %.2f, to 500 %.2f, to 2k %.2f, above %.2f' % (b(20, 120), b(120, 500), b(500, 2000), b(2000, 20000)), 'loudness', [round(e(*x), 3) for x in ((0, .05), (.05, .1), (.1, .2), (.2, .4), (.5, .8), (.8, 1.1))])
make('shotgun1', 1, 0.72, 'shotgun3'); make('shotgun2', 2, 0.66, 'shotgun4')
