"""Export card PNGs, contact sheets, two-sided print sheets and the current ZIP bundles.

Run build-role-cards.cjs first if the character drawings or the card template changed.
Requires Node/Playwright with Edge, Pillow, ReportLab and pypdfium2.
"""
import argparse
from pathlib import Path
import os
import subprocess
import tempfile
import zipfile

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat
import pypdfium2 as pdfium
from pypdf import PdfReader
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

SCRIPTS = Path(__file__).resolve().parent
ASSETS = SCRIPTS.parent / "assets"
ROLES = "狼人 狼美人 预言家 女巫 守卫 猎人 禁言长老 白痴 骑士 乌鸦 白狼王 守墓人 魔术师 平民".split()
FRONTS = [*ROLES, "挺A", "挺B"]
CARDS = [*FRONTS, "牌背"]
SELECTED = ["狼人", "狼美人", "禁言长老", "守墓人"]
MOTIONS = {"choose": "暗投组别", "deal": "发牌", "night": "入夜", "dawn": "天亮", "vote": "投票", "result": "结算"}
FONT = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts" / "msyh.ttc"
PRINT = "后会狼人杀-双面打印.pdf"
ICONS_ZIP = "后会狼人杀-角色图标.zip"
DECK_ZIP = "后会狼人杀-卡通角色牌与动效.zip"
MOTION_ZIP = "后会狼人杀-角色与对局动画.zip"
MODEL_ZIP = "后会狼人杀-可编辑三维角色.zip"


