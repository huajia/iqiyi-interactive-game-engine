import {createPlaySession} from './play-session.mjs';
import {createMotionPreference} from './motion-preference.mjs';
import {SceneScope} from './scene-scope.mjs';
import {bindDualControls,controlLayout} from './dual-controls.mjs';
import {createFeedbackTrack} from './feedback-track.mjs';
import {createImpactNumbers} from './impact-numbers.mjs';
import {phoneTargets,phoneHit,drawPhoneUI,createPhoneArt} from './phone-ui.mjs';

// One vocabulary for native scenes and for scenes ticked by a vendor engine.
// State listeners and simulation timers expire together on every transition.
export function createGame({nodes={},initial,states,canvas,ctx,viewport,controls,external=false,ui={},
  insets=()=>({}),audio,cache,draw,update,session:options={}}){
  const life=new SceneScope(),fx=createFeedbackTrack(),listeners=new Map(),timers=new Set();
  if(ctx&&!canvas)canvas=ctx.canvas;
  if(canvas?.dataset)delete canvas.dataset.frameError;
  const dual=controls===true;
  controls??=!!ctx&&!external;
  const automatic=!!ctx&&controls&&ui!==false;
  const impacts=createImpactNumbers(),art=automatic?createPhoneArt():null;
  if(art)life.own(art.dispose);
  const stage=viewport??canvas?.closest?.('[data-display-turn]')?.displayViewport;
  const win=canvas?.ownerDocument?.defaultView;
  const motion=createMotionPreference(win??{}, {followSystem:true});
  let targets=[],shown=null;
  const active=()=>state?.hud??{};
  function refresh(){
    if(!automatic||!layout||!state)return;
    const h=active();
    targets=phoneTargets(layout,paused?{pause:'play'}:{
      move:h.move??(dual&&!!state.update),primary:h.primary??!!state.on?.primary,
      secondary:h.secondary??!!state.on?.secondary,pause:h.pause??true,
      buttons:typeof h.buttons==='function'?h.buttons(api):h.buttons});
  }
  function paint(alpha,detail){
    const value=draw?.(api,alpha,detail);
    if(!automatic)return value;
    const h=active();
    if(typeof h.buttons==='function')refresh();
    const controls=api.move;
    const pointer=!paused&&!controls.actions.length&&Math.hypot(controls.x,controls.y)<.1&&idle>=(state.hintAfter??4);
    const hint=pointer&&(typeof h.hint==='function'?h.hint(api):h.hint??(state.on?.primary?{target:'primary',kind:'tap'}:null));
    const focus=hint&&targets.find(t=>t.id===hint.target&&!t.disabled);
    shown=hint&&(!hint.target||focus)?{x:focus?.x,y:focus?.y,...hint}:null;
    ctx.save();
    ctx.setTransform(canvas.width/layout.width,0,0,canvas.height/layout.height,0,0);
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    const avoid=targets.map(t=>({x:t.x-t.w/2,y:t.y-t.h/2,width:t.w,height:t.h}));
    if(layout.reserved)avoid.push(layout.reserved);
    if(ui.avoid)avoid.push(...ui.avoid(api));
    impacts.draw(ctx,api.ms,{width:layout.width,height:layout.height,avoid,reduced:motion.reduced,colors:ui.colors});
    drawPhoneUI(ctx,targets,{art,palette:ui.palette,paintIcon:ui.paintIcon,input:controls,gesture:shown,ms:(idle-(state.hintAfter??4))*1000,reduced:motion.reduced});
    ctx.restore();
    return value;
  }
  let state,id,scope,session,input,layout,epoch=0,time=0,idle=0,closed=false,paused=false,transition=false;
  const trace=[],axis={x:0,y:0,actions:[]};
  if(external&&(audio||options.surface))throw Error('Use the external engine owner for sound and resolution');
  function node(name){
    if(!Object.hasOwn(nodes,name)||nodes[name]==null)throw Error('Missing node '+name);
    return nodes[name];
  }
  function invalidate(){session?.invalidate();}
  function resize(){
    if(!canvas)return;
    const v=stage?.view()??{width:canvas.clientWidth,height:canvas.clientHeight};
    if(!v.width||!v.height)return;
    layout=controls?controlLayout(v,insets()):v;
    epoch++;input?.cancel();refresh();invalidate();
  }
  function status(){
    if(!canvas?.dataset)return;
    canvas.dataset.scene=id;canvas.dataset.paused=String(paused);
  }
  function go(next,payload){
    if(closed)return;
    if(!states||!Object.hasOwn(states,next)||!states[next])throw Error('Missing state '+next);
    if(transition)throw Error('Use after(0, ...) for transitions during enter or exit');
    transition=true;
    try{
      try{state?.exit?.(api);}finally{scope?.dispose();timers.clear();listeners.clear();}
      scope=new SceneScope();id=next;state=states[next];idle=0;
      trace.push({id,time});if(trace.length>24)trace.shift();
      status();state.enter?.(api,payload);refresh();invalidate();
    }finally{transition=false;}
  }
  function on(name,fn){
    const set=listeners.get(name)??new Set();listeners.set(name,set);set.add(fn);
    return ()=>set.delete(fn);
  }
  function emit(name,payload){
    if(closed||paused)return false;
    const owner=scope,handler=state.on&&Object.hasOwn(state.on,name)?state.on[name]:null;
    const entries=[...(listeners.get(name)??[])];
    handler?.(api,payload);
    for(const fn of entries)if(owner===scope&&!closed&&listeners.get(name)?.has(fn))fn(api,payload);
    if(handler||entries.length)invalidate();
    return !!handler||!!entries.length;
  }
  function after(seconds,fn){
    if(!Number.isFinite(seconds)||seconds<0||typeof fn!=='function')throw Error('Invalid scene timer');
    const t={at:time+seconds,fn};timers.add(t);
    return ()=>timers.delete(t);
  }
  function tick(dt){
    if(closed||paused)return;
    if(!Number.isFinite(dt)||dt<0)throw Error('Expected elapsed seconds');
    time+=dt;idle+=dt;
    const owner=scope;
    if(timers.size)for(const t of [...timers]){
      if(owner!==scope||closed||paused)return;
      if(t.at<=time&&timers.delete(t))t.fn(api);
    }
    if(owner!==scope||closed||paused)return;
    update?.(api,dt);
    if(owner===scope&&!closed&&!paused)state.update?.(api,dt);
  }
  function pausedChanged(flag){paused=flag;axis.x=axis.y=0;epoch++;input?.cancel();refresh();status();options.onPause?.(flag);}
  function dispose(){
    if(closed)return;closed=true;
    timers.clear();listeners.clear();fx.clear();impacts.clear();
    try{scope?.dispose();}finally{life.dispose();}
  }
  const api={node,on,emit,go,after,fx,impacts,invalidate,dispose,progress(){idle=0;},
    get signal(){return scope.signal;},own:fn=>scope.own(fn),
    get state(){return id;},get layout(){return layout;},get session(){return session;},
    get move(){return input?.read()??axis;},
    moveTo(x,y){
      if(!external||input)throw Error('Use native controls');
      if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Invalid movement');
      if(!closed&&!paused){const d=Math.max(1,Math.hypot(x,y));axis.x=x/d;axis.y=y/d;}
    },
    get ms(){return time*1000;},get paused(){return paused;},
    get cue(){return !!state.focus&&idle>=(state.hintAfter??4)?node(state.focus):null;},
    pause(flag=true){if(!closed){if(session)session.pause(flag);else pausedChanged(!!flag);}},
    step(dt){if(!external)throw Error('Session already owns the clock');tick(dt);},
    snapshot:()=>({state:id,paused,ms:time*1000,focus:state.focus??null,trace:trace.map(s=>({...s})),session:session?.snapshot()})
  };
  try{
    resize();
    if(win)life.listen(win,'resize',resize);
    if(automatic){
      const read=()=>({art:art.snapshot(),width:layout.width,height:layout.height,targets:targets.map(t=>({...t})),gesture:shown?.kind??null});
      canvas.phoneControls=read;
      life.own(()=>{if(canvas.phoneControls===read)delete canvas.phoneControls;});
    }
    if(controls){
      if(!canvas||!layout)throw Error('Visible canvas required for dual controls');
      input=bindDualControls(canvas,{layout:()=>layout,point:stage?.point??((x,y)=>{
        const r=canvas.getBoundingClientRect();return {x:(x-r.left)*layout.width/r.width,y:(y-r.top)*layout.height/r.height};
      }),epoch:()=>epoch,
        ...(automatic?{
          choose(p,l){
            const role=phoneHit(targets,p);
            if(role!==null)return role;
            if(paused)return null;
            if(p.x<l.width*.45&&targets.some(t=>t.id==='move'))return 'move';
            return state.on?.swipe?'swipe':null;
          },
          validRelease:(q,p)=>layout.allowed(p)&&(q.role==='swipe'||phoneHit(targets,p)===q.role),
          onChange:invalidate
        }:{}),onAction(action){
        if(action.role==='pause')api.pause(!paused);
        else emit(action.role,action);
      }});
      life.own(input.dispose);
    }
    if(!external){
      session=createPlaySession({audio,pipeline:cache?.pipeline,step:{hz:60},document:canvas?.ownerDocument,
        surface:ctx?{ctx,view:()=>layout}:undefined,...options,
        onError(phase,error){
          if(canvas?.dataset)canvas.dataset.frameError=phase;
          if(options.onError)options.onError(phase,error);
          else globalThis.console?.error?.(phase,error);
        },
        update:tick,draw:(now,alpha,detail)=>paint(alpha,detail),onPause:pausedChanged});
      life.own(()=>session.dispose());
    }
    go(initial);session?.start();
  }catch(e){dispose();throw e;}
  return api;
}
