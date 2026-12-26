"""Inspect the decoded frames on both sides of declared playback edges."""
import argparse,hashlib,json,math,re,html,difflib
from pathlib import Path
from collections import deque
import cv2 as cv
import numpy as np
cv.setNumThreads(2)
W,H=320,180

def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def read(f):return json.loads(f.read_text('utf-8-sig'))
def save(f,value):f.write_text(json.dumps(value,ensure_ascii=False,indent=1),'utf-8')
def norm(s):return re.sub(r'[^一-龥a-z0-9]','',s.lower())
def gray(a):return cv.cvtColor(a,cv.COLOR_BGR2GRAY)
def delta(a,b):return float(cv.absdiff(a,b).mean())
def visual(a,b):
    diff=cv.absdiff(a,b)
    mask=cv.morphologyEx((np.max(diff,axis=2)>38).astype(np.uint8),cv.MORPH_CLOSE,np.ones((5,5),np.uint8))
    boxes=[]
    for c in cv.findContours(mask,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE)[0]:
        x,y,w,h=cv.boundingRect(c)
        if w*h>=90:boxes.append([x,y,w,h])
    boxes=sorted(boxes,key=lambda b:-b[2]*b[3])[:6]
    flow={}
    x,y=gray(a),gray(b)
    p=cv.goodFeaturesToTrack(x,250,.015,5)
    if p is not None and len(p)>8:
        q,ok,err=cv.calcOpticalFlowPyrLK(x,y,p,None,winSize=(17,17),maxLevel=3)
        k=(ok[:,0]>0)&(err[:,0]<18)
        flow['tracked']=round(float(k.mean()),3)
        if k.any():flow['motionPx']=round(float(np.median(np.linalg.norm((q-p)[k,0],axis=1))),2)
    heat=cv.applyColorMap(np.minimum(np.max(diff,axis=2).astype(float)*2.5,255).astype('uint8'),cv.COLORMAP_INFERNO)
    for x,y,w,h in boxes:cv.rectangle(heat,(x,y),(x+w-1,y+h-1),(174,249,247),1)
    return dict(delta=round(delta(a,b),2),changed=round(float(mask.mean()),3),boxes=boxes,**flow),heat

