# Cuts the real recordings down to the short mp3s the game plays.   python -I sounds.py <downloads> <out>      (needs ffmpeg)
import subprocess, sys, os
from concurrent.futures import ThreadPoolExecutor
src, out = [os.path.abspath(p) for p in sys.argv[-2:]]; os.makedirs(out, exist_ok=True)
G = 'snd/ffsl/x/Prepared SFX Library/'; S = 'snd/shotgun/x/ShotgunSounds/'; F = 'snd/fantozzi/x/Fantozzi-footsteps/flac/Fantozzi-'; Y = 'snd/yell/x/yelling sounds/'; T = 'snd/tabasco/x/sounds/'
# name: (pieces, extra filters, kbps)   a piece is [file, start, length, delay, volume, filters]
C = {
  'pistol1': [[G + '1911/A_42P.wav', .92, 1.5]], 'pistol2': [[G + '1911/A_42P.wav', 4.98, 1.5]],
  'smg1': [[G + 'AK-47/C_28P.wav', .59, 1.1]], 'smg2': [[G + 'AK-47/C_28P.wav', 3.23, 1.1]], 'smg3': [[G + 'AK-47/C_28P.wav', 6.0, 1.1]],
  'shotgun1': [[G + 'Mossberg/N_30P.wav', 1.67, 2], [S + 'Rack.mp3', .6, .5, .42, .3]], 'shotgun2': [[G + 'Mossberg/N_30P.wav', 4.94, 2], [S + 'Rack.mp3', .6, .5, .42, .3]],
  'sniper1': [[G + 'Mosin Nagant/M_26P.wav', 1.11, 2.8], [T + 'mosin.wav', 2.5, .8, .5, .8]], 'sniper2': [[G + 'Mosin Nagant/M_26P.wav', 6.08, 2.8], [T + 'mosin.wav', 2.5, .8, .5, .8]],
  # The game now uses rocket2 and blast1 (Higgsfield) in place of rocket1, boom1 and boom2.
  'rocket1': [['snd/bang/x/cannon_02.ogg', 0, 1.6, 0, .7], ['snd/launch/x/launch/launch.wav', 1.75, 2.2, 0, .8]],
  'boom1': [['snd/chunky/chunky.mp3', 0, 3], ['snd/bang/x/cannon_02.ogg', 0, 1.8, 0, .8, 'asetrate=30000,aresample=44100']], 'boom2': [['snd/chunky/chunky.mp3', 0, 3, 0, 1, 'asetrate=39000,aresample=44100'], [G + 'Mossberg/N_30P.wav', 1.67, 2, 0, .6, 'asetrate=30000,aresample=44100,lowpass=900']],
  'reload-pistol': [['snd/reload/reload.wav', .5, .9]],
  'reload-smg': [['snd/clip/clipload1.wav', 0, .4, .1, .8], ['snd/clip2/clipload2.wav', 0, .3, .85, 1.4], ['snd/reload/reload.wav', 1.0, .4, 1.3, .8]],
  'reload-shotgun': [[S + '5 Shell Reload.mp3', 1.95, .55, 0, .9], [S + '5 Shell Reload.mp3', 3.04, .62, .6, .9], [S + 'Rack.mp3', .6, .5, 1.3, .8]],
  'reload-sniper': [[T + 'mosin.wav', 2.5, .8, .1, 1], ['snd/clip2/clipload2.wav', 0, .3, 1.05, 1.4], [T + 'mosin.wav', 7.46, .62, 1.5, 1.3]],
  'reload-rocket': [['snd/clip/clipload1.wav', 0, .4, .15, .8, 'asetrate=34000,aresample=44100'], ['snd/clicks/clicks.wav', 3.76, .3, 1.0, 1]],
  'empty': [['snd/clicks/clicks.wav', .08, .2]], 'grab': [['snd/reload/reload.wav', 1.0, .35]], 'ammo': [['snd/clip2/clipload2.wav', 0, .3], ['snd/clicks/clicks.wav', 2.26, .2, .16, .8]], 'health': [['snd/clicks/clicks.wav', 3.76, .28], [F + 'SandL1.flac', 0, .3, .2, .8]],
  'thud1': [[F + 'SandR1.flac', 0, .3, 0, 1, 'asetrate=30000,aresample=44100'], ['snd/bang/x/shot_03.ogg', 0, .2, 0, .35, 'lowpass=700']], 'thud2': [[F + 'SandL2.flac', 0, .3, 0, 1, 'asetrate=27000,aresample=44100'], ['snd/bang/x/shot_03.ogg', 0, .2, 0, .35, 'lowpass=600']],
  'chip1': [[F + 'StoneR2.flac', 0, .2, 0, 1, 'asetrate=66000,aresample=44100,highpass=500'], ['snd/bang/x/shot_03.ogg', 0, .18, 0, .5, 'highpass=1200']], 'chip2': [[F + 'StoneL3.flac', 0, .2, 0, 1, 'asetrate=72000,aresample=44100,highpass=500'], ['snd/bang/x/shot_03.ogg', .02, .16, 0, .5, 'highpass=1600']],
  'land': [[F + 'StoneL1.flac', 0, .3, 0, 1, 'asetrate=36000,aresample=44100'], [F + 'StoneR3.flac', 0, .3, .03, .9, 'asetrate=34000,aresample=44100'], [F + 'SandR2.flac', 0, .3, .02, .6]], 'fall': [[F + 'SandR3.flac', 0, .32, 0, 1, 'asetrate=24000,aresample=44100'], [F + 'SandL3.flac', 0, .28, .22, .8, 'asetrate=26000,aresample=44100']],
  'hurt1': [[Y + '3grunt1.wav', .5, .4]], 'hurt2': [[Y + '3grunt3.wav', 0, .46]], 'hurt3': [[Y + '3grunt5.wav', .12, .4]], 'hurt4': [['snd/grunts/grunts.wav', 6.92, .46]],
  'out1': [[Y + '1yell3.wav', .74, .7]], 'out2': [[Y + '2yell2.wav', .36, .7]], 'out3': [['snd/grunts/grunts.wav', 14.44, 1.0]],
}
for i, k in enumerate(('L1', 'R1', 'L2', 'R2', 'L3', 'R3'), 1): C[f'step{i}'] = [[F + f'Stone{k}.flac', 0, .32]]
def cut(item):
    name, parts = item; cmd = ['ffmpeg', '-y', '-v', 'error']; g = []; end = max(p[2] + (p[3] if len(p) > 3 else 0) for p in parts)
    for i, p in enumerate(parts):
        f, at, ln, dl, vol, fx = (p + [0, 1, 'anull'][len(p) - 3:]) if len(p) < 6 else p
        cmd += ['-ss', str(at), '-t', str(ln), '-i', f'{src}/{f}']
        g.append(f'[{i}:a]aresample=44100,aformat=channel_layouts=mono,{fx},afade=t=out:st={ln * .55:.3f}:d={ln * .45:.3f},volume={vol},adelay={int(dl * 1000)}[a{i}]')
    g.append(''.join(f'[a{i}]' for i in range(len(parts))) + f'amix=inputs={len(parts)}:normalize=0:duration=longest,alimiter=limit=0.95:level=disabled,apad=pad_dur=0.02[m]')
    wav = f'{out}/{name}.wav'; subprocess.run(cmd + ['-filter_complex', ';'.join(g), '-map', '[m]', '-ar', '44100', '-c:a', 'pcm_f32le', wav], check=True)
    r = subprocess.run(['ffmpeg', '-i', wav, '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr; peak = float(r.split('max_volume:')[1].split('dB')[0])
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', wav, '-af', f'volume={-1 - peak}dB', '-ac', '1', '-ar', '44100', '-b:a', '80k', '-map_metadata', '-1', f'{out}/{name}.mp3'], check=True); os.remove(wav); return name, round(end, 2), round(peak, 1)
with ThreadPoolExecutor(6) as p: print(*p.map(cut, C.items()))
# Birds and far-off traffic: 24 seconds that loop, the end faded into the start.
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-ss', '4', '-t', '28', '-i', f'{src}/snd/birds/birds.wav', '-ss', '2', '-t', '28', '-i', f'{src}/snd/road/road.ogg', '-filter_complex', '[0:a]aresample=32000,aformat=channel_layouts=mono,highpass=300,loudnorm=I=-26[b];[1:a]aresample=32000,aformat=channel_layouts=mono,lowpass=700,loudnorm=I=-30[r];[b][r]amix=inputs=2:normalize=0,asplit[x][y];[x]atrim=4:28,asetpts=PTS-STARTPTS[p];[y]atrim=0:4,asetpts=PTS-STARTPTS[q];[p][q]acrossfade=d=4:c1=tri:c2=tri[m]', '-map', '[m]', '-ac', '1', '-ar', '32000', '-b:a', '56k', '-map_metadata', '-1', f'{out}/street.mp3'], check=True)
