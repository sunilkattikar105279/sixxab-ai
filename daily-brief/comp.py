# Composite: graph.mp4 + vo.wav + 3 lip-synced clone clips + lower3.png + opener.png -> final.mp4
# usage: python3 comp.py <close_clip.mp4> [close_start_offset_seconds]
import subprocess,json,sys,imageio_ffmpeg
FF=imageio_ffmpeg.get_ffmpeg_exe()
close=sys.argv[1]; cstart=float(sys.argv[2]) if len(sys.argv)>2 else 0.0
s=json.load(open('story.json')); S=[];t=0
for l in s['lines']: S.append(t); t+=l['dur']+0.35
D=[l['dur'] for l in s['lines']]; N=len(D)-1; MID=4
clips=[('c_open.mp4',0,S[0],S[0]+D[0]+0.1),('c_mid.mp4',0,S[MID],S[MID]+D[MID]+0.1),(close,cstart,S[N]+cstart,S[N]+D[N]+0.1)]
inp=['-i','graph.mp4','-i','vo.wav']
for c in clips: inp+=['-i',c[0]]
inp+=['-loop','1','-i','lower3.png','-loop','1','-i','opener.png']
fc=[]; last='[0:v]'
for i,(f,st,a,b) in enumerate(clips):
    tr=f'trim=start={st},' if st else ''
    fc.append(f'[{i+2}:v]{tr}scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setpts=PTS-STARTPTS+{a:.3f}/TB[c{i}]')
for i,(f,st,a,b) in enumerate(clips):
    fc.append(f"{last}[c{i}]overlay=0:0:enable='between(t,{a:.3f},{b:.3f})':eof_action=pass[o{i}]"); last=f'[o{i}]'
en='+'.join(f"between(t,{a:.3f},{b:.3f})" for f,st,a,b in clips)
fc.append(f"{last}[5:v]overlay=0:0:enable='{en}':shortest=1[l3]")
fc.append(f"[l3][6:v]overlay=0:0:enable='between(t,0,{S[0]+D[0]+0.1:.3f})':shortest=1[v]")
cmd=[FF,'-y','-loglevel','error']+inp+['-filter_complex',';'.join(fc),'-map','[v]','-map','1:a','-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-ar','48000','-t',f'{t-0.35+1.2:.2f}','-movflags','+faststart','final.mp4']
r=subprocess.run(cmd,capture_output=True,text=True); print(r.stderr[-800:]); print('ok')
