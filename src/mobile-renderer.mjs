import {FramePressure} from './frame-pressure.mjs';
import {FrameMonitor} from './frame-monitor.mjs';
import {AdaptiveQuality} from './adaptive-quality.mjs';
import {createRenderBudget} from './render-budget.mjs';
import {observePhaser} from './phaser-adapter.mjs';

const bound=new WeakSet();
function watch3D(kind,app,{pipeline,quality=new AdaptiveQuality(),fps=60,view,onDetail,
  now=()=>performance.now(),active=()=>true,document:doc=globalThis.document,...limits}){
  if(!Number.isFinite(fps)||fps<=0||bound.has(app))throw Error('Invalid or duplicate frame observer');
  const pc=kind==='playcanvas',laya=kind==='layaair';
  const canvas=laya?app.Browser?.mainCanvas?.source:pc?app.graphicsDevice.canvas:app.getRenderingCanvas();
  if(!canvas||pc&&(!app.on||!app.off||!app.graphicsDevice.setResolution)||
    laya&&(!app.stage?.addComponent||!app.Component||!app.Config3D||app.Config3D.customResolution)||
    !laya&&!pc&&(!app.onBeginFrameObservable||!app.onEndFrameObservable||!app.setHardwareScalingLevel))
    throw Error('Missing renderer or frame events');
  const originalRatio=laya?app.Config3D.pixelRatio:null;
  const viewport=view??(laya?()=>({width:canvas.width,height:canvas.height,dpr:1}):
    ()=>({width:canvas.clientWidth,height:canvas.clientHeight}));
  const monitor=new FrameMonitor({quality});
  let closed=false,start=null,updated=null,lastLevel=-1,hidden=!!doc?.hidden;
  const pressure=new FramePressure(()=>sync());
  function sync(){pipeline?.setBackgroundPaused(hidden||pressure.busy);}
  let dimensions;
  const budget=createRenderBudget({...limits,view:()=>dimensions,resize(size){
    if(laya)app.Config3D.pixelRatio=size.ratio;
    else if(pc)app.graphicsDevice.setResolution(size.pixelWidth,size.pixelHeight);
    else app.setHardwareScalingLevel(1/size.ratio);
    onDetail?.(size);
  }});
  function reset(){updated=start=null;monitor.reset();pressure.sample(0,{idle:true});sync();}
  function visibility(){hidden=doc.hidden;reset();}
  function begin(){
    if(closed)return;
    if(hidden||!active()||pc&&app.xr?.active||laya&&!app.stage.renderingEnabled){if(start!==null||monitor.previous!==null)reset();return;}
    const v=dimensions=viewport();
    if(!(v?.width>0&&v.height>0))return reset();
    start=now();updated=null;budget.apply(quality);lastLevel=quality.level;
  }
  function split(){if(start!==null)updated=now();}
  function end(){
    if(closed||start===null)return;
    const end=now();
    monitor.record({start,updated:updated??start,beforeDraw:updated??start,end,active:true,fps});
    pressure.sample(end-start,{fps});start=null;
  }
  const off=[];
  try{
    if(laya){
      const probe=app.stage.addComponent(class FrameProbe extends app.Component{
        onUpdate(){begin();}
        onPreRender(){split();}
        onPostRender(){end();}
      });
      off.push(()=>{app.Config3D.pixelRatio=originalRatio;if(!probe.destroyed)probe.destroy();});
    }else if(pc){
      // Set the application to fixed resolution before attaching. The device
      // accepts physical pixels, independent of the CSS interaction viewport.
      for(const [name,fn] of Object.entries({frameupdate:begin,framerender:split,postrender:end,
        frameend:()=>{if(start!==null)reset();},destroy:dispose})){
        app.on(name,fn);off.push(()=>app.off(name,fn));
      }
    }else{
      for(const [event,fn] of [[app.onBeginFrameObservable,begin],[app.onEndFrameObservable,end],[app.onDisposeObservable,dispose]]){
        if(!event)continue;
        const handle=event.add(fn);off.push(()=>event.remove(handle));
      }
    }
    doc?.addEventListener('visibilitychange',visibility);
    bound.add(app);sync();
  }catch(e){dispose();throw e;}
  function dispose(){
    if(closed)return;closed=true;bound.delete(app);
    doc?.removeEventListener('visibilitychange',visibility);
    for(const clean of off.reverse())clean();
    pressure.onChange=null;pipeline?.setBackgroundPaused(false);
  }
  return {dispose,quality,monitor,pressure,snapshot:()=>({kind,closed,appliedLevel:lastLevel,
    frames:monitor.snapshot(),pressure:pressure.snapshot(),surface:budget.snapshot()})};
}

// Vendor input, renderer and RAF stay owned by their engine. Do not install
// this and a second scheduling owner for the same canvas.
export function mobileRendererPlugin(kind,instance,options={}){
  if(!instance||!['babylon','playcanvas','phaser','layaair'].includes(kind))throw Error('Unknown renderer');
  let observer;
  return {id:'mobile-'+kind,apiVersion:1,provides:['mobileRenderer'],
    install(_context,scope){
      observer=kind==='phaser'?observePhaser(instance,options):watch3D(kind,instance,options);
      scope.own(observer.dispose);
    },
    register(registry){registry.provide(this.id,'mobileRenderer',observer);}
  };
}

// The selected factory is a local build dependency. A cancelled or failed
// installation never leaves a second game loop or owned scene running.
export async function loadMobileRenderer(registry,kind,factories,options={}){
  if(!['babylon','playcanvas','phaser','layaair'].includes(kind)||typeof factories[kind]!=='function'||
     registry.closed||registry.get('mobileRenderer'))throw Error('Renderer unavailable');
  options.signal?.throwIfAborted();
  const item=await factories[kind](options.signal);
  let released=false;
  function cleanup(){
    if(released)return;
    released=true;options.signal?.removeEventListener('abort',dispose);
    item?.dispose?.();
  }
  let remove;
  try{
    options.signal?.throwIfAborted();
    const plugin=mobileRendererPlugin(kind,item.instance,options);
    const install=plugin.install;
    plugin.install=(context,scope)=>{scope.own(cleanup);install(context,scope);};
    remove=registry.install(plugin);
  }catch(e){cleanup();throw e;}
  function dispose(){if(!released)remove();}
  options.signal?.addEventListener('abort',dispose,{once:true});
  return {instance:item.instance,observer:registry.get('mobileRenderer'),dispose};
}
