# -*- coding: utf-8 -*-
"""Génère le kit commercial de Darsy+ : manuel (HTML → PDF) et présentation (PPTX), en fr / en / ar.

Usage : python3 tools/kit/generer.py DOSSIER_CAPTURES DOSSIER_SORTIE [LOGO.png] [AMIRI.woff2]
  DOSSIER_CAPTURES : contient fr/ en/ ar/ avec 00-connexion.png … 07-reglages.png (captures de la démo)
  DOSSIER_SORTIE   : reçoit Darsy-Manuel-<langue>.pdf et Darsy-Presentation-<langue>.pptx
Dépendances : python-pptx, qrcode, pillow ; Node + Playwright (pour le PDF).
"""
import os, sys, html, subprocess, json, tempfile
sys.path.insert(0, os.path.dirname(__file__))
from contenu import MANUEL, PRESENTATION, LIEN, LIEN_DEMO, MAIL
import qrcode
from pptx import Presentation
from pptx.util import Emu, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.oxml.ns import qn

CAP, OUT = sys.argv[1], sys.argv[2]
LOGO = sys.argv[3] if len(sys.argv) > 3 else ''
AMIRI = sys.argv[4] if len(sys.argv) > 4 else ''
VERSION = os.environ.get('DARSY_VERSION', '')
os.makedirs(OUT, exist_ok=True)
INDIGO = RGBColor(0x3b, 0x5b, 0xdb); VIOLET = RGBColor(0x70, 0x48, 0xe8); NUIT = RGBColor(0x1c, 0x1f, 0x33); GRIS = RGBColor(0x5b, 0x60, 0x7a)

def qr_png(url, chemin):
    img = qrcode.make(url, box_size=10, border=2); img.save(chemin)

# ---------------------------------------------------------------- manuel (HTML → PDF)
def manuel_html(lang):
    d = MANUEL[lang]; rtl = lang == 'ar'
    police = "'Amiri', 'DejaVu Sans', serif" if rtl else "'DejaVu Sans', 'Helvetica', sans-serif"
    face = ("@font-face{font-family:'Amiri';src:url('file://%s');font-weight:400 700}" % AMIRI) if (rtl and AMIRI) else ''
    logo = ('<img class="logo" src="file://%s">' % LOGO) if LOGO else ''
    secs = []
    sommaire = []
    for i, (cle, titre, paras, puces) in enumerate(d['sections'], 1):
        sommaire.append('<li><a href="#s%d">%s</a></li>' % (i, html.escape(titre)))
        img = 'file://%s/%s/%s.png' % (CAP, lang, cle)
        secs.append('<section class="s" id="s%d"><div class="txt"><h2><span>%d</span>%s</h2>%s<ul>%s</ul></div><div class="img"><img src="%s"></div></section>' % (
            i, i, html.escape(titre), ''.join('<p>%s</p>' % html.escape(p) for p in paras), ''.join('<li>%s</li>' % html.escape(p) for p in puces), img))
    faq = ''.join('<div class="q"><b>%s</b><p>%s</p></div>' % (html.escape(q), html.escape(r)) for q, r in d['faqs'])
    ver = ('%s %s' % (d['version'], VERSION)) if VERSION else ''
    return '''<!doctype html><html lang="%s" dir="%s"><head><meta charset="utf-8"><title>%s</title><style>
%s
@page{size:A4;margin:16mm 14mm}
*{box-sizing:border-box}body{font-family:%s;color:#1c1f33;font-size:11.5pt;line-height:1.55;margin:0}
.cover{height:262mm;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;background:linear-gradient(135deg,#3b5bdb,#7048e8);color:#fff;border-radius:14px;page-break-after:always;padding:20mm}
.cover h1{font-size:46pt;margin:8mm 0 2mm}.cover p{font-size:15pt;max-width:140mm;opacity:.95}.cover .v{font-size:11pt;margin-top:14mm;opacity:.8}.logo{width:38mm;height:38mm;border-radius:9mm;background:#fff;padding:2mm}
.toc{page-break-after:always}.toc h2{color:#3b5bdb;font-size:20pt}.toc li{margin:6px 0;font-size:13pt}.toc a{color:#1c1f33;text-decoration:none}
.s{display:flex;gap:10mm;align-items:flex-start;page-break-inside:avoid;margin:0 0 10mm;padding-bottom:6mm;border-bottom:1px solid #e3e5f3}
.s .txt{flex:1}.s .img{width:62mm;flex:none}.s .img img{width:62mm;border-radius:7mm;border:1px solid #d9dcf0;box-shadow:0 3px 14px #3b5bdb33}
h2{color:#3b5bdb;font-size:17pt;margin:0 0 4mm;display:flex;align-items:center;gap:3mm}h2 span{background:#3b5bdb;color:#fff;border-radius:50%%;width:8mm;height:8mm;display:inline-flex;align-items:center;justify-content:center;font-size:11pt;flex:none}
p{margin:0 0 3mm}ul{padding-%s:5mm;margin:0}li{margin:0 0 2mm}
.faq h2{margin-top:4mm}.q{margin:0 0 4mm}.q p{color:#5b607a;margin:1mm 0 0}.aide{margin-top:8mm;padding:5mm;border-radius:10px;background:#eef1ff;text-align:center;font-weight:700;color:#3b5bdb}
</style></head><body>
<div class="cover">%s<h1>%s</h1><p>%s</p><p class="v">%s<br>%s</p></div>
<div class="toc"><h2>%s</h2><ol>%s</ol></div>
%s
<div class="faq"><h2>%s</h2>%s<div class="aide">%s</div></div>
</body></html>''' % (lang, 'rtl' if rtl else 'ltr', html.escape(d['titre']), face, police, 'right' if rtl else 'left',
                     logo, html.escape(d['titre']), html.escape(d['sous']), html.escape(ver), LIEN, html.escape(d['sommaire']), ''.join(sommaire),
                     ''.join(secs), html.escape(d['faq']), faq, html.escape(d['aide']))

