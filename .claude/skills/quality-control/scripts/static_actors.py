#!/usr/bin/env python3
"""Personajes quietos demasiado tiempo según el timeline (aviso heurístico, solo lectura).

Uso:  python3 -I static_actors.py public/generated/<episodio>/timeline.json [segundos=4]

Para cada plano y cada actor del set del plano, calcula el mayor intervalo sin cambio de
acción, expresión, mirada o desplazamiento y sin hablar (el lip-sync cuenta como movimiento).
Marca "intentional" si el plano tiene freezeAt, grade "freeze" o una pantalla de decisión.
Limitaciones: no sabe si el actor está dentro del encuadre ni si su acción es un ciclo
animado (caminar); por eso es un AVISO que se confirma mirando los fotogramas.
"""
import json, sys

tl = json.load(open(sys.argv[1], encoding='utf-8'))
LIMIT = float(sys.argv[2]) if len(sys.argv) > 2 else 4.0
talk = {}
for l in tl['lines']:
    talk.setdefault(l.get('character'), []).append((l['start'], l['end']))
out = []
for sh in tl['shots']:
    st = tl['sets'].get(sh['set'])
    if not st:
        continue
    intentional = (sh.get('freezeAt') is not None or sh.get('grade') == 'freeze'
                   or any(o.get('type') == 'choice' for o in sh.get('overlays', [])))
    for a in st['actors']:
        ts = {i['t'] for i in a['track']
              if i.get('action') or i.get('moveTo') or i.get('expression') or i.get('look') is not None}
        marks = [sh['start'], sh['end']] + [t for t in ts if sh['start'] < t < sh['end']]
        for s, e in talk.get(a['character'], []):
            if e > sh['start'] and s < sh['end']:
                marks += [max(s, sh['start']), min(e, sh['end'])]
        marks.sort()
        gap = max((b - x for x, b in zip(marks, marks[1:])), default=0)
        if gap > LIMIT:
            out.append({'shot': sh['id'], 'actor': a['id'], 'staticSeconds': round(gap, 2), 'intentional': intentional})
print(json.dumps(out, indent=1, ensure_ascii=False))
