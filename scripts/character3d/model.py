"""Solid model primitives and a joint hierarchy, in glTF's right-handed Y-up space."""
import math
import numpy as np


def unit(v):
    a = np.asarray(v, dtype=float)
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-10)


def rotation(angles):
    x, y, z = np.radians(angles)
    a,b,c = np.cos([x,y,z])
    p,q,r = np.sin([x,y,z])
    return np.array([[b*c, p*q*c-a*r, a*q*c+p*r], [b*r, p*q*r+a*c, a*q*r-p*c], [-q, p*b, a*b]])


def quaternion_matrix(q):
    x,y,z,w=unit(q)
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
                     [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
                     [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])


def matrix_quaternion(m):
    # The largest diagonal formulates the stable branch near a half turn.
    t=np.trace(m)
    if t>0:
        s=2*math.sqrt(t+1)
        return unit([(m[2,1]-m[1,2])/s,(m[0,2]-m[2,0])/s,(m[1,0]-m[0,1])/s,s/4])
    i=int(np.argmax(np.diag(m)));j=(i+1)%3;k=(i+2)%3
    s=2*math.sqrt(max(1e-12,1+m[i,i]-m[j,j]-m[k,k]))
    q=np.empty(4);q[i]=s*.25;q[j]=(m[j,i]+m[i,j])/s;q[k]=(m[k,i]+m[i,k])/s;q[3]=(m[k,j]-m[j,k])/s
    return unit(q)


JOINTS = {
    "root": (None,(0,0,0)), "hips": ("root",(0,.85,0)), "chest": ("hips",(0,.41,0)),
    "head": ("chest",(0,.43,0)), "tail": ("hips",(0,.08,-.25)),
    "cape": ("chest",(0,.22,-.24)), "scarf": ("chest",(-.20,.28,.24)),
    "prop": ("root",(0,0,0)),
}
for suffix,s in (("L",-1),("R",1)):
    JOINTS.update({
        "upper"+suffix:("chest",(s*.43,.20,0)), "fore"+suffix:("upper"+suffix,(0,-.34,0)),
        "hand"+suffix:("fore"+suffix,(0,-.30,0)), "thigh"+suffix:("hips",(s*.22,-.025,0)),
        "shin"+suffix:("thigh"+suffix,(0,-.35,0)), "foot"+suffix:("shin"+suffix,(0,-.31,0)),
    })
JOINTS["ticket"] = ("handR",(0,0,0))
JOINTS["gaze"] = ("head",(0,0,0))
JOINTS["brow"] = ("head",(0,0,0))


def transforms(pose):
    output = {}
    for name,(parent,offset) in JOINTS.items():
        item = pose.get(name,{})
        matrix = np.eye(4)
        rot=quaternion_matrix(item["q"]) if "q" in item else rotation(item.get("r",(0,0,0)))
        matrix[:3,:3] = rot @ np.diag(item.get("s",(1,1,1)))
        matrix[:3,3] = np.asarray(offset) + item.get("t",np.zeros(3))
        output[name] = output[parent] @ matrix if parent else matrix
    return output


def triangulate(points):
    # Ear clipping preserves notches in crowns, fur tufts and other concave contours.
    pts=np.array(points)
    idx=list(range(len(pts)))
    faces=[]
    def cross(a,b):
        return float(a[0]*b[1]-a[1]*b[0])
    while len(idx)>3:
        for j,b in enumerate(idx):
            a,c=idx[j-1],idx[(j+1)%len(idx)]
            v=pts[b]-pts[a]; u=pts[c]-pts[b]
            if cross(v,u)<=1e-9:
                continue
            others=[i for i in idx if i not in (a,b,c)]
            if any(cross(v,pts[i]-pts[a])>1e-8 and cross(u,pts[i]-pts[b])>1e-8 and cross(pts[a]-pts[c],pts[i]-pts[c])>1e-8 for i in others):
                continue
            faces.append((a,b,c))
            idx.pop(j)
            break
        else:
            # Drop one collinear point and retry.
            j=min(range(len(idx)),key=lambda j:abs(cross(pts[idx[j]]-pts[idx[j-1]],pts[idx[(j+1)%len(idx)]]-pts[idx[j]])))
            idx.pop(j)
    if len(idx)==3:
        faces.append(tuple(idx))
    return faces


def smooth_normals(vertices,faces):
    v=np.asarray(vertices);f=np.asarray(faces,dtype=int)
    normals=np.zeros_like(v,dtype=float)
    fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    for k in range(3):
        np.add.at(normals,f[:,k],fn)
    return unit(normals)