def sheet(stage, folder, names, columns, tile, destination, *, labels=False):
    w, h = tile
    pad, gap, caption = 22, 15, 32 if labels else 0
    rows = (len(names) + columns - 1) // columns
    output = Image.new("RGB", (2*pad + columns*w + (columns-1)*gap,
                               2*pad + rows*(h+caption) + (rows-1)*gap), "#F6F5F2")
    draw = ImageDraw.Draw(output)
    font = ImageFont.truetype(str(FONT), 20) if labels else None
    for n, name in enumerate(names):
        x = pad + (n % columns)*(w+gap)
        y = pad + (n // columns)*(h+caption+gap)
        with Image.open(stage / folder / "png" / (name+".png")) as source:
            image = source.convert("RGBA").resize(tile, Image.Resampling.LANCZOS)
        output.paste(image, (x,y), image)
        if labels:
            draw.text((x+w/2,y+h+4), name, anchor="mt", font=font, fill="#27334A")
    output.save(stage / folder / destination, optimize=True)


def printable(stage):
    pdf_path = stage / "role-cards" / PRINT
    doc = canvas.Canvas(str(pdf_path), pagesize=A4, pageCompression=1)
    doc.setTitle("后会狼人杀 · 双面打印")
    pdfmetrics.registerFont(TTFont("CardLabels", str(FONT), subfontIndex=0))
    w, h, gap = 63*mm, 88.2*mm, 2.4*mm
    left = (A4[0]-3*w-2*gap)/2
    top = A4[1]-10.5*mm
    pages = []
    for batch, names in enumerate((FRONTS[:9], FRONTS[9:]), 1):
        for back in (False, True):
            layout = []
            for index, face in enumerate(names):
                row, col = divmod(index, 3)
                if back:
                    col = 2-col
                x, y = left+col*(w+gap), top-row*(h+gap)-h
                name = "牌背" if back else face
                image_path = stage / "role-cards" / "png" / (name+".png")
                doc.drawImage(str(image_path), x, y, w, h, mask="auto")
                layout.append((image_path, x, y, w, h))
                doc.setStrokeColorRGB(.64,.64,.66)
                doc.setLineWidth(.3)
                for i,j in ((0,0),(1,0),(0,1),(1,1)):
                    dx, dy = 1 if i else -1, 1 if j else -1
                    ax, ay = x+i*w, y+j*h
                    doc.line(ax+dx*.3*mm,ay,ax+dx*.95*mm,ay)
                    doc.line(ax,ay+dy*.3*mm,ax,ay+dy*.95*mm)
            doc.setFillColorRGB(.21,.23,.29)
            doc.setFont("CardLabels",8)
            doc.drawString(left, 10.4*mm, f"后会狼人杀  /  第 {batch} 张纸  ·  {'背面' if back else '正面'}")
            doc.drawRightString(A4[0]-left, 10.4*mm, "A4 纵向  ·  100% 原尺寸  ·  双面长边翻转")
            doc.setFont("CardLabels",7.2)
            doc.drawString(left, 6*mm, "A 组和 B 组的组别样卡各一张，可按需加印。")
            doc.drawRightString(A4[0]-left, 6*mm, "裁后 63 × 88.2 mm")
            doc.showPage()
            pages.append(layout)
    doc.save()
    # Read the saved PDF in a separate renderer. Check every occupied slot against its source PNG.
    reader = PdfReader(pdf_path)
    verified = set()
    with pdfium.PdfDocument(pdf_path) as pdf:
        assert len(pdf) == 4
        for page_number, layout in enumerate(pages):
            page = pdf[page_number]
            scale = 3
            raster = page.render(scale=scale).to_pil().convert("RGB")
            objects = reader.pages[page_number]["/Resources"]["/XObject"]
            draws = [args[0] for args,op in reader.pages[page_number].get_contents().operations if op == b"Do"]
            assert len(draws) == len(layout)
            for (source,x,y,w,h),objname in zip(layout,draws):
                obj = objects[objname]
                if (objname,source) not in verified:
                    with Image.open(source) as src:
                        assert obj.get_data() == src.convert("RGB").tobytes(), source.name
                        assert obj["/SMask"].get_data() == src.getchannel("A").tobytes(), source.name
                    verified.add((objname,source))
                bounds = tuple(round(v*scale) for v in (x,A4[1]-y-h,x+w,A4[1]-y))
                card = raster.crop(bounds).resize((48,67),Image.Resampling.LANCZOS)
                with Image.open(source) as original:
                    png = original.convert("RGBA")
                    white = Image.new("RGB",png.size,"white")
                    white.paste(png,mask=png.getchannel("A"))
                    target = white.resize(card.size,Image.Resampling.LANCZOS)
                error = max(ImageStat.Stat(ImageChops.difference(card,target)).mean)
                if error > 6:
                    raise ValueError(f"PDF page {page_number+1} does not match {source.name}: {error:.2f}")


def archives(stage, rendered):
    icon_files, card_files = {}, {}
    for folder,names,manifest in (("role-icons",ROLES,icon_files),("role-cards",CARDS,card_files)):
        for name in names:
            label = {"挺A":"A组","挺B":"B组"}.get(name,name)
            manifest[f"SVG/{label}.svg"] = ASSETS / folder / (name+".svg")
            manifest[f"PNG/{label}.png"] = rendered / folder / "png" / (name+".png")
    icon_files["角色图标总览.png"] = rendered / "role-icons/角色图标总览.png"
    deck = {f"角色原画/{n}.svg": ASSETS / "card-art" / (n+".svg") for n in ROLES}
    for name in ROLES:
        source = ASSETS / "card-art/png" / (name+".png")
        with Image.open(source) as png:
            assert png.mode == "RGBA" and png.getchannel("A").getextrema() == (0,255)
        deck[f"角色原画/PNG/{name}.png"] = source
    deck["角色原画/角色母图.png"] = ASSETS / "card-art/角色母图.png"
    for filename in ("组旗原图.png","对话徽记.png"):
        source = ASSETS / "card-art" / filename
        if source.is_file():
            deck[f"角色原画/{filename}"] = source
    deck["表情/狼人-装无辜.png"] = ASSETS / "reactions/狼人-装无辜.png"
    deck.update({f"角色图标/{name}":path for name,path in icon_files.items()})
    deck.update({f"牌面/{name}":path for name,path in card_files.items()})
    motion = {f"角色动画/{name}.webp": ASSETS / "role-motion" / (name+".webp") for name in ROLES}
    models = {name+".glb": ASSETS / "role-models" / (name+".glb") for name in ROLES}
    for filename in ("模型预览.html","狼人动作分镜.png","狼人模型转面.png"):
        models[filename] = ASSETS / "role-models" / filename
    for name in ROLES:
        still = ASSETS / "role-models/posters" / (name+".png")
        motion[f"角色动画/静帧/{name}.png"] = still
    motion["角色动效一览.gif"] = ASSETS / "role-motion/角色动效一览.gif"
    for key,label in MOTIONS.items():
        for directory,folder,ext in (("SVG","","svg"),("GIF","gif","gif"),("静帧","still","png")):
            motion[f"动效/{directory}/{label}.{ext}"] = ASSETS / "table-motion" / folder / f"{key}.{ext}"
    for filename in ("全套牌面.png","牌面选览.png",PRINT):
        deck[filename] = rendered / "role-cards" / filename
    motion["对局动效预览.gif"] = ASSETS / "table-motion/对局动效预览.gif"
    deck.update(motion)
    deck.update({f"三维模型/{name}":source for name,source in models.items()})
    for filename,files in ((ICONS_ZIP,icon_files),(DECK_ZIP,deck),(MOTION_ZIP,motion),(MODEL_ZIP,models)):
        with zipfile.ZipFile(stage/filename,"w",zipfile.ZIP_DEFLATED,compresslevel=6) as bundle:
            for name,file in files.items():
                bundle.write(file,name)
        with zipfile.ZipFile(stage/filename) as bundle:
            assert set(bundle.namelist()) == set(files) and bundle.testzip() is None


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--archives-only", action="store_true", help="Repackage a motion-only change using the published card and print files")
    options = cli.parse_args()
    with tempfile.TemporaryDirectory(prefix=".role-export-",dir=ASSETS) as tmp:
        stage = Path(tmp)
        if options.archives_only:
            archives(stage, ASSETS)
            for bundle in stage.glob("*.zip"):
                bundle.replace(ASSETS / bundle.name)
            return
        subprocess.run(["node",str(SCRIPTS / "render-role-assets.cjs"), str(stage)],check=True)
        for directory,names,size in (("role-cards",CARDS,(960,1344)),("role-icons",ROLES,(256,256))):
            rendered = list((stage/directory/"png").glob("*.png"))
            assert {p.stem for p in rendered} == set(names)
            for file in rendered:
                with Image.open(file) as png:
                    assert png.size == size and png.mode == "RGBA"
        sheet(stage,"role-cards",SELECTED,4,(300,420),"牌面选览.png")
        sheet(stage,"role-cards",CARDS,6,(240,336),"全套牌面.png")
        sheet(stage,"role-icons",ROLES,7,(130,130),"角色图标总览.png",labels=True)
        printable(stage)
        archives(stage, stage)
        for file in sorted(stage.rglob("*")):
            if file.is_file():
                dest = ASSETS / file.relative_to(stage)
                dest.parent.mkdir(parents=True,exist_ok=True)
                file.replace(dest)


if __name__ == "__main__":
    main()
