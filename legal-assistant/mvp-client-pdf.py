import json,sys
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.pagesizes import A4

payload=json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
pdfmetrics.registerFont(TTFont('QAFont',sys.argv[3]))
c=canvas.Canvas(sys.argv[2],pagesize=A4)
width,height=A4
margin=56

def start_page():
    c.setFont('QAFont',12)
    c.drawCentredString(width/2,height-margin,payload['label'])
    return height-margin-30

y=start_page()
for paragraph in payload['text'].split('\n'):
    lines=[]
    line=''
    for word in paragraph.split(' '):
        candidate=(line+' '+word).lstrip()
        if line and pdfmetrics.stringWidth(candidate,'QAFont',12)>width-2*margin:
            lines.append(line)
            line=word
        else:
            line=candidate
    lines.append(line)
    for line in lines:
        if y<margin:
            c.showPage()
            y=start_page()
        c.drawString(margin,y,line)
        y-=18
    y-=3
c.save()

