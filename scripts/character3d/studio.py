"""Orthographic studio camera and antialiased, depth-tested software rendering."""
import math
import numpy as np
from numba import njit
from PIL import Image, ImageDraw, ImageFilter
from model import JOINTS, transforms, unit


@njit
def skin(v,n,joints,mat):
    world=np.empty_like(v); norm=np.empty_like(v)
    for i in range(len(v)):
        m=mat[joints[i]]
        for k in range(3):
            world[i,k]=m[k,0]*v[i,0]+m[k,1]*v[i,1]+m[k,2]*v[i,2]+m[k,3]
            norm[i,k]=m[k,0]*n[i,0]+m[k,1]*n[i,1]+m[k,2]*n[i,2]
        length=max(.000001,math.sqrt(norm[i,0]**2+norm[i,1]**2+norm[i,2]**2))
        for k in range(3):
            norm[i,k]/=length
    return world,norm


@njit
def paint(projected,norm,colors,faces,width,height):
    pixels=np.zeros((height,width,4),np.uint8)
    depth=np.full((height,width),-1.e12,np.float32)
    for tri in faces:
        a,b,c=tri
        x0,y0,z0=projected[a];x1,y1,z1=projected[b];x2,y2,z2=projected[c]
        det=(y1-y2)*(x0-x2)+(x2-x1)*(y0-y2)
        if abs(det)<.001:
            continue
        left=max(0,int(math.floor(min(x0,x1,x2))));right=min(width-1,int(math.ceil(max(x0,x1,x2))))
        top=max(0,int(math.floor(min(y0,y1,y2))));bottom=min(height-1,int(math.ceil(max(y0,y1,y2))))
        for y in range(top,bottom+1):
            for x in range(left,right+1):
                u=((y1-y2)*(x+.5-x2)+(x2-x1)*(y+.5-y2))/det
                v=((y2-y0)*(x+.5-x2)+(x0-x2)*(y+.5-y2))/det
                w=1-u-v
                if min(u,v,w)<-1e-6:
                    continue
                z=z0*u+z1*v+z2*w
                if z<=depth[y,x]:
                    continue
                depth[y,x]=z
                nx=norm[a,0]*u+norm[b,0]*v+norm[c,0]*w
                ny=norm[a,1]*u+norm[b,1]*v+norm[c,1]*w
                nz=norm[a,2]*u+norm[b,2]*v+norm[c,2]*w
                key=max(0.,-.48*nx+.70*ny+.52*nz)
                sky=.5+.5*ny
                soft=.765+.205*key+.084*sky
                reflection=max(0.,-.28*nx+.43*ny+.858*nz)
                spec=4.2*reflection**16
                for k in range(3):
                    pixels[y,x,k]=min(255,max(0,colors[a,k]*soft+spec+(1-sky)*(1.1 if k==2 else 0)))
                pixels[y,x,3]=255
    # A short-range contact shadow separates the rim of a hat, glove or lapel
    # from the surface immediately behind it, without drawing black outlines.
    for y in range(5,height-5):
        for x in range(5,width-5):
            if pixels[y,x,3]==0:
                continue
            count=0; z=depth[y,x]
            for dy,dx in ((-4,-2),(-3,1),(-1,-4),(2,-3)):
                gap=depth[y+dy,x+dx]-z
                if .026<gap<.22:
                    count+=1
            for k in range(3):
                pixels[y,x,k]=int(pixels[y,x,k]*(1-.019*count))
    return pixels


class Studio:
    def __init__(self,model,poses,yaw=12,pitch=7,size=(392,364),supersample=1.4):
        self.size=size;self.res=tuple(round(n*supersample) for n in size)
        vertices=[];normals=[];joints=[];colors=[];faces=[];start=0
        names=list(JOINTS)
        for joint,v,n,f,col in model.parts:
            vertices.append(v);normals.append(n);joints.append(np.full(len(v),names.index(joint)))
            colors.append(np.repeat([col],len(v),axis=0));faces.append(f+start);start+=len(v)
        self.vertices=np.vstack(vertices).astype("f4");self.normals=np.vstack(normals).astype("f4")
        self.joints=np.concatenate(joints).astype("i2");self.colors=np.vstack(colors).astype("u1");self.faces=np.vstack(faces).astype("i4")
        y,p=np.radians([yaw,pitch])
        forward=np.array([math.sin(y)*math.cos(p),math.sin(p),math.cos(y)*math.cos(p)])
        right=unit(np.cross((0,1,0),forward));up=np.cross(forward,right)
        self.camera=np.array([right,up,forward],dtype="f4")
        # One fixed framing for the entire performance, including a jump or lunge.
        low=[];high=[]
        for pose in poses:
            w,_=self.world(pose)
            proj=w@self.camera[:2].T
            low.append(proj.min(axis=0));high.append(proj.max(axis=0))
        lo=np.min(low,axis=0);hi=np.max(high,axis=0)
        self.zoom=float(min(self.res[0]*.90/(hi[0]-lo[0]),self.res[1]*.90/(hi[1]-lo[1])))
        self.center=(lo+hi)/2

    def world(self,pose):
        mats=np.array(list(transforms(pose).values()),dtype="f4")
        return skin(self.vertices,self.normals,self.joints,mats)

    def project(self,world):
        p=world@self.camera.T
        p[:,0]=(p[:,0]-self.center[0])*self.zoom+self.res[0]/2
        p[:,1]=(-p[:,1]+self.center[1])*self.zoom+self.res[1]/2
        return p

    def frame(self,pose):
        w,n=self.world(pose)
        pixels=paint(self.project(w),n,self.colors,self.faces,*self.res)
        mat=transforms(pose)
        shadow=Image.new("RGBA",self.res);pen=ImageDraw.Draw(shadow)
        for foot in ("footL","footR"):
            pos=mat[foot][:3,3].copy()
            elevation=max(0.,pos[1]-.15);pos[1]=.014
            x,y,_=self.project(np.array([pos]))[0]
            s=self.zoom*(1+.5*elevation)
            pen.ellipse((x-.24*s,y-.054*s,x+.24*s,y+.054*s),fill=(49,47,77,round(44*math.exp(-3*elevation))))
        shadow=shadow.filter(ImageFilter.GaussianBlur(max(1,self.zoom*.025)))
        shadow.alpha_composite(Image.fromarray(pixels))
        return shadow.resize(self.size,Image.Resampling.LANCZOS)
