# -*- coding: utf-8 -*-
"""Génère, à chaque déploiement, la base de connaissances de l'assistant Naïm et les pages d'aide publiques ancrées :
  naim-kb.json            (contrat : rayanem-dev/naim → docs/CONTRAT-NAIM-KB.md)
  aide-fr.html, aide-en.html, aide-ar.html   (les `url` des passages pointent vers leurs ancres)
Source UNIQUE : le manuel utilisateur (tools/kit/contenu.py, déjà publié en PDF) : rien n'est recopié à la main.
Usage : python3 tools/naim/generer.py DOSSIER_SORTIE
Contrôles : version = site/version.json ; longueurs, nombre et taille ; aucun contenu interne ni donnée personnelle.
"""
import os, sys, re, json, html
RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
sys.path.insert(0, os.path.join(RACINE, 'tools', 'kit'))
from contenu import MANUEL, LIEN, LIEN_DEMO, MAIL

SORTIE = sys.argv[1] if len(sys.argv) > 1 else '.'
os.makedirs(SORTIE, exist_ok=True)
VERSION = json.load(open(os.path.join(RACINE, 'site', 'version.json'), encoding='utf-8'))['version']
SLUGS = ['demarrer', 'accueil', 'seances', 'sessions', 'paiements', 'calendrier', 'chauffeur', 'reglages']
RESPONSABLE = {'reglages'}
SITE = {'fr': 'le site de Darsy+', 'en': 'the Darsy+ site', 'ar': 'موقع «درسي+»'}
POINTS = {'fr': "{t} : l'essentiel", 'en': '{t}: key points', 'ar': '{t}: أهم النقاط'}
RETOUR = {'fr': "← Retour à Darsy+", 'en': '← Back to Darsy+', 'ar': 'العودة إلى «درسي+» →'}
FAQ_ID = 'faq'
INTERDITS = re.compile(r'[ée]diteur|console|\badmin|github|supr[eê]me|raw\.githubusercontent|api/|jeton|token', re.I)
MONTANT = re.compile(r'(?<![\d.,])[1-9][\d ]*\s?(?:DA|DZD|د\.ج)(?![A-Za-z])')
MAILS_OK = {'darsy@jawladev.com', 'contact@jawladev.com'}

def nettoyer(t, lang):
    t = t.replace(LIEN_DEMO, '').replace(LIEN, SITE[lang])
    t = re.sub(r'https?://\S+', '', t)
    return re.sub(r'\s+', ' ', t).strip()

def phrase(t):
    t = t.strip()
    return t if t[-1:] in '.!?؟…' else t + '.'

passages = []; pages = {}
for lang in ('fr', 'en', 'ar'):
    d = MANUEL[lang]
    corps = []
    for i, (cle, titre, paras, puces) in enumerate(d['sections']):
        slug = SLUGS[i]; aud = 'responsable' if slug in RESPONSABLE else 'utilisateur'
        url = 'aide-%s.html#%s' % (lang, slug)
        txt = ' '.join(phrase(nettoyer(p, lang)) for p in paras)
        pts = [nettoyer(p, lang) for p in puces if LIEN_DEMO not in p and 'demo' not in p.lower()]
        passages.append({'id': slug, 'langue': lang, 'titre': titre, 'texte': txt, 'url': url, 'audience': aud})
        if pts:
            passages.append({'id': slug + '-points', 'langue': lang, 'titre': POINTS[lang].format(t=titre), 'texte': ' '.join(phrase(p) for p in pts), 'url': url, 'audience': aud})
        corps.append((slug, titre, [nettoyer(p, lang) for p in paras], [nettoyer(p, lang) for p in puces if LIEN_DEMO not in p]))
    for n, (q, r) in enumerate(d['faqs'], 1):
        txt = r if len(r) >= 40 else q + ' ' + r
        passages.append({'id': '%s-%d' % (FAQ_ID, n), 'langue': lang, 'titre': q, 'texte': txt, 'url': 'aide-%s.html#%s' % (lang, FAQ_ID), 'audience': 'utilisateur'})
    pages[lang] = (d, corps)

# ---------------- contrôles
erreurs = []
for p in passages:
    if not re.fullmatch(r'[a-z0-9][a-z0-9._-]{1,79}', p['id']): erreurs.append('id invalide ' + p['id'])
    if not 3 <= len(p['titre']) <= 120: erreurs.append('titre hors limites : %s/%s' % (p['id'], p['langue']))
    if not 40 <= len(p['texte']) <= 1200: erreurs.append('texte hors limites (%d) : %s/%s' % (len(p['texte']), p['id'], p['langue']))
    if re.search(r'https?://|<[a-z/]|\*\*', p['texte']): erreurs.append('adresse/balise dans le texte : %s/%s' % (p['id'], p['langue']))
    for champ in ('titre', 'texte'):
        if INTERDITS.search(p[champ]) or MONTANT.search(p[champ]): erreurs.append('terme interdit (%s) : %s/%s' % (champ, p['id'], p['langue']))
        for m in re.findall(r'[\w.+-]+@[\w-]+\.[\w.]+', p[champ]):
            if m.lower() not in MAILS_OK: erreurs.append('e-mail interdit ' + m)
        if re.search(r'(?<!\d)(?:\+?\d[\d .-]{8,}\d)(?!\d)', p[champ]): erreurs.append('numéro de téléphone ? %s/%s' % (p['id'], p['langue']))