def run(plan,out):
    data=read(plan)
    root=Path(data.get('root','.')).resolve()
    if not root.is_dir():raise ValueError('Missing media root')
    out.mkdir(exist_ok=True,parents=True)
    def source(rel):
        f=(root/rel).resolve()
        if not f.is_relative_to(root) or not f.is_file():raise ValueError('Invalid media path '+str(rel))
        return f
    def image(name,a):
        f=(out/name).resolve()
        if not f.is_relative_to(out.resolve()):raise ValueError('Linked image')
        if not cv.imwrite(str(f),a,[cv.IMWRITE_JPEG_QUALITY,90]):raise ValueError('Image output failed')
        return name
    clips={};samples={};changes=[];handles={}
    # If the plan and actual picture and sound bytes match, this is also a
    # cheap preflight for a second QA run. Recompute when a single cut changes.
    fingerprint=hashlib.sha256(plan.read_bytes()+Path(__file__).read_bytes())
    for row in data['clips'].values():
        for attr in ('file','audio'):
            if attr in row:
                digest=sha(source(row[attr]));fingerprint.update(digest.encode())
                transcript=out/'words'/(digest+'.json')
                if transcript.is_file():fingerprint.update(transcript.read_bytes())
    stamp=fingerprint.hexdigest()
    previous=out/'cuts-report.json'
    if previous.is_file() and (out/'index.html').is_file():
        saved=read(previous)
        if saved.get('stamp')==stamp and all((out/e['image']).is_file() and (not e.get('overlap') or (out/e['overlap']['image']).is_file()) for e in saved['edges']+saved['inside']) and all(
            (out/l['image']).is_file() for c in saved['clips'].values() for l in c['lines'] if l.get('image')):
            print(json.dumps(saved['summary']),flush=True);return
    for idx,(key,row) in enumerate(data['clips'].items(),1):
        f=source(row['file']);digest=sha(f)
        cap=cv.VideoCapture(str(f))
        n=round(cap.get(cv.CAP_PROP_FRAME_COUNT));fps=cap.get(cv.CAP_PROP_FPS)
        if not cap.isOpened() or not n or fps<=0:raise ValueError('Unreadable '+key)
        handle=round(row['overlap']*n/(row['span']+row['overlap'])) if row.get('overlap') else round(row.get('in',0)*fps)
        end=min(n,round(row.get('out',n/fps)*fps))
        if not 0<=handle<end:raise ValueError('Bad trim '+key)
        audio=sha(source(row['audio'])) if row.get('audio') else digest
        transcript=out/'words'/(audio+'.json')
        words=[];model=None
        if transcript.is_file():
            result=read(transcript)
            if result['sha256']==audio:words=result['words'];model=result['model']
        phrases=row.get('phrases',[])
        lines=[]
        for start,stop,_,text in phrases:
            heard=''.join(w[0] for w in words if start<=(w[1]+w[2])/2<stop)
            lines.append(dict(start=round(start,3),end=round(stop,3),script=text,heard=heard,
                match=round(difflib.SequenceMatcher(None,norm(text),norm(heard),autojunk=False).ratio(),2) if model else None))
        if words and not lines:
            for j in range(0,len(words),14):
                chunk=words[j:j+14];lines.append(dict(start=chunk[0][1],end=chunk[-1][2],script='',heard=''.join(w[0] for w in chunk),match=None))
        selected={}
        for line in lines:
            pos=round((line['start']+line['end'])*.5*fps)
            line['frame']=pos
            if handle<=pos<end:selected.setdefault(pos,[]).append(line)
        first=[];last=deque(maxlen=4);preroll=[];tail=deque(maxlen=72);prev=None;recent=deque(maxlen=16);local=[]
        for i in range(end):
            ok,a=cap.read()
            if not ok:raise ValueError('Decode failed '+key+' frame '+str(i))
            a=cv.resize(a,(W,H),interpolation=cv.INTER_LINEAR)
            if i in selected:
                filename=image(f'line-{idx}-{i}.jpg',a)
                for line in selected[i]:line['image']=filename
            if i<handle:
                if row.get('overlap') and handle<=72:preroll.append(a)
                continue
            tail.append(a)
            if len(first)<4:first.append(a)
            last.append(a)
            if prev is not None:
                change=delta(prev,a)
                if change>max(24,3*float(np.median(recent))+6 if recent else 24):
                    if not local or i-local[-1]['frame']>=4:
                        local.append(dict(id=key,frame=i,seconds=round(i/fps,3),delta=round(change,2),image=image(f'inside-{idx}-{i}.jpg',np.hstack([prev,a,visual(prev,a)[1]]))))
                recent.append(change)
            prev=a
        cap.release()
        changes.extend(local)
        samples[key]=(first,list(last));handles[key]=(preroll,list(tail))
        clips[key]=dict(file=row['file'],sha256=digest,frames=n,fps=round(fps,5),first=handle,last=end-1,
            title=row.get('title',key),lines=lines,model=model,transcript='words/'+audio+'.json' if model else None)
    edges=[]
    for i,e in enumerate(data['edges']):
        old,new=e['from'],e['to'];a,b=samples[old][1],samples[new][0]
        evidence,heat=visual(a[-1],b[0])
        neighbors=[delta(u,v) for series in (a,b) for u,v in zip(series,series[1:])]
        base=max(neighbors or [0]);kind=e.get('kind','unknown')
        flags=[]
        if evidence['delta']>max(12,base*2.3+3):flags.append('跨段突变')
        if evidence.get('tracked',1)<.45:flags.append('跟踪点流失')
        if evidence['delta']<.5 and base<2:flags.append('两端近静止')
        if abs(float(gray(a[-1]).mean()-gray(b[0]).mean()))>28:flags.append('明暗变化')
        if any(gray(x).mean()<6 for x in [a[-1],b[0]]):flags.append('近黑帧')
        pic=image(f'edge-{i:03d}.jpg',np.vstack([np.hstack([a[-1],b[0],heat]),
            np.hstack([cv.resize(k,(160,90)) for k in [a[0],a[len(a)//2],a[-1],b[0],b[len(b)//2],b[-1]]])]))
        rank=2 if flags and (kind=='continuous' or ('近黑帧' in flags and kind!='blackout')) else 1 if flags else 0
        if kind=='blend' and flags:flags.append('叠化需看合成')
        if kind in ('choice','retry','return','manual','hotspot','blackout'):rank=min(1,rank)
        pre=handles[new][0];tail=handles[old][1]
        overlap=None
        if pre:
            span=data['clips'][old].get('span')
            length=round(data['clips'][new]['overlap']*clips[old]['frames']/(span+data['clips'][old].get('overlap',0))) if span else len(pre)
            length=min(max(1,length),len(tail))
            rows=[];scores=[]
            for t in (0,.5,1):
                left=tail[-length+round((length-1)*t)]
                right=pre[round((len(pre)-1)*t)]
                scores.append(round(delta(left,right),2))
                rows.append(np.hstack([left,right,visual(left,right)[1]]))
            overlap=dict(image=image(f'overlap-{i}.jpg',np.vstack(rows)),delta=scores)
            if kind=='continuous' and scores[-1]>max(14,base*2.3+3):
                rank=2;flags.append('预滚结束仍不齐')
        edges.append({**e,'overlap':overlap,'rank':rank,'marks':flags,'image':pic,'last':clips[old]['last'],'first':clips[new]['first'],
            'nearMax':round(base,2),**evidence})
    edges.sort(key=lambda x:(-x['rank'],-x['delta']))
    summary=dict(clips=len(clips),edges=len(edges),marked=sum(bool(e['marks']) for e in edges),
        priority=sum(e['rank']==2 for e in edges),inside=len(changes),small=sum(bool(c['model']) for c in clips.values()),
        lines=sum(len(c['lines']) for c in clips.values()),
        checkLines=sum(l['match'] is not None and l['match']<.65 for c in clips.values() for l in c['lines']))
    labels=dict(continuous='连续动作',cut='切镜',blend='叠化',manual='手册触发',choice='选项',branch='分支',retry='重试',story='剧情',blackout='黑场',hotspot='热点',unknown='待定',**{'return':'返回'})
    esc=lambda v:html.escape(str(v))
    page=['<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>剪辑复核</title><style>body{margin:3vh auto;max-width:960px;padding:0 3%;font:16px/1.6 system-ui;color:#dcdfed;background:#121724}a,b{color:#85d8c0}h1,h2{color:white}small{color:#a7b6ca}img{width:100%;display:block;margin:8px 0}article{padding:15px 0;border-bottom:1px solid #435169}details{padding:12px 0}summary{cursor:pointer}section{display:flex;gap:15px;align-items:center}section img{width:35%}em{color:#ffbe80;font-style:normal}nav{position:sticky;top:0;background:#121724;padding:12px 0}a{margin-right:18px}</style>',
        '<h1>镜头交接复核</h1><nav><a href="#edges">交接</a><a href="#inside">段内切点</a><a href="#lines">台词对帧</a><a href="cuts-report.json">数据</a></nav>',
        f"<p>{len(clips)} 段　{len(edges)} 条路径　{summary['marked']} 处变化　{summary['priority']} 处连续镜头优先核对</p>",
        '<small>左侧是上段最后可见帧，中间是下段接管帧，右侧为差异热图。下排展示前后动作。按片内帧号从 0 开始，跳过已声明的预滚。红亮表示像素变化较大。选择、重试、淡化和正常切镜都可能有意改变画面。未叠加游戏层或还原转场混合，变动仅供复核。</small><h2 id="edges">交接</h2>']
    suspects=[(k,l) for k,c in clips.items() for l in c['lines'] if l['match'] is not None and l['match']<.65]
    page.append('<p>优先复核 '+str(summary['priority'])+' 条，段内切点 '+str(len(changes))+' 处。转写待听辨 '+str(len(suspects))+' 句，可能是同音词或时间窗偏差。</p>')
    for key,line in suspects:
        page.append(f"""<a href="#clip-{esc(key)}">{esc(key)} · {line['start']}s</a>""")
    if not summary['priority']:page.append('<p>没有命中高优先级条件。正常切镜仍保留逐帧证据。</p>')
    for e in edges:
        u,v=esc(e['from']),esc(e['to'])
        if e['rank']<2:page.append(f"""<details><summary>{u} → {v}　{esc(labels.get(e['kind'],e['kind']))}　差异 {e['delta']}　{' · '.join(e['marks'])}</summary>""")
        page.append(f"""<article><a href="#clip-{u}">{u} · {e['last']}</a>→　<a href="#clip-{v}">{v} · {e['first']}</a>{esc(labels.get(e['kind'],e['kind']))}　<em>{' · '.join(e['marks'])}</em>
        <br><small>像素差 {e['delta']}　相邻动作峰值 {e['nearMax']}　变化区 {e['changed']:.1%}　跟踪保留 {e.get('tracked','—')}</small>
        <img loading="lazy" src="{e['image']}"></article>""")
        if e['overlap']:
            page.append(f"""<details><summary>重叠区首、中、末　{esc(e['overlap']['delta'])}</summary><img loading="lazy" src="{e['overlap']['image']}"></details>""")
        if e['rank']<2:page.append('</details>')
    page.append('<h2 id="inside">段内切点候选</h2>')
    for x in sorted(changes,key=lambda x:-x['delta']):
        page.append(f"""<details><summary>{esc(x['id'])}　{x['seconds']} 秒 · 第 {x['frame']} 帧　像素差 {x['delta']}</summary><img loading="lazy" src="{x['image']}"></details>""")
    page.append('<h2 id="lines">台词对帧</h2><small>上行为脚本，下行为离线转写。相似度受口音、繁简和时间窗影响。按成片平均帧率定位，变帧率素材仅供初筛。</small>')
    for k in sorted(clips):
        c=clips[k]
        page.append(f"""<h3 id="clip-{esc(k)}">{esc(k)}　{esc(c['title'])}</h3>""")
        if c['model']:page.append(f"""<a href="{c['transcript']}">逐词时间 · small</a>""")
        for line in c['lines']:
            pic='<img loading="lazy" src="'+line['image']+'">' if 'image' in line else '超出镜头'
            mark='核对' if line['match'] is not None and line['match']<.65 else ''
            page.append(f"""<section>{pic}<div><small>{line['start']} – {line['end']} 秒 · {line['frame']} 帧</small> <em>{mark}</em><br>{esc(line['script'])}<br><b>{esc(line['heard'])}</b></div></section>""")
    (out/'index.html').write_text('\n'.join(page)+'</html>','utf-8')
    save(out/'cuts-report.json',dict(summary=summary,stamp=stamp,clips=clips,edges=edges,inside=changes))
    print(json.dumps(summary),flush=True)
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('plan',type=Path);parser.add_argument('out',type=Path)
    args=parser.parse_args();run(args.plan.resolve(),args.out.resolve())
