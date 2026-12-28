import re
import math
from pathlib import Path
from xml.sax.saxutils import escape
from PIL import Image, ImageFont, ImageDraw
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.colors import HexColor
import pypdfium2 as pdf

source = Path('/Users/denzelbraithwaite/.codex/attachments/e29ce598-4de7-4c9d-8c0e-8dde5a55ba49/Pasted text.txt')
out = Path('output/pdf/Xmas-Puzzle-Hunt.pdf')
out.parent.mkdir(parents=True, exist_ok=True)
raw = source.read_text().replace('\u2060','').replace('\xa0',' ').replace('\ufe0f','')
sections = re.split(r'^## .*$',raw,flags=re.M)[1:]
ink, green, gold = '#20262c','#12493e','#a47836'
emoji = ImageFont.truetype('/System/Library/Fonts/Apple Color Emoji.ttc',160)
books = []
titles = ['First Book', 'Book Found in Box', 'Egg Note']

for suffix, name in zip(['',' Bold',' Italic',' Bold Italic'],['G','GB','GI','GBI']):
    pdfmetrics.registerFont(TTFont(name, '/System/Library/Fonts/Supplemental/Georgia'+suffix+'.ttf'))

pdfmetrics.registerFontFamily('G',normal='G',bold='GB',italic='GI',boldItalic='GBI')

# Keep each emoji as a colour glyph even on printers without an emoji font.
for char in set(raw):
    if ord(char) < 65536:
        continue

    tile = Image.new('RGBA',(240,240))
    ImageDraw.Draw(tile).text((120,120),char,font=emoji,anchor='mm',embedded_color=True)
    assert tile.getbbox()
    tile.crop(tile.getbbox()).save(f'tmp/pdfs/{ord(char)}.png')

for index, section in enumerate(sections):
    pages = ['cover']
    blocks = re.split(r'^___\s*$',section,flags=re.M) if not index else re.split(r'\n\s*\n',section.replace('___','').strip())

    for block in blocks:
        if not block.strip():
            continue

        lines = block.strip().splitlines()
        reverse = '05 egaP' in lines[-1]
        head = lines.pop(-1 if reverse else 0).strip()
        left = '==L==' in head
        label = head.replace('**','').replace('==L==','').strip()

        # Position each clue on the specified side of the spread.
        if left != bool(len(pages)%2):
            pages.append(None)

        pages.append((label,lines,reverse))

    assert sum(isinstance(p,tuple) for p in pages) == [64,6,4][index]
    pages.extend([None]*([72,8,8][index]-1-len(pages)))
    pages.append('back')
    books.append(pages)

c = Canvas(str(out),pagesize=(612,792))
c.setTitle('Xmas Puzzle Hunt')
c.setViewerPreference('Duplex','DuplexFlipLongEdge')
c.setViewerPreference('PrintScaling','None')

def star(x,y,r):
    path = c.beginPath()

    for i in range(16):
        angle = math.pi*i/8
        radius = r*[1,.19,.52,.19][i%4]
        point = (x+radius*math.cos(angle),y+radius*math.sin(angle))
        (path.lineTo if i else path.moveTo)(*point)

    path.close()
    c.setFillColor(HexColor(gold))
    c.drawPath(path,fill=1,stroke=0)

def center(y,text,font,size,color=green):
    c.setFont(font,size)
    c.setFillColor(HexColor(color))
    c.drawCentredString(153,y,text)

def markup(line,size):
    line = escape(line.strip()).replace('* ','• ',1) if line.startswith('* ') else escape(line.strip())
    line = re.sub(r'\*\*(.+?)\*\*',r'<b>\1</b>',line)
    line = re.sub(r'\*(.+?)\*',r'<i>\1</i>',line)
    line = re.sub(r'==(.+?)==',r'<span backColor="#fff0b5">\1</span>',line)

    for ch in set(line):
        if ord(ch)>65535:
            line = line.replace(ch,f'<img src="tmp/pdfs/{ord(ch)}.png" width="{size}" height="{size}" valign="-2"/>')

    return line

def draw(page,book):
    if page is None:
        return

    c.setStrokeColor(HexColor(gold))
    c.setLineWidth(.55)

    if page in ('cover','back'):
        c.rect(23,23,260,350)
        c.rect(26,26,254,344)

        for x in [26,280]:
            for y in [26,370]:
                star(x,y,6)

        if page=='back':
            star(153,198,13)
            return

        for x,y,r in [(153,289,20),(120,278,5),(186,278,5),(139,310,3),(174,304,4)]:
            star(x,y,r)

        center(224,'X M A S','GB',14)
        center(181,'Puzzle Hunt','GB',30)
        c.line(105,156,201,156)
        center(123,titles[book],'GI',15)
        center(57,['I','II','III'][book],'GB',10,gold)
        return

    label,lines,reverse = page
    center(36 if reverse else 345,label,'GB',16)
    y = 66 if reverse else 325
    c.line(95,y,143,y)
    c.line(163,y,211,y)
    star(153,y,6)

    # Fit long passages without allowing a clue to spill onto the next page.
    for step in range(12):
        size = 12-step*.25
        style = ParagraphStyle('body',fontName='G',fontSize=size,leading=size*1.29,textColor=HexColor(ink))
        parts = [Paragraph(markup(line,size),style) for line in lines if line.strip()]
        heights = [p.wrap(240,400)[1] for p in parts]
        gap = 1 if label=='Page 4' and not book else 6
        total = sum(heights)+gap*(len(parts)-1)

        if total<=270:
            break

    assert total<=270,label
    top = (353 if reverse else 303)-max(0,255-total)*.32

    for p,h in zip(parts,heights):
        top -= h
        p.drawOn(c,33,top)
        top -= gap

    assert top+gap>=30

# Stack the upper strips first, then the lower strips, both in sheet order.
for b,pages in enumerate(books):
    n = len(pages)
    seen = []

    for sheet in range(n//8):
        for side in range(2):
            for row in range(2):
                k = sheet+row*(n//8)
                pair = [n-1-2*k,2*k] if side==0 else [2*k+1,n-2-2*k]
                seen.extend(pair)
                base = (1-row)*396

                for col,num in enumerate(pair):
                    c.saveState()
                    c.translate(col*306,base)
                    draw(pages[num],b)
                    c.restoreState()

                if not side:
                    c.setFont('Helvetica',6)
                    c.setFillColor(HexColor('#999999'))
                    c.drawCentredString(306,base+26,f'{"ABC"[b]}{k+1:02}')

            if not side:
                c.setLineWidth(.3)
                c.setStrokeColor(HexColor('#aaaaaa'))
                c.line(20,396,592,396)

            c.showPage()

    assert sorted(seen)==list(range(n))

c.save()
doc = pdf.PdfDocument(str(out))
assert len(doc)==22
proof = Image.new('RGB',(6*204,4*264),'#ddd')

for i,page in enumerate(doc):
    img = page.render(scale=1.5).to_pil()
    proof.paste(img.resize((204,264)),(204*(i%6),264*(i//6)))

    if i in [1,18,19]:
        img.save(f'tmp/pdfs/check{i}.png')

proof.save('tmp/pdfs/proof.png')
