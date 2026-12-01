"""World-space foot plants, two-bone IK, and character-specific acting beats."""
import numpy as np
from model import JOINTS, unit, rotation, matrix_quaternion


BASE=dict(body=(0,-.035,0),hip=(0,0,0),chest=(0,0,0),head=(0,0,0),
          L=(-.48,-.19,.24),R=(.48,-.19,.24),wl=(0,0,0),wr=(0,0,0),
          fl=(-.24,.17,.04),fr=(.24,.17,.04),scarf=(0,0,0),cape=(0,0,0),
          tail=(0,0,0),ticket=(0,0,0),size=1.)


def aim_down(direction):
    down=np.array([0.,-1.,0.]);d=unit(direction)
    v=np.cross(down,d);c=float(down@d)
    if c<-.99999:
        return np.diag([1.,-1.,-1.])
    k=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]])
    return np.eye(3)+k+k@k/max(1e-7,1+c)


def limb(pose,joints,target,pole,endrot):
    a,b,c=joints; origin=np.array(JOINTS[a][1])
    first=np.linalg.norm(JOINTS[b][1]);second=np.linalg.norm(JOINTS[c][1])
    d=target-origin;axis=unit(d);dist=np.clip(np.linalg.norm(d),abs(first-second)+.0002,first+second-.0002)
    projected=(first**2-second**2+dist**2)/(2*dist)
    tangent=unit(pole-axis*(axis@pole))
    elbow=axis*projected+tangent*np.sqrt(max(0,first**2-projected**2))
    r1=aim_down(elbow);r2=aim_down(axis*dist-elbow)
    pose[a]={"q":matrix_quaternion(r1)};pose[b]={"q":matrix_quaternion(r1.T@r2)}
    pose[c]={"q":matrix_quaternion(r2.T@endrot)}


def contacts(state):
    hp=np.array(JOINTS['hips'][1])+state['body']
    hr=rotation(state['hip'])
    cp=hp+hr@JOINTS['chest'][1];cr=hr@rotation(state['chest'])
    return hp,hr,cp,cr


def state_for(rest,beat):
    s={**BASE,**rest,**beat}
    _,_,cp,cr=contacts(s)
    for side in ('L','R'):
        if side+'W' in beat or (side+'W' in rest and side not in beat):
            s[side]=cr.T@(np.asarray(s[side+'W'])-cp)
    return {k:np.asarray(s[k],dtype=float) for k in BASE}


def animate(spec,t):
    rest=spec['rest']
    keys=[(0,state_for(rest,{}))]+[(at,state_for(rest,beat)) for at,beat in spec['beats']]+[(1,state_for(rest,{}))]
    i=max(0,min(len(keys)-2,next((n-1 for n,pair in enumerate(keys) if pair[0]>t),len(keys)-2)))
    t0,a=keys[i];t1,b=keys[i+1];x=(t-t0)/(t1-t0);x=np.clip(x,0,1);x=x*x*(3-2*x)
    v={k:a[k]+(b[k]-a[k])*x for k in BASE}
    hp,hr,cp,cr=contacts(v)
    pose={'hips':{'t':v['body'],'r':v['hip']},'chest':{'r':v['chest']},
          'head':{'r':v['head'],'s':(1.16,1.16,1.16),'t':(0,-.085,0)},
          'scarf':{'r':v['scarf']},'tail':{'r':v['tail']},'cape':{'r':v['cape']},
          'ticket':{'t':v['ticket'],'s':np.repeat(max(.001,float(v['size'])),3)}}
    if spec.get("side_eye"):
        look=np.interp(t,[0,.12,.22,.34,.48,.59,.68,.79,1],[0,0,1,1,.12,.05,1,0,0])
        lifted=np.interp(t,[0,.24,.39,.52,.72,.90,1],[0,0,.15,1,.8,.10,0])
        pose["gaze"]={"t":(-.093*look,-.008*look,.009*np.sin(look*np.pi))}
        pose["brow"]={"t":(-.007*lifted,.055*lifted,-.007*lifted)}
    for side,sign in [('L',-1),('R',1)]:
        limb(pose,('upper'+side,'fore'+side,'hand'+side),v[side],
             np.array([sign*.72,-.9,-.32]),rotation(v['w'+side.lower()]))
        foot=hr.T@(v['f'+side.lower()]-hp)
        limb(pose,('thigh'+side,'shin'+side,'foot'+side),foot,np.array([sign*.16,.1,1.]),hr.T@rotation((0,sign*7,0)))
    return pose
