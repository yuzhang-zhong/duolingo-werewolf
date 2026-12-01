"""Render six multi-shot phase scenes to one-shot GIFs, static PNGs and a looping sheet.

Run from any directory with Python, Pillow, NumPy, Node/Playwright and Edge installed.
The renderer synchronizes the shared identity card back and neutral recap emblem first,
then verifies all six SVGs at the smallest portrait-table illustration size.
"""
import json
import os
from collections import Counter
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat

HERE = Path(__file__).resolve().parent
DEST = HERE.parent / "assets/table-motion"
NAMES = {"choose":"暗投组别","deal":"发放身份","night":"入夜","dawn":"天亮","vote":"匿名公投","result":"结算复盘"}
STEP = 50


def palette_frames(frames):
    # Reserve frequent flat inks exactly. Map anti-aliased edges to a shared, stable palette.
    frequencies = Counter()
    samples = Image.new("RGB", (225, 100*len(frames)))
    for i,frame in enumerate(frames):
        frequencies.update({rgb:k for k,rgb in frame.getcolors(frame.width*frame.height)})
        samples.paste(frame.resize((225,100),Image.Resampling.BILINEAR),(0,100*i))
    adaptive = samples.quantize(colors=224,method=Image.Quantize.MEDIANCUT).getpalette()[:224*3]
    colors = list(dict.fromkeys([rgb for rgb,_ in frequencies.most_common(32)] +
                                [tuple(adaptive[i:i+3]) for i in range(0,len(adaptive),3)]))
    for rgb,_ in frequencies.most_common():
        if len(colors) == 256: break
        if rgb not in colors: colors.append(rgb)
    pal = np.array((colors+[(0,0,0)]*256)[:256],dtype=np.int32)
    rgb = np.array(list(frequencies),dtype=np.uint32)
    keys = (rgb[:,0]<<16) | (rgb[:,1]<<8) | rgb[:,2]
    lut = np.zeros(1<<24,dtype=np.uint8)
    for i in range(0,len(keys),400):
        dist = ((rgb[i:i+400].astype(np.int32)[:,None,:]-pal[None,:,:])**2).sum(axis=2)
        lut[keys[i:i+400]] = dist.argmin(axis=1).astype(np.uint8)
    result = []
    for frame in frames:
        values = np.asarray(frame,dtype=np.uint32)
        indices = (values[:,:,0]<<16) | (values[:,:,1]<<8) | values[:,:,2]
        indexed = Image.frombytes("P",frame.size,lut[indices].tobytes())
        indexed.putpalette(pal.astype(np.uint8).tobytes())
        result.append(indexed)
    return result


def export_gif(path, frames, hold, repeat):
    packed = palette_frames(frames)
    opts = {"loop":0} if repeat else {}
    packed[0].save(path,save_all=True,append_images=packed[1:],disposal=1,optimize=False,
                   duration=[STEP]*(len(frames)-1)+[hold],**opts)
    with Image.open(path) as gif:
        assert gif.size==frames[0].size and gif.info.get("loop")==opts.get("loop")
        assert gif.n_frames>=10
        total = 0
        for i in range(gif.n_frames):
            gif.seek(i)
            total += gif.info["duration"]
        assert total==STEP*(len(frames)-1)+hold
        diff = ImageChops.difference(gif.convert("RGB"),frames[-1])
        if max(ImageStat.Stat(diff).mean)>2:
            raise ValueError(f"GIF last frame failed color verification: {path}")
        return gif.n_frames


def make_preview(sequences):
    font = ImageFont.truetype(str(Path(os.environ.get("WINDIR","C:/Windows")) / "Fonts/msyhbd.ttc"),23)
    base = Image.new("RGB",(900,622),"#F7F7FC")
    pen = ImageDraw.Draw(base)
    positions = {}
    for i,(name,label) in enumerate(NAMES.items()):
        x,y = 24+(i%2)*435,47+(i//2)*199
        pen.text((x,y-12),label,font=font,fill="#322F51",anchor="ls")
        positions[name]=(x,y)
    frames = []
    for i in range(max(map(len,sequences.values()))):
        canvas = base.copy()
        for name,(x,y) in positions.items():
            seq=sequences[name]
            tile=seq[min(i,len(seq)-1)].resize((417,156),Image.Resampling.LANCZOS)
            canvas.paste(tile,(x,y))
        frames.append(canvas)
    return frames


def main():
    with tempfile.TemporaryDirectory(prefix="houhui-table-motion-") as folder:
        work = Path(folder)
        subprocess.run(["node",str(HERE/"render-table-motion.cjs"),str(work)],check=True)
        report = json.loads((work/"frames.json").read_text(encoding="utf8"))
        out=work/"final"
        (out/"gif").mkdir(parents=True)
        (out/"still").mkdir()
        sequences={}
        for key in NAMES:
            pictures=[]
            for file in sorted((work/key).glob("*.png")):
                with Image.open(file) as im:
                    assert im.size==(640,240)
                    pictures.append(im.convert("RGB"))
            assert len(pictures)==1+report[key]["duration"]//STEP
            sequences[key]=pictures
            pictures[-1].save(out/"still"/(key+".png"),optimize=True)
            report[key]["gifFrames"]=export_gif(out/"gif"/(key+".gif"),pictures,300,False)
        preview=make_preview(sequences)
        export_gif(out/"对局动效预览.gif",preview,1150,True)
        for file in sorted(out.rglob("*")):
            if file.is_file():
                target=DEST/file.relative_to(out)
                target.parent.mkdir(exist_ok=True)
                # The temp directory and project may live on different drives.
                swap=target.with_name("."+target.name+".new")
                swap.write_bytes(file.read_bytes())
                swap.replace(target)
        print(json.dumps(report,ensure_ascii=True))


if __name__=="__main__":
    main()
