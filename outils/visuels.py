# Construit secours.js : visuels de remplacement (images.pokemontcg.io) pour les cartes TCGdex,
# appariées une à une par numéro ET nom anglais. 
# Sources : github.com/tcgdex/cards-database et github.com/PokemonTCG/pokemon-tcg-data
# Usage : python3 -I outils/visuels.py <cards-database> <pokemon-tcg-data> secours.js
import os, re, sys, json, glob, collections, unicodedata, subprocess
tcgdex, ptcg, out = sys.argv[1:4]
def norm(s):
    s = s.replace('♀', ' f').replace('♂', ' m').replace('δ', ' delta').replace('★', ' star').replace('☆', ' star')
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]', '', s)
def num(s):
    m = re.match(r'^([A-Z]*)0*(\d*)([A-Za-z]*)$', str(s).upper())
    return ''.join(m.groups()) if m else str(s).upper()

psets = {s['id']: s for s in json.load(open(os.path.join(ptcg, 'sets/en.json')))}
pcards = {os.path.basename(f)[:-5]: json.load(open(f)) for f in glob.glob(os.path.join(ptcg, 'cards/en/*.json'))}
index = collections.defaultdict(list)          # (numéro, nom) -> [(set, carte)]
for sid, cards in pcards.items():
    for c in cards: index[(num(c['number']), norm(c['name']))].append((sid, c))

root = os.path.join(tcgdex, 'data'); result = {}; report = []
for serie in sorted(os.listdir(root)):
    sp = os.path.join(root, serie)
    if not os.path.isdir(sp) or 'Pocket' in serie: continue
    for st in sorted(os.listdir(sp)):
        d = os.path.join(sp, st)
        if not os.path.isdir(d): continue
        meta = open(d + '.ts').read()
        m = re.search(r'\bid:\s*["\']([^"\']+)', meta)
        if not m: continue
        tid = m.group(1)
        cards = []
        for f in sorted(os.listdir(d)):
            if not f.endswith('.ts'): continue
            t = open(os.path.join(d, f)).read()
            # Nom de la carte (indentation de premier niveau, pas celui d'une attaque).
            nm = re.search(r'(?m)^(?:\t| {4}| {2})name:\s*\{[^}]*?\ben:\s*(["\'])((?:\\.|(?!\1).)*)\1', t)
            if nm: cards.append((f[:-3], nm.group(2).replace('\\', '')))
        hits = {loc: index.get((num(loc), norm(n)), []) for loc, n in cards}
        score = collections.Counter(s for h in hits.values() for s in {x[0] for x in h})
        # Nom du set : départage les rééditions qui partagent numéros et noms.
        en = re.search(r'\ben:\s*(["\'])((?:\\.|(?!\1).)*)\1', meta)
        sname = norm(en.group(2).replace('\\', '')) if en else norm(st)
        same = [s for s, v in psets.items() if norm(v['name']) == sname and score[s]]
        best = max(same, key=lambda s: score[s]) if same else None
        if not best and score:
            s, n = score.most_common(1)[0]
            # Sans nom identique, exiger une correspondance quasi complète sur un set d'au moins 5 cartes.
            second = score.most_common(2)[1][1] if len(score) > 1 else 0
            if n >= 5 and (n >= 0.8 * len(cards) or (n >= 0.5 * len(cards) and n >= 2 * second)): best = s
        urls = {}
        if best:
            for loc, h in hits.items():
                c = next((c for s, c in h if s == best), None)
                u = c and c.get('images', {}).get('small', '')
                mm = u and re.match(r'^https://images\.pokemontcg\.io/([^/]+)/([^/]+)\.png$', u)
                if mm: urls[loc] = (mm.group(1), mm.group(2))
        if urls:
            prefix = collections.Counter(v[0] for v in urls.values()).most_common(1)[0][0]
            diff = {loc: (n if p == prefix else p + '/' + n) for loc, (p, n) in urls.items() if not (p == prefix and n == loc)}
            same_ids = [loc for loc, (p, n) in urls.items() if p == prefix and n == loc]
            result[tid] = [prefix, ' '.join(same_ids), diff]
        report.append((tid, st, best, len(urls), len(cards)))
js = ('// Visuels de secours (images.pokemontcg.io), utilisés quand TCGdex n\'en a pas.\n'
      '// Fichier généré par appariement numéro + nom anglais : [dossier, numéros identiques, exceptions].\n'
      'window.SECOURS = ' + json.dumps(result, ensure_ascii=False, separators=(',', ':'), sort_keys=True) + ';\n')
open(out, 'w').write(js)
print('sets', len(result), 'cartes', sum(len(v[1].split()) + len(v[2]) for v in result.values()), 'octets', len(js.encode()))
for tid, st, best, n, tot in report:
    if n < tot: print(f'{tid:12} {st[:38]:38} -> {best} {n}/{tot}')