def faire_pdfs():
    tmp = tempfile.mkdtemp(prefix='kit-')
    jobs = []
    for lang in ('fr', 'en', 'ar'):
        h = os.path.join(tmp, 'manuel-%s.html' % lang)
        open(h, 'w', encoding='utf-8').write(manuel_html(lang))
        jobs.append([h, os.path.join(OUT, 'Darsy-Manuel-%s.pdf' % lang)])
    script = os.path.join(tmp, 'pdf.js')
    open(script, 'w').write("""const {chromium}=require('playwright');const jobs=%s;
(async()=>{const b=await chromium.launch();for(const [h,o] of jobs){const p=await b.newPage();await p.goto('file://'+h);await p.waitForTimeout(800);
await p.pdf({path:o,format:'A4',printBackground:true,preferCSSPageSize:true});await p.close();}await b.close();})();""" % json.dumps(jobs))
    r = subprocess.run(['node', script], capture_output=True, text=True, env=dict(os.environ, NODE_PATH=subprocess.run(['npm', 'root', '-g'], capture_output=True, text=True).stdout.strip()))
    if r.returncode: raise SystemExit(r.stderr)

# ---------------------------------------------------------------- présentation (PPTX)
W, H = Emu(12192000), Emu(6858000)  # 16:9

def texte(slide, x, y, w, h, lignes, taille=20, couleur=NUIT, gras=False, rtl=False, aligne=None, puces=False):
    tb = slide.shapes.add_textbox(x, y, w, h); tf = tb.text_frame; tf.word_wrap = True; tf.vertical_anchor = MSO_ANCHOR.TOP
    if isinstance(lignes, str): lignes = [lignes]
    for i, l in enumerate(lignes):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        r = p.add_run(); r.text = ('• ' + l) if puces else l
        r.font.size = Pt(taille); r.font.bold = gras; r.font.color.rgb = couleur; r.font.name = 'Amiri' if rtl else 'Calibri'
        p.alignment = aligne or (PP_ALIGN.RIGHT if rtl else PP_ALIGN.LEFT)
        if rtl: p._p.get_or_add_pPr().set('rtl', '1')
        p.space_after = Pt(10)
    return tb

def fond(slide, couleur):
    f = slide.background.fill; f.solid(); f.fore_color.rgb = couleur

def bandeau(slide, rtl):
    b = slide.shapes.add_shape(1, 0, 0, W, Emu(180000)); b.fill.solid(); b.fill.fore_color.rgb = INDIGO; b.line.fill.background()

