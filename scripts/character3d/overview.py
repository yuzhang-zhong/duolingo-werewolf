"""Build a shared-palette motion contact sheet from the exported performances."""
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
ASSETS = Path(__file__).resolve().parents[2] / "assets"
OUT = ASSETS / "role-motion"
ROLES = "狼人 狼美人 预言家 女巫 守卫 猎人 禁言长老 白痴 骑士 乌鸦 白狼王 守墓人 魔术师 平民".split()

def typeface(size):
    locations = [Path(os.environ.get("WINDIR","C:/Windows"))/"Fonts"/"msyhbd.ttc",
                 Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc")]
    return ImageFont.truetype(str(next(p for p in locations if p.exists())),size)


def overview():
    palette = ["#AFEAE3","#FFE3A6","#D9EBFF","#D6EBBF","#DED4F3","#FFE0C2","#FFE0CD"]
    tile_w,tile_h,gap=148,166,8
    canvas = (7*(tile_w+gap)+gap,2*(tile_h+gap)+gap)
    font=typeface(16)
    sequences=[]
    for name in ROLES:
        frames=[]
        with Image.open(OUT/(name+".webp")) as img:
            for index in range(img.n_frames):
                img.seek(index)
                frames.append((img.convert("RGBA").resize((134,124),Image.Resampling.LANCZOS),img.info["duration"]))
        sequences.append(frames)
    frames=[]
    for milliseconds in range(0,3700,80):
        board=Image.new("RGB",canvas,"#F6F5F0")
        d=ImageDraw.Draw(board)
        for j,seq in enumerate(sequences):
            x=gap+(j%7)*(tile_w+gap)
            y=gap+(j//7)*(tile_h+gap)
            d.rounded_rectangle((x,y,x+tile_w-1,y+tile_h-1),radius=17,fill=palette[j%7])
            elapsed=0
            pose=seq[-1][0]
            for im,duration in seq:
                elapsed+=duration
                if elapsed>milliseconds:
                    pose=im
                    break
            board.paste(pose,(x+(tile_w-pose.width)//2,y+8),pose)
            d.text((x+tile_w//2,y+145),ROLES[j],anchor="mm",fill="#192B3A",font=font)
        frames.append(board)
    # Share a palette throughout the preview to avoid shimmer in static colour fields.
    sample=Image.new("RGB",(canvas[0]//2,3*canvas[1]//2))
    for i,k in enumerate((0,len(frames)//3,2*len(frames)//3)):
        sample.paste(frames[k].resize((canvas[0]//2,canvas[1]//2)),(0,i*(canvas[1]//2)))
    colors=sample.quantize(colors=255)
    indices=[f.quantize(palette=colors,dither=Image.Dither.NONE) for f in frames]
    indices[0].save(OUT/"角色动效一览.gif",save_all=True,append_images=indices[1:],duration=80,loop=0,optimize=True)


