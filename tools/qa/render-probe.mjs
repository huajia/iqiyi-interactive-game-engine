// QA-only. Observe calls on the browser's existing presentation callbacks.
// No timer, extra RAF, readback, image capture or new rendering context.
export function instrumentRender() {
  const totals={submissions:0,canvasOps:0,glDraws:0,largeCopies:0,videoCopies:0,
    repeatedVideoCopies:0,readbacks:0,imageDecodes:0,audioDecodes:0,repeatDecodeCalls:0};
  const directions=new Set();
  const originals=[], seen=new Set(), lastCopied=new WeakMap(), intervals=[];
  let previous=null, stamp=null, submitted=false, last=null;
  function wrap(obj,name,make){
    const original=obj?.[name];
    if(typeof original!=='function')return;
    const wrapped=make(original);
    obj[name]=wrapped;
    originals.push(()=>{if(obj[name]===wrapped)obj[name]=original;});
  }
  wrap(window,'requestAnimationFrame',orig=>function(callback){
    return orig.call(window,function(time){
      const before=stamp;
      stamp=time;
      try{return callback.call(window,time);}finally{stamp=before;}
    });
  });
  function draw(canvas){
    if(stamp===null||!canvas?.isConnected||document.hidden)return;
    if(stamp===last&&submitted)return;
    last=stamp;submitted=true;totals.submissions++;
    if(previous!==null&&stamp>previous){
      intervals.push(stamp-previous);
      if(intervals.length>600)intervals.shift();
    }
    previous=stamp;
  }
  for(const method of ['fillRect','drawImage','stroke','fill','fillText','putImageData','getImageData']){
    wrap(CanvasRenderingContext2D.prototype,method,orig=>function(...args){
      const result=orig.apply(this,args);
      if(method==='getImageData'){totals.readbacks++;return result;}
      totals.canvasOps++;draw(this.canvas);
      if(method==='fillText'&&directions.size<6&&this.canvas.isConnected&&typeof args[0]==='string'&&
          /(?:点击|长按|拖动|按住|滑动|松开|轻触|双击|操作说明|使用说明|玩法说明|tap to|press and hold|swipe to)/i.test(args[0]))directions.add(args[0].slice(0,70));
      if(method==='drawImage'){
        const source=args[0], video=source instanceof HTMLVideoElement;
        if(video||source instanceof HTMLCanvasElement||typeof OffscreenCanvas==='function'&&source instanceof OffscreenCanvas){
          const w=args.length===3?(source.videoWidth||source.width):args.at(-2);
          const h=args.length===3?(source.videoHeight||source.height):args.at(-1);
          if(Math.abs(w*h)>=this.canvas.width*this.canvas.height*.75)totals.largeCopies++;
          if(video){
            totals.videoCopies++;
            const frame=source.getVideoPlaybackQuality?.().totalVideoFrames;
            if(frame>0&&lastCopied.get(source)===frame)totals.repeatedVideoCopies++;
            lastCopied.set(source,frame);
          }
        }
      }
      return result;
    });
  }
  for(const proto of [window.WebGLRenderingContext?.prototype,window.WebGL2RenderingContext?.prototype]){
    for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced','readPixels']){
      wrap(proto,name,orig=>function(...args){
        const result=orig.apply(this,args);
        if(name==='readPixels')totals.readbacks++;
        else {totals.glDraws++;draw(this.canvas);}
        return result;
      });
    }
  }
  wrap(HTMLImageElement.prototype,'decode',orig=>function(...args){
    totals.imageDecodes++;
    const src=this.currentSrc||this.src;
    if(src&&src.length<=2048){
      if(seen.has(src))totals.repeatDecodeCalls++;
      if(seen.size<512)seen.add(src);
    }
    return orig.apply(this,args);
  });
  wrap(window.BaseAudioContext?.prototype,'decodeAudioData',orig=>function(...args){
    totals.audioDecodes++;return orig.apply(this,args);
  });
  function read(){
    const a=[...intervals].sort((x,y)=>x-y);
    return {...totals,directions:[...directions],samples:a.length,p95Ms:a.length?+a[Math.ceil(a.length*.95)-1].toFixed(2):null,
      over50Ms:a.filter(ms=>ms>=50).length,videoElements:document.querySelectorAll('video').length,
      activeVideos:[...document.querySelectorAll('video')].filter(v=>!v.paused&&!v.ended).length,
      scope:'Observed on-page Canvas and WebGL calls grouped by animation timestamp. No GPU, native video, Pixi stage count or display FPS inference.'};
  }
  Object.defineProperty(window,'__qaRender',{configurable:true,value:{read,cut(){
    previous=last=null;submitted=false;intervals.length=0;directions.clear();
    for(const k of Object.keys(totals))totals[k]=0;
  },restore(){for(const undo of originals.reverse())undo();delete window.__qaRender;}}});
}

