"""Cuts one recording of the announcer into the game's nine kill calls and makes them big:
a deeper copy under the voice, a boom on the first beat and a short arena echo.
  python announcer.py take.mp3 public/office-arena/sound
Needs ffmpeg and numpy. The recording: see CREDITS.md."""
import subprocess, sys, numpy as np

SR = 44100
NAMES = 'double triple quad monster spree rampage unstoppable legendary shutdown'.split()

def read(path, chain='anull'):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-af', chain, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)

def parts(x):
    """Where each call starts and ends: loud stretches with at least 0.2 s of quiet between them."""
    n = SR // 100; loud = [np.sqrt((x[i:i + n] ** 2).mean()) > 0.02 for i in range(0, len(x) - n, n)]; out = []
    for i, on in enumerate(loud):
        if on and out and i - out[-1][1] < 20: out[-1][1] = i
        elif on: out.append([i, i])
    return [(max(0, a - 2) * n, (b + 4) * n) for a, b in out if b - a > 25]

def main(take, folder):
    x, low = read(take), read(take, 'rubberband=pitch=0.72,lowpass=f=900'); rng = np.random.default_rng(3)
    cuts = parts(x); assert len(cuts) == len(NAMES), cuts
    k = int(SR * 0.7); t = np.arange(k) / SR; room = rng.normal(size=k) * np.exp(-t * 7) * (t > 0.018); room = np.convolve(room, np.ones(9) / 9, 'same'); room /= np.sqrt((room ** 2).sum())
    for name, (a, b) in zip(NAMES, cuts):
        v = x[a:b] / np.abs(x[a:b]).max(); d = low[a:b]; d = d / (np.abs(d).max() + 1e-9); v = v + d[:len(v)] * 0.55 if len(d) >= len(v) else v
        v = np.tanh(v * 1.7) / np.tanh(1.7); out = np.zeros(len(v) + int(SR * 0.45)); out[:len(v)] = v
        wet = np.convolve(v, room)[:len(out)]; out[:len(wet)] += wet * 0.22
        s = np.arange(int(SR * 0.45)) / SR; boom = np.sin(2 * np.pi * (38 * s + 9 * (1 - np.exp(-s * 14)))) * np.exp(-s * 7) * np.minimum(1, s / 0.004); out[:len(boom)] += boom * 0.6
        end = int(SR * 0.3); out[-end:] *= np.linspace(1, 0, end) ** 1.5; out = np.tanh(out * 0.95); out *= 0.94 / np.abs(out).max()
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-b:a', '96k', f'{folder}/call-{name}.mp3'], input=out.astype(np.float32).tobytes(), check=True)
        print(name, round(a / SR, 2), round(b / SR, 2), 'plays', round(len(out) / SR, 2), 'rms', round(float(np.sqrt((v ** 2).mean())), 2))

main(*sys.argv[1:3])
