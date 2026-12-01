import argparse
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from model import Model
from studio import Studio
from bodies import build_body
from heads import build_head
from acting import animate
from acting_a import CHOREO as ACT_A
from acting_b import CHOREO as ACT_B
from gltf import save_glb
from overview import ASSETS, ROLES, overview, typeface

MODELS=ASSETS/"role-models"
MOTION=ASSETS/"role-motion"
CHECK=ASSETS.parent/"验收/三维角色动作"
FPS=24
ACT={**ACT_A,**ACT_B}
YAW={"狼人":-13,"狼美人":-15,"乌鸦":-12,"守卫":5,"预言家":-8,"禁言长老":2,"猎人":-8,"白狼王":-12}


def character(name):
    model=Model()
    build_body(model,name)
    build_head(model,name)
    return model


def render_one(name):
    model=character(name);spec=ACT[name]
    count=round(spec["seconds"]*FPS)+1
    times=np.linspace(0,spec["seconds"],count)
    poses=[animate(spec,t/times[-1]) for t in times]
    studio=Studio(model,poses[::3]+[poses[-1]],YAW.get(name,-6))
    frames=[studio.frame(p) for p in poses]
    durations=[round(t*1000)-round(t0*1000) for t0,t in zip(times,times[1:])]+[235]
    durations[0]+=110
    target=MOTION/(name+".webp");pending=target.with_suffix(".pending")
    frames[0].save(pending,format="WEBP",save_all=True,append_images=frames[1:],duration=durations,
                   loop=1,quality=87,method=4,allow_mixed=True,background=(0,0,0,0))
    with Image.open(pending) as clip:
        assert clip.size==(392,364) and clip.n_frames>=count-3 and clip.info["loop"]==1, name
    pending.replace(target)
    frames[0].save(MODELS/"posters"/(name+".png"),optimize=True)
    save_glb(MODELS/(name+".glb"),model,spec["label"],
             np.r_[0,.11+times,.11+times[-1]+.235],[poses[0],*poses,poses[-1]])
    print(f"{name}  {count} filmed poses  {sum(len(p[3]) for p in model.parts)} triangles",flush=True)


def review_sheets():
    CHECK.mkdir(parents=True,exist_ok=True)
    font=typeface(21)
    board=Image.new("RGB",(7*186,2*208),"#F4F1E9");d=ImageDraw.Draw(board)
    for i,name in enumerate(ROLES):
        with Image.open(MOTION/(name+".webp")) as vid:
            vid.seek(round((vid.n_frames-1)*.47))
            im=vid.convert("RGBA").resize((178,165),Image.Resampling.LANCZOS)
        x=186*(i%7)+4;y=208*(i//7)+5
        board.paste(im,(x,y),im)
        d.text((x+89,y+177),name,fill="#23344A",anchor="mm",font=font)
    board.save(CHECK/"造型核对.png",optimize=True)
    board=Image.new("RGB",(4*265,276),"#E1F3EC");d=ImageDraw.Draw(board)
    with Image.open(MOTION/"狼人.webp") as vid:
        for i,(t,label) in enumerate([(.0,"听见点名"),(.26,"退半步"),(.52,"摊开两爪"),(.72,"左右偷看")]):
            vid.seek(round(t*(vid.n_frames-1)))
            im=vid.convert("RGBA").resize((253,235),Image.Resampling.LANCZOS)
            x=i*265+6;board.paste(im,(x,4),im)
            d.text((x+126,252),label,font=font,anchor="mm",fill="#28384B")
    board.save(MODELS/"狼人动作分镜.png",optimize=True)
    model=character("狼人");pose=animate(ACT["狼人"],0)
    board=Image.new("RGB",(4*265,264),"#F5F0E9")
    for i,yaw in enumerate([-15,55,105,172]):
        studio=Studio(model,[pose],yaw=yaw,size=(258,252))
        im=studio.frame(pose)
        board.paste(im,(i*265+3,6),im)
    board.save(MODELS/"狼人模型转面.png",optimize=True)


def main():
    cli=argparse.ArgumentParser()
    cli.add_argument("roles",nargs="*")
    cli.add_argument("--overview-only",action="store_true")
    cli.add_argument("--jobs",type=int,default=2)
    args=cli.parse_args()
    (MODELS/"posters").mkdir(parents=True,exist_ok=True);MOTION.mkdir(exist_ok=True)
    if not args.overview_only:
        names=args.roles or ROLES
        if len(names)>1 and args.jobs>1:
            with ProcessPoolExecutor(max_workers=args.jobs) as pool:
                list(pool.map(render_one,names))
        else:
            for name in names:
                render_one(name)
    if args.overview_only or not args.roles:
        overview();review_sheets()