ids_par_langue = {l: {p['id'] for p in passages if p['langue'] == l} for l in ('fr', 'en', 'ar')}
if not (ids_par_langue['fr'] == ids_par_langue['en'] == ids_par_langue['ar']): erreurs.append('les identifiants doivent être les mêmes dans les trois langues')
doc = {'schema': 1, 'appli': 'darsy', 'version': VERSION, 'passages': passages}
brut = json.dumps(doc, ensure_ascii=False, indent=1)
if len(passages) > 600 or len(brut.encode('utf-8')) > 400 * 1024: erreurs.append('fichier trop gros')
if erreurs:
    print('\n'.join('✗ ' + e for e in erreurs)); sys.exit(1)
open(os.path.join(SORTIE, 'naim-kb.json'), 'w', encoding='utf-8').write(brut + '\n')

# ---------------- pages d'aide ancrées
CSS = ":root{--bg:#f5f6fa;--fg:#1c1f33;--mut:#5b607a;--pri:#3b5bdb;--card:#fff;--bd:#e3e5f3}@media(prefers-color-scheme:dark){:root{--bg:#14172a;--fg:#e8eaf6;--mut:#a3a8c8;--pri:#8ea2ff;--card:#1d2138;--bd:#2c3150}}" \
      "*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,'Segoe UI',Roboto,sans-serif}" \
      "header{background:linear-gradient(135deg,#3b5bdb,#7048e8);color:#fff;padding:14px 16px}header a{color:#fff;text-decoration:none;font-weight:700}" \
      "main{max-width:760px;margin:0 auto;padding:16px}h1{margin:.4em 0 .2em;font-size:1.6rem}.sub{color:var(--mut);margin:0 0 1em}nav ol{padding-inline-start:1.3em}nav a{color:var(--pri)}" \
      "section{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:14px 16px;margin:14px 0;scroll-margin-top:12px}section:target{outline:2px solid var(--pri)}" \
      "h2{margin:.1em 0 .4em;font-size:1.2rem;color:var(--pri)}ul{padding-inline-start:1.3em;margin:.3em 0}li{margin:.25em 0}p{margin:.4em 0}.aide{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:12px 16px;text-align:center;font-weight:700}"
for lang, (d, corps) in pages.items():
    rtl = lang == 'ar'
    nav = ''.join('<li><a href="#%s">%s</a></li>' % (s, html.escape(t)) for s, t, _, _ in corps) + '<li><a href="#faq">%s</a></li>' % html.escape(d['faq'])
    secs = ''.join('<section id="%s"><h2>%s</h2>%s%s</section>' % (s, html.escape(t), ''.join('<p>%s</p>' % html.escape(p) for p in ps), ('<ul>%s</ul>' % ''.join('<li>%s</li>' % html.escape(b) for b in bs)) if bs else '') for s, t, ps, bs in corps)
    faq = '<section id="faq"><h2>%s</h2>%s</section>' % (html.escape(d['faq']), ''.join('<p><b>%s</b><br>%s</p>' % (html.escape(q), html.escape(r)) for q, r in d['faqs']))
    page = '<!doctype html><html lang="%s" dir="%s"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s — %s</title><meta name="robots" content="index,follow"><link rel="icon" href="favicon.svg"><style>%s</style></head><body>' \
           '<header><a href="./">%s</a></header><main><h1>%s</h1><p class="sub">%s</p><nav><ol>%s</ol></nav>%s%s<p class="aide">%s</p></main></body></html>' % (
        lang, 'rtl' if rtl else 'ltr', html.escape(d['titre']), html.escape(d['sous'].split('—')[0].strip()), CSS, RETOUR[lang], html.escape(d['sous'].split('—')[-1].strip() if False else d['sous']), html.escape(d['version'] + ' ' + VERSION), nav, secs, faq, html.escape(d['aide']))
    open(os.path.join(SORTIE, 'aide-%s.html' % lang), 'w', encoding='utf-8').write(page)
print('naim-kb.json : %d passages (%d par langue), %d Ko, version %s ; pages aide-fr/en/ar.html' % (len(passages), len(passages) // 3, len(brut.encode('utf-8')) // 1024, VERSION))
