# Checks and adds translations: python3 build_dict.py hi  (reads keys_num.txt and tr_hi.txt, lines like "12|text", in this folder).
import json, os, re, sys
S = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(S, '..', 'dicts')
keys = {}
for line in open(f'{S}/keys_num.txt', encoding='utf-8'):
    n, text = line.rstrip('\n').split('|', 1)
    keys[int(n)] = text
for lang in sys.argv[1:]:
    tr = {}
    for line in open(f'{S}/tr_{lang}.txt', encoding='utf-8'):
        line = line.rstrip('\n')
        if not line.strip():
            continue
        n, text = line.split('|', 1)
        tr[int(n)] = text.strip()
    missing = [n for n in keys if n not in tr]
    extra = [n for n in tr if n not in keys]
    bad = [n for n in tr if n in keys and sorted(re.findall(r'\{\w+\}', keys[n])) != sorted(re.findall(r'\{\w+\}', tr[n]))]
    if missing or extra or bad:
        print(lang, 'MISSING', missing, 'EXTRA', extra, 'PLACEHOLDERS', bad)
        continue
    existing = json.load(open(f'{OUT}/{lang}.json', encoding='utf-8'))
    existing.update({keys[n]: tr[n] for n in keys})
    json.dump(existing, open(f'{OUT}/{lang}.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0, sort_keys=True)
    print(lang, 'ok', len(existing))