def presentation(lang):
    d = PRESENTATION[lang]; m = MANUEL[lang]; rtl = lang == 'ar'
    prs = Presentation(); prs.slide_width, prs.slide_height = W, H
    vide = prs.slide_layouts[6]
    # 1. titre
    s = prs.slides.add_slide(vide); fond(s, INDIGO)
    if LOGO: s.shapes.add_picture(LOGO, int(W / 2 - Emu(900000)), Emu(700000), Emu(1800000), Emu(1800000))
    texte(s, Emu(800000), Emu(2700000), W - Emu(1600000), Emu(1000000), m['titre'], 60, RGBColor(255, 255, 255), True, rtl, PP_ALIGN.CENTER)
    texte(s, Emu(1200000), Emu(3900000), W - Emu(2400000), Emu(1400000), d['accroche'], 24, RGBColor(255, 255, 255), False, rtl, PP_ALIGN.CENTER)
    texte(s, Emu(800000), Emu(6000000), W - Emu(1600000), Emu(500000), LIEN, 16, RGBColor(220, 225, 255), False, rtl, PP_ALIGN.CENTER)
    # 2. problème / solution
    s = prs.slides.add_slide(vide); fond(s, RGBColor(255, 255, 255)); bandeau(s, rtl)
    cw = int((W - Emu(1800000)) / 2)
    cols = [(d['problemes'], RGBColor(0xb4, 0x23, 0x18)), (d['solution'], RGBColor(0x06, 0x76, 0x47))]
    if rtl: cols.reverse()
    for k, ((titre, pts), coul) in enumerate(cols):
        x = Emu(600000) + k * (cw + Emu(600000))
        texte(s, x, Emu(700000), cw, Emu(700000), titre, 30, coul, True, rtl)
        texte(s, x, Emu(1600000), cw, Emu(4500000), pts, 22, NUIT, False, rtl, puces=True)
    # 3-8. fonctions
    for cle, titre, pts in d['fonctions']:
        s = prs.slides.add_slide(vide); fond(s, RGBColor(0xf4, 0xf5, 0xfb)); bandeau(s, rtl)
        img_w = Emu(2650000); img_h = int(img_w * 1688 / 780)
        xi = Emu(700000) if rtl else W - Emu(700000) - img_w
        xt = Emu(4000000) if rtl else Emu(700000)
        s.shapes.add_picture('%s/%s/%s.png' % (CAP, lang, cle), xi, Emu(300000) + int((H - Emu(600000) - img_h) / 2) if img_h < H - Emu(600000) else Emu(300000), img_w)
        texte(s, xt, Emu(1500000), Emu(7000000), Emu(1000000), titre, 36, INDIGO, True, rtl)
        texte(s, xt, Emu(2800000), Emu(7000000), Emu(3500000), pts, 24, NUIT, False, rtl, puces=True)
    # 9. famille
    s = prs.slides.add_slide(vide); fond(s, RGBColor(255, 255, 255)); bandeau(s, rtl)
    texte(s, Emu(900000), Emu(900000), W - Emu(1800000), Emu(900000), d['famille'][0], 36, INDIGO, True, rtl)
    texte(s, Emu(900000), Emu(2200000), W - Emu(1800000), Emu(3800000), d['famille'][1], 26, NUIT, False, rtl, puces=True)
    # 10. essai + QR
    s = prs.slides.add_slide(vide); fond(s, INDIGO)
    q = os.path.join(tempfile.gettempdir(), 'darsy-qr.png'); qr_png(LIEN_DEMO, q)
    xq = Emu(900000) if rtl else W - Emu(900000) - Emu(3200000)
    xt = Emu(4600000) if rtl else Emu(900000)
    s.shapes.add_picture(q, xq, Emu(1900000), Emu(3200000), Emu(3200000))
    texte(s, xt, Emu(1500000), Emu(6600000), Emu(1000000), d['essai'], 48, RGBColor(255, 255, 255), True, rtl)
    texte(s, xt, Emu(2700000), Emu(6600000), Emu(1200000), d['essai_txt'], 26, RGBColor(255, 255, 255), False, rtl)
    texte(s, xt, Emu(4100000), Emu(6600000), Emu(900000), d['scan'], 18, RGBColor(220, 225, 255), False, rtl)
    texte(s, xt, Emu(4600000), Emu(6600000), Emu(900000), LIEN_DEMO, 20, RGBColor(255, 255, 255), True, False, PP_ALIGN.RIGHT if rtl else PP_ALIGN.LEFT)
    # 11. contact
    s = prs.slides.add_slide(vide); fond(s, RGBColor(255, 255, 255)); bandeau(s, rtl)
    texte(s, Emu(800000), Emu(2000000), W - Emu(1600000), Emu(1000000), d['merci'], 54, INDIGO, True, rtl, PP_ALIGN.CENTER)
    texte(s, Emu(800000), Emu(3400000), W - Emu(1600000), Emu(700000), d['contact'] + '  ' + MAIL, 24, NUIT, False, rtl, PP_ALIGN.CENTER)
    texte(s, Emu(800000), Emu(4300000), W - Emu(1600000), Emu(700000), LIEN, 22, INDIGO, True, False, PP_ALIGN.CENTER)
    prs.save(os.path.join(OUT, 'Darsy-Presentation-%s.pptx' % lang))

if __name__ == '__main__':
    faire_pdfs()
    for l in ('fr', 'en', 'ar'): presentation(l)
    print('Kit généré dans', OUT)
