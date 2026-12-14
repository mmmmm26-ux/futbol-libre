#!/usr/bin/env python3
"""Mediciones técnicas de un MP4 para control de calidad (solo lectura, sin red, sin créditos).

Uso:  python3 -I measure.py <video.mp4> [timeline.json] > medidas.json

Ejecuta ffprobe y ffmpeg (ebur128, blackdetect, freezedetect, decodificación completa) y,
si se pasa el timeline, cruza los negros y congelados con las transiciones y planos
intencionales. No decide BLOQUEANTE/AVISO: eso lo hace la skill quality-control.
"""
import json, re, subprocess, sys


def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True)
    return p.returncode, p.stdout, p.stderr


def probe(f):
    _, out, _ = run(['ffprobe', '-v', 'error', '-show_entries',
                     'stream=index,codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,pix_fmt,sample_rate,channels,nb_frames,start_time,duration',
                     '-show_entries', 'format=duration,size,bit_rate', '-of', 'json', f])
    return json.loads(out)


def loudness(f):
    _, _, err = run(['ffmpeg', '-hide_banner', '-nostats', '-i', f, '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-'])
    summ = err[err.rfind('Summary:'):]
    g = lambda pat: float(m.group(1)) if (m := re.search(pat, summ)) else None
    return {'integratedLufs': g(r'I:\s+(-?[\d.]+) LUFS'), 'lraLu': g(r'LRA:\s+(-?[\d.]+) LU'), 'truePeakDbtp': g(r'Peak:\s+(-?[\d.]+) dBFS')}


def intervals(f, vf, key):
    _, _, err = run(['ffmpeg', '-hide_banner', '-nostats', '-i', f, '-vf', vf, '-an', '-f', 'null', '-'])
    if key == 'black':
        return [{'start': float(a), 'end': float(b), 'duration': float(c)}
                for a, b, c in re.findall(r'black_start:([\d.]+) black_end:([\d.]+) black_duration:([\d.]+)', err)]
    starts = [float(x) for x in re.findall(r'freeze_start: ([\d.]+)', err)]
    durs = [float(x) for x in re.findall(r'freeze_duration: ([\d.]+)', err)]
    ends = [float(x) for x in re.findall(r'freeze_end: ([\d.]+)', err)]
    return [{'start': s, 'duration': durs[i] if i < len(durs) else None, 'end': ends[i] if i < len(ends) else None} for i, s in enumerate(starts)]


def decode_errors(f):
    code, _, err = run(['ffmpeg', '-v', 'error', '-i', f, '-f', 'null', '-'])
    lines = [l for l in err.splitlines() if l.strip()]
    return {'exitCode': code, 'errors': lines[:20], 'count': len(lines)}


def annotate(items, tl, tol=0.25):
    """Marca cada intervalo como 'intencional' si coincide con una transición o un plano congelado/decisión."""
    if not tl:
        return items
    for it in items:
        end = it['end'] if it.get('end') is not None else it['start'] + (it.get('duration') or 0)
        why = []
        for sh in tl['shots']:
            for side, t in (('in', sh['start']), ('out', sh['end'])):
                tr = sh['transitionIn' if side == 'in' else 'transitionOut']
                if tr and tr.get('type') != 'cut' and it['start'] - tol <= t <= end + tol:
                    why.append(f"transición {tr['type']} ({side}) de {sh['id']}")
            overlaps = sh['start'] < end and sh['end'] > it['start']
            if overlaps and (sh.get('freezeAt') is not None or sh.get('grade') == 'freeze'):
                why.append(f"plano congelado {sh['id']}")
            if overlaps and any(o.get('type') == 'choice' for o in sh.get('overlays', [])):
                why.append(f"pantalla de decisión {sh['id']}")
            if overlaps and re.search(r'negro|black', sh['id'], re.I):
                why.append(f"plano a negro {sh['id']}")
        it['matches'] = sorted(set(why))
    return items


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    f = sys.argv[1]
    tl = json.load(open(sys.argv[2], encoding='utf-8')) if len(sys.argv) > 2 else None
    res = {
        'file': f,
        'probe': probe(f),
        'loudness': loudness(f),
        'black': annotate(intervals(f, 'blackdetect=d=0.1:pic_th=0.98:pix_th=0.10', 'black'), tl),
        'freeze': annotate(intervals(f, 'freezedetect=n=0.003:d=4', 'freeze'), tl),
        'decode': decode_errors(f),
    }
    if tl:
        res['timeline'] = {'duration': tl['duration'], 'shots': len(tl['shots']),
                           'firstSpeech': min((l['start'] for l in tl['lines']), default=None)}
    json.dump(res, sys.stdout, indent=2, ensure_ascii=False)
    print()


if __name__ == '__main__':
    main()