export function inspectScreen({menu}={}){
  const buttons=[],surfaces=[],gestures=[],art=[];
  let webFaces=0;
  for(const el of document.querySelectorAll('button,a[href],[role=button],select,input,canvas,video,iframe')){
    const r=el.getBoundingClientRect(), style=getComputedStyle(el);
    const semantic=el.matches('button,[role=button]')&&!!el.closest('[data-pixi="ready"],[data-phone-art]');
    if(!r.width||!r.height||style.visibility==='hidden'||style.display==='none'||(+style.opacity===0&&!semantic)||el.closest('[inert],[hidden]'))continue;
    const box={tag:el.localName,id:el.id||null,x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};
    if(['canvas','iframe','video'].includes(el.localName)){
      if(surfaces.length<30)surfaces.push(box);
      if(el.localName==='canvas'&&typeof el.phoneControls==='function'){
        const info=el.phoneControls(),v=el.closest('[data-display-turn]')?.displayViewport;
        if(info.gesture)gestures.push(info.gesture);
        if(info.art)art.push(info.art);
        const point=(x,y)=>v?.clientPoint?v.clientPoint(x,y):{x:r.left+x*r.width/info.width,y:r.top+y*r.height/info.height};
        for(const b of info.targets.filter(t=>!t.disabled).slice(0,40)){
          const a=point(b.x-b.w/2,b.y-b.h/2),d=point(b.x+b.w/2,b.y+b.h/2);
          const x=Math.min(a.x,d.x),y=Math.min(a.y,d.y),w=Math.abs(a.x-d.x),h=Math.abs(a.y-d.y),flags=[];
          if(Math.min(w,h)<47.95)flags.push('small');
          if(x< -1||y< -1||x+w>innerWidth+1||y+h>innerHeight+1)flags.push('outside');
          if(menu&&x+w>menu.x&&x<menu.x+menu.width&&y+h>menu.y&&y<menu.y+menu.height)flags.push('menu');
          if(document.elementFromPoint(x+w/2,y+h/2)!==el)flags.push('covered');
          if(buttons.some(t=>t.tag==='canvas'&&x<t.x+t.w-1&&x+w>t.x+1&&y<t.y+t.h-1&&y+h>t.y+1))flags.push('overlap');
          buttons.push({tag:'canvas',id:b.id,x,y,w,h,flags});
        }
      }
      continue;
    }
    if(el.disabled||style.pointerEvents==='none'||buttons.length>=100)continue;
    const x=r.x+r.width/2,y=r.y+r.height/2;
    const flags=[];
    if(r.right>innerWidth+1||r.bottom>innerHeight+1||r.x< -1||r.y< -1)flags.push('outside');
    if(Math.min(r.width,r.height)<47.95)flags.push('small');
    if(el.localName==='button'&&style.appearance!=='none'&&!el.querySelector('svg,img,canvas')&&
      !semantic&&style.backgroundImage==='none')webFaces++;
    if(!el.contains(document.elementFromPoint(x,y)))flags.push('covered');
    if(menu&&r.right>menu.x&&r.left<menu.x+menu.width&&r.top<menu.y+menu.height&&r.bottom>menu.y)flags.push('menu');
    buttons.push({...box,flags});
  }
  const viewport=[document.body,...document.querySelectorAll('[data-display-turn],main')].find(el=>el?.displayViewport)?.displayViewport;
  let turn=null,pointError=null;
  if(viewport?.clientPoint&&viewport?.point){
    const v=viewport.view();turn=v.turn;
    pointError=Math.max(...[[.1,.2],[.5,.5],[.86,.77]].map(([u,vv])=>{
      const x=u*v.width,y=vv*v.height,p=viewport.clientPoint(x,y),q=viewport.point(p.x,p.y);
      return Math.hypot(x-q.x,y-q.y);
    }));
  }
  const directions=(document.body?.innerText??'').split(/\n/).filter(t=>t.length>6&&
    /点击|长按|拖动|按住|滑动|松开|轻触|双击|操作说明|使用说明|玩法说明|tap to|press and hold|swipe to/i.test(t)).slice(0,5).map(t=>t.slice(0,70));
  return {width:innerWidth,height:innerHeight,turn,pointError,buttons,surfaces,webFaces,directions,gestures,art,
    fault:document.querySelector('canvas[data-frame-error]')?.dataset.frameError??null,
    painted:!!document.body&&(!!surfaces.length||!!buttons.length||!!document.body.innerText.trim()||!!document.querySelector('svg,img'))};
}
