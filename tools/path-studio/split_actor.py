"""Flat, front-facing chibi art. Infer overlapping pieces from silhouette and skin islands.
Only uses decoded RGBA. No trained weights, layer information or rig input.
"""
import json
import sys
import cv2
import numpy as np
from PIL import Image

def color(a):
    return "#%02x%02x%02x" % tuple(int(c) for c in a)

def parts(filename):
    im = Image.open(filename)
    im.thumbnail((960, 960), Image.Resampling.LANCZOS)
    im = im.convert('RGBA')
    rgba = np.array(im)
    rgb, alpha = rgba[:, :, :3].copy(), rgba[:, :, 3]
    h, w = alpha.shape
    if min(w,h)<90:raise ValueError("Source image too small")
    edges = np.vstack([rgba[0],rgba[-1],rgba[:,0],rgba[:,-1]])
    bg = np.median(edges[:,:3],axis=0)
    if np.mean(edges[:,3]<60)>.8:
        fg = alpha>128
    else:
        if np.mean(np.linalg.norm(edges[:,:3]-bg,axis=1)>45)>.12:
            raise ValueError("Expected transparent or plain margins")
        outside=(np.linalg.norm(rgb-bg,axis=2)<37).astype('uint8')
        cv2.floodFill(outside,None,(0,0),2)
        fg = (outside!=2)&(alpha>128)
    cnts,_=cv2.findContours(fg.astype('uint8'),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    if not cnts: raise ValueError("Empty foreground")
    contour=max(cnts,key=cv2.contourArea)
    fg=cv2.drawContours(np.zeros_like(alpha),[contour],0,1,-1)>0
    x0,y0,bw,bh=cv2.boundingRect(contour)
    if bh<175 or not .38<bw/bh<1.26 or fg.sum()<.28*bw*bh:
        raise ValueError("Use one full-length, front-facing character at least 175 px tall")
    y,x=np.mgrid[0:h,0:w]
    t=(y-y0)/bh
    centers=[]
    for row in range(y0+round(.18*bh),y0+round(.44*bh)):
        xx=np.where(fg[row])[0]
        if len(xx): centers.append((xx[0]+xx[-1])/2)
    cx=float(np.median(centers))
    u=(x-cx)/bh
    def at(a,b): return int(round(cx+a*bh)),int(round(y0+b*bh))
    def mode(mask):
        pixels=rgb[mask&fg]
        if len(pixels)<6:raise ValueError("Cannot infer palette")
        cols,counts=np.unique(pixels,axis=0,return_counts=True)
        return cols[counts.argmax()]
    skin=mode((abs(u)<.062)&(t>.33)&(t<.44))
    ink=mode((rgb.max(axis=2)<100)&(t<.58))
    is_skin=(np.linalg.norm(rgb.astype(float)-skin,axis=2)<28)&fg
    # A cream collar or cuff can match the face palette. Use the largest
    # connected patch in the middle of the face, not the lowest matching pixel.
    n,face_ids,face_stats,_=cv2.connectedComponentsWithStats((is_skin&(t<.585)&(abs(u)<.17)).astype("uint8"))
    if n<2:raise ValueError("Cannot locate face")
    face_id=1+np.argmax(face_stats[1:,4])
    yy,_=np.where((face_ids==face_id)&(abs(u)<.09))
    if len(yy)<bh*bh*.01:raise ValueError("Cannot locate face")
    chin=(int(yy.max())-y0)/bh+.016
    if not .42<chin<.61: raise ValueError("Unsupported head proportions")
    # Use the actual chin curve as the top of the jacket. The upper torso overlaps it.
    head=(t<chin-.065)|((t<chin-1.8*u*u)&(abs(u)<.195))
    cloth=mode((abs(u)>.06)&(abs(u)<.165)&(t>chin)&(t<.83)&~head)
    # Retain the lower edge of longer hair at the side of the head.
    if (fg&(t>chin-.059)&(t<chin-.032)&(abs(u)>.201)).sum()>.002*bh*bh:
        head |= (t<chin+.018)&(abs(u)>.171)&(abs(u)<.27)
    # Retain a contrasting ribbon behind the shoulders, separate from the
    # head. Use only components spanning from the collar to the outer margin.
    trim=(fg&(t>chin-.047)&(t<chin+.115)&(abs(u)>.087)
          &((rgb.max(axis=2)-rgb.min(axis=2))>90)
          &(np.linalg.norm(rgb.astype(float)-cloth,axis=2)>80)
          &(np.linalg.norm(rgb.astype(float)-skin,axis=2)>60))
    n,trim_ids,stats,_=cv2.connectedComponentsWithStats(trim.astype("uint8"))
    ribbon=np.zeros_like(fg)
    for k in range(1,n):
        if stats[k,4]<.0015*bh*bh:continue
        patch=trim_ids==k
        if abs(u[patch]).max()<.225 or abs(u[patch]).min()>.16:continue
        ribbon|=cv2.dilate(patch.astype("uint8"),np.ones((2*round(.014*bh)+1,)*2,np.uint8))>0
    if ribbon.any():
        ribbon &= fg & (t>chin-.04)
        head &= ~ribbon
    hem=.844
    rows=[]
    for row in range(y0+int(.77*bh),y0+int(.91*bh)):
        if fg[row,round(cx)]:rows.append(row)
    if rows:hem=(max(rows)-y0)/bh
    if not .79<hem<.9:raise ValueError("Expected separated legs below the coat")
    layers=[]
    def layer(slot):
        data=[]
        layers.append(dict(slot=slot,width=w,height=h,paths=data))
        def fill(c,commands): data.append(dict(color=color(c),fillRule="evenodd",commands=commands))
        return fill
    def poly(pts):
        return [['M',*pts[0]],*[['L',*p] for p in pts[1:]],['Z']]
    def disk(pt,r):
        cx,cy=pt
        return poly([(round(cx+r*np.cos(a),2),round(cy+r*np.sin(a),2)) for a in np.arange(24)*np.pi/12])
    def trace(fill,mask,base=None):
        mask=mask&fg
        if not mask.any():raise ValueError("Empty piece")
        # Start with a filled silhouette to avoid antialias cracks between colours.
        def draw(c,m,min_area):
            contours,hier=cv2.findContours(m.astype('uint8'),cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE)
            if hier is None:return
            for i,ct in enumerate(contours):
                if hier[0][i][3]>=0 or cv2.contourArea(ct)<min_area:continue
                cmds=[]
                def add(idx):
                    a=cv2.approxPolyDP(contours[idx],max(.55,bh*.00125),True).reshape(-1,2)
                    if len(a)>2:cmds.extend(poly(a.tolist()))
                add(i)
                child=hier[0][i][2]
                while child!=-1:
                    if cv2.contourArea(contours[child])>min_area:add(child)
                    child=hier[0][child][0]
                if cmds:fill(c,cmds)
        if base is None:draw(ink,mask,5)
        idx=labels[mask]
        for k in np.argsort(-np.bincount(idx,minlength=len(palette))):
            if base is None and np.linalg.norm(palette[k].astype(float)-ink)<18: continue
            m=((labels==k)&mask).astype("uint8")
            if base is not None and np.linalg.norm(palette[k].astype(float)-base)<18:continue
            if np.linalg.norm(palette[k].astype(float)-ink)>28:
                m=cv2.dilate(m,np.ones((3,3),np.uint8))&mask.astype("uint8")
            draw(palette[k],m,max(4,bh**2*.000033))
    # Quantize the foreground only, without using a palette learned from other drawings.
    colors,counts=np.unique(rgb[fg],axis=0,return_counts=True)
    palette=[]
    for k in np.argsort(-counts):
        if counts[k]<max(5,bh**2*.00005):break
        if all(np.linalg.norm(colors[k].astype(float)-prev)>(12 if colors[k].min()>170 else 23) for prev in palette):palette.append(colors[k])
        if len(palette)>=32:break
    palette=np.array(palette)
    labels=np.full((h,w),-1,np.int16)
    pixels=rgb[fg].astype(np.float32)
    score=np.full(len(pixels),np.inf)
    chosen=np.zeros(len(pixels),np.int16)
    for k,c in enumerate(palette):
        err=np.sum((pixels-c)**2,axis=1)
        chosen[err<score]=k
        score=np.minimum(score,err)
    labels[fg]=chosen
    for s,id in [(-1,'L'),(1,'R')]:
        p=layer(id+'_leg')
        p(ink,disk(at(.071*s,hem),bh*.055))
        trace(p,(u*s>=0)&(t>=hem-.011)&(abs(u)<.152)&(t<.945))
        trace(layer(id+'_foot'),(u*s>=0)&(t>.922))
    torso=layer("torso")
    if ribbon.any():trace(torso,ribbon)
    underlay=len(layers[-1]['paths'])
    torso(ink,poly([at(-.114,chin-.026),at(.114,chin-.026),at(.188,hem-.035),at(.09,hem),at(-.09,hem),at(-.188,hem-.035)]))
    torso(cloth,poly([at(-.108,chin-.018),at(.108,chin-.018),at(.17,hem-.05),at(.09,hem-.02),at(-.09,hem-.02),at(-.17,hem-.05)]))
    # Keep the original centre panel. Reconstruct both covered edges under the arms.
    torso(cloth,poly([at(-.15,hem-.08),at(.15,hem-.08),at(.166,hem-.04),at(.10,hem-.018),at(-.1,hem-.018),at(-.166,hem-.04)]))
    interior=(abs(u)<.102)|((t>hem-.076)&(abs(u)<(.174 if hem-chin>.36 else .145)))
    # Keep a wider strip of the belt and hem inside the inferred silhouette.
    interior |= (t>chin+.08)&(t<hem-.075)&(abs(u)<.105+.016*np.clip((t-chin-.08)/.2,0,1))
    # A raised forearm must not leave behind a stationary hand or cuff.
    cuff_limit=hem-(.081 if hem-chin>.36 else .036)
    interior &= ~((abs(u)>.105)&(t<cuff_limit)&(t>chin+.093)&(is_skin|((rgb.max(axis=2)>180)&(rgb.min(axis=2)>90))))
    trace(torso,interior&(t>chin-.045)&(t<hem-.007)&~head&~ribbon,cloth)
    details=[]
    skin_mask=(is_skin&(t>.57)&(t<hem+.022)&(abs(u)>.13)).astype('uint8')
    n,_,stats,centers=cv2.connectedComponentsWithStats(skin_mask)
    for s,id in [(-1,'L'),(1,'R')]:
        candidates=[i for i in range(1,n) if (centers[i,0]-cx)*s>.13*bh and stats[i,4]>bh*bh*.00013]
        if not candidates: raise ValueError("Hand obscured or outside supported pose: "+id)
        i=max(candidates,key=lambda i: stats[i,4])
        palm=centers[i]
        shoulder=np.array(at(s*.12,chin+.04),float)
        outer=(palm[0]-cx)*s/bh
        # For a resting sleeve, keep the elbow close to the shoulder-to-palm
        # line. A fixed elbow height makes both sleeves fold into the waist.
        extended=outer>.237
        if extended:
            elbow=np.array(at(s*min(.192,.124+max(0,outer-.19)*.47),min(chin+.145,(palm[1]-y0)/bh-.022)))
        else:
            elbow=np.rint(shoulder+.54*(palm-shoulder)-[s*.006*bh,0]).astype(int)
        vec=palm-elbow
        if np.linalg.norm(vec)<.036*bh: raise ValueError("Ambiguous arm direction")
        wrist=elbow+vec*(.60 if extended else .79)
        def capsule(a,b,r):
            theta=np.arctan2(*(b-a)[::-1])
            return poly([np.round(pt+r*np.array([np.cos(ang),np.sin(ang)]),2).tolist()
                         for pt,base in [(a,theta+np.pi/2),(b,theta-np.pi/2)]
                         for ang in np.linspace(base,base+np.pi,14)])
        for name,a,b in [('upperarm',shoulder,elbow),('forearm',elbow,wrist)]:
            p=layer(id+'_'+name)
            p(ink,capsule(a,b,.055*bh));p(cloth,capsule(a,b,.041*bh))
            if name=='forearm':
                # Keep flat-colour cuff details near the wrist.
                # The cuff may be close to skin colour. Keep a pale band
                # only on the sleeve side of the wrist, away from fingers.
                along=((x-wrist[0])*vec[0]+(y-wrist[1])*vec[1])/np.linalg.norm(vec)
                across=((x-wrist[0])*vec[1]-(y-wrist[1])*vec[0])/np.linalg.norm(vec)
                region=(abs(across)<.045*bh)&(along<-.007*bh)&(along>-.066*bh)&(u*s>.117)&(t<hem)
                for k,c in enumerate(palette):
                    if c.min()>50 and c.max()>180 and np.linalg.norm(c.astype(float)-skin)>12:
                        m=(labels==k)&region
                        if m.sum()>bh*bh*.00018:
                            for ct in cv2.findContours(m.astype('uint8'),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)[0]:
                                pts=cv2.approxPolyDP(ct,1,True).reshape(-1,2)
                                if len(pts)>2:p(c,poly(pts.tolist()))
        hand=layer(id+'_hand')
        if extended:
            region=(u*s>max(.211,outer-.089))&(t>chin-.035)&(t<hem+.01)
            if stats[i,4]>.0025*bh*bh:
                region &= np.hypot(x-palm[0],y-palm[1])<bh*.049
        else:
            region=(np.hypot(x-palm[0],y-palm[1])<bh*.047)&(u*s>.125)
        trace(hand,region)
        details.append(dict(side=id,shoulder=shoulder.tolist(),palm=palm.tolist(),
                            elbow=elbow.tolist(),wrist=wrist.tolist(),extended=bool(extended)))
    trace(layer('head'),head)
    if any(not row['paths'] for row in layers): raise ValueError("Incomplete piece")
    def rank(item):
        i,j=item
        name=layers[i]["slot"]
        if name=="torso" or name.endswith(("_upperarm","_forearm")):
            if name=="torso":
                if j<underlay:return -1
                j-=underlay
            return j if j<2 else 2 if name=="torso" else 3
        if name.endswith("_hand"):return 4
        return 5 if name=="head" else -1
    order=sorted([[i,j] for i,l in enumerate(layers) for j in range(len(l["paths"]))],key=rank)
    return dict(width=w,height=h,layers=layers,anchor=[cx,y0+bh],inferred=details,order=order)

if __name__=="__main__":
    print(json.dumps(parts(sys.argv[1]),ensure_ascii=True,allow_nan=False))