class Model:
    def __init__(self):
        self.parts=[]

    def mesh(self,parent,v,f,n,color,center=(0,0,0),rot=(0,0,0)):
        if parent not in JOINTS:
            raise KeyError(parent)
        mat=rotation(rot)
        v=np.asarray(v,dtype=float) @ mat.T + center
        n=unit(np.asarray(n) @ mat.T)
        col=color.lstrip("#")
        if len(col)==3:
            col="".join(c+c for c in col)
        rgb=tuple(int(col[i:i+2],16) for i in (0,2,4))
        self.parts.append((parent,v,n,np.asarray(f,dtype=np.uint32),rgb))

    def oval(self,parent,center,radii,color,rot=(0,0,0)):
        seg,lat=24,14
        a=np.arange(seg)*math.tau/seg
        b=np.linspace(-math.pi/2,math.pi/2,lat+1)
        u=np.stack([np.cos(b)[:,None]*np.cos(a),np.sin(b)[:,None]*np.ones_like(a),np.cos(b)[:,None]*np.sin(a)],axis=-1).reshape(-1,3)
        faces=[]
        for j in range(lat):
            for i in range(seg):
                a0=j*seg+i; b0=j*seg+(i+1)%seg
                faces.extend([(a0,a0+seg,b0+seg),(a0,b0+seg,b0)])
        r=np.maximum(np.asarray(radii),.0001)
        self.mesh(parent,u*r,faces,unit(u/r),color,center,rot)

    def box(self,parent,center,size,color,radius=.10,rot=(0,0,0)):
        half=np.maximum(np.asarray(size,dtype=float)/2,.001)
        rad=max(.0003,min(float(radius),float(half.min())*.98))
        inside=half-rad
        v=[];norm=[];faces=[]
        for axis in range(3):
            u,w=(axis+1)%3,(axis+2)%3
            def axisgrid(k):
                return np.unique(np.r_[np.linspace(-half[k],-inside[k],4),np.linspace(inside[k],half[k],4)])
            us,ws=axisgrid(u),axisgrid(w)
            for sign in (-1,1):
                base=len(v)
                for b in ws:
                    for a in us:
                        pos=np.zeros(3);pos[axis]=sign*half[axis];pos[u]=a;pos[w]=b
                        inner=np.clip(pos,-inside,inside); n=unit(pos-inner)
                        v.append(inner+rad*n);norm.append(n)
                for j in range(len(ws)-1):
                    for i in range(len(us)-1):
                        a=base+j*len(us)+i;b=a+1;c=b+len(us);d=a+len(us)
                        faces.extend([(a,b,c),(a,c,d)] if sign==1 else [(a,c,b),(a,d,c)])
        self.mesh(parent,v,faces,norm,color,center,rot)

    def tube(self,parent,points,radii,color):
        p=np.asarray(points,dtype=float)
        if len(p)<2:
            return
        r=np.broadcast_to(radii,(len(p),)).astype(float)
        pp=np.vstack([p[0],p,p[-1]]); path=[]; rs=[]
        for j in range(len(p)-1):
            a,b,c,d=pp[j:j+4]
            for t in np.linspace(0,1,5,endpoint=False):
                path.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t))
                rs.append(max(.0001,(1-t)*r[j]+t*r[j+1]))
        path.append(p[-1]);rs.append(max(.0001,r[-1]))
        self._rings(parent,np.asarray(path),rs,color)
        for point,radius in [(p[0],r[0]),(p[-1],r[-1])]:
            if radius>.002:
                self.oval(parent,point,(radius,)*3,color)

    def _rings(self,parent,path,radii,color):
        seg=16; v=[];f=[]
        tangents=unit(np.gradient(path,axis=0))
        axis=np.eye(3)[np.argmin(np.abs(tangents[0]))]
        old=unit(np.cross(tangents[0],axis))
        for i,(point,t) in enumerate(zip(path,tangents)):
            e=unit(old-np.dot(old,t)*t); b=unit(np.cross(t,e));old=e
            for a in np.arange(seg)*math.tau/seg:
                v.append(point+radii[i]*(math.cos(a)*e+math.sin(a)*b))
            if i:
                for j in range(seg):
                    a0=(i-1)*seg+j;a1=(i-1)*seg+(j+1)%seg
                    f.extend([(a0,a1,a1+seg),(a0,a1+seg,a0+seg)])
        for i in range(1,seg-1):
            f.extend([(0,i+1,i),((len(path)-1)*seg,(len(path)-1)*seg+i,(len(path)-1)*seg+i+1)])
        self.mesh(parent,v,f,smooth_normals(v,f),color)

    def cone(self,parent,base,tip,r1,r2,color):
        a,b=np.asarray(base),np.asarray(tip)
        self._rings(parent,np.stack([a,a+(b-a)*.035,b-(b-a)*.035,b]),[max(.0001,r1*.95),max(.0001,r1),max(.0001,r2),max(.0001,r2*.95)],color)

    def shape(self,parent,outline,depth,color,center=(0,0,0),rot=(0,0,0),bevel=.035):
        pts=np.asarray(outline,dtype=float)
        pts=pts[np.linalg.norm(pts-np.roll(pts,1,axis=0),axis=1)>1e-7]
        if len(pts)<3:
            return
        if np.sum(pts[:,0]*np.roll(pts[:,1],-1)-pts[:,1]*np.roll(pts[:,0],-1))<0:
            pts=pts[::-1]
        d=max(.001,abs(depth)); r=min(bevel,d*.32,float(np.ptp(pts,axis=0).min())*.15)
        edges=unit(np.roll(pts,-1,axis=0)-pts)
        normals=np.stack([-edges[:,1],edges[:,0]],axis=1)
        inward=unit(normals+np.roll(normals,1,axis=0))
        inner=pts+inward*r
        rings=[(inner,-d/2),(pts,-d/2+r),(pts,d/2-r),(inner,d/2)]
        v=np.vstack([np.c_[ring,np.full(len(ring),z)] for ring,z in rings])
        n=len(pts);f=[]
        for j in range(3):
            for i in range(n):
                a=j*n+i;b=j*n+(i+1)%n
                f.extend([(a,b,b+n),(a,b+n,a+n)])
        nn=smooth_normals(v,f)
        # Flat front and back caps stay undented on highly concave silhouettes.
        base=len(v);v=np.vstack([v,v[:n],v[-n:]])
        nn=np.vstack([nn,np.tile([0,0,-1],(n,1)),np.tile([0,0,1],(n,1))])
        for a,b,c in triangulate(inner):
            f.extend([(base+c,base+b,base+a),(base+n+a,base+n+b,base+n+c)])
        self.mesh(parent,v,f,nn,color,center,rot)
