// A small, repeatable route for projects without a browser adapter. No source
// evaluation, scene jumps, network calls or state writes in the route format.
export function journey(spec){
  if(spec?.schema!==1||!Array.isArray(spec.steps)||!spec.steps.length||spec.steps.length>60||
     !['portrait','landscape'].includes(spec.orientation))throw Error('Invalid QA journey');
  const point=value=>Array.isArray(value)&&value.length===2&&value.every(x=>Number.isFinite(x)&&x>=0&&x<=1);
  function validate(expect){
    if(!expect?.selector||typeof expect.selector!=='string'||expect.selector.length>256||
       expect.attribute!==undefined&&(!/^data-[a-z0-9-]+$/.test(expect.attribute)||typeof expect.equals!=='string'))
      throw Error('Expected a visible selector or a data attribute assertion');
  }
  if(spec.ready)validate(spec.ready);
  const names=new Set();
  for(const step of spec.steps){
    if(!step.name||typeof step.name!=='string'||names.has(step.name))throw Error('Unique checkpoint names required');
    names.add(step.name);validate(step.expect);
    if(step.tap!==undefined?!point(step.tap):(!point(step.from)||!point(step.to)))throw Error('Missing normalized touch input');
    if(step.ms!==undefined&&(!Number.isInteger(step.ms)||step.ms<20||step.ms>3000))throw Error('Invalid swipe time');
  }
  async function expectState(page,expect){
    const el=page.locator(expect.selector);
    await el.waitFor({state:'visible',timeout:8000});
    if(expect.attribute)await page.waitForFunction(({selector,attribute,equals})=>
      document.querySelector(selector)?.getAttribute(attribute)===equals,expect,{timeout:8000});
  }
  return {orientation:spec.orientation,ready:spec.ready?async(page,{markStartup})=>{
    await expectState(page,spec.ready);await markStartup('first-playable');
  }:undefined,scenarios:[{name:'首局',async run({page,checkpoint}){
    const {width,height}=page.viewportSize();
    const xy=([x,y])=>({x:Math.round((width-1)*x),y:Math.round((height-1)*y),id:1});
    for(const step of spec.steps){
      try{
        if(step.tap){
          const {x,y}=xy(step.tap);await page.touchscreen.tap(x,y);
        }else{
          const a=xy(step.from),b=xy(step.to),cdp=await page.context().newCDPSession(page);
          const send=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
          try{
            await send('touchStart',a);
            const n=Math.ceil((step.ms??220)/32);
            for(let j=1;j<=n;j++){
              await page.waitForTimeout((step.ms??220)/n);
              await send('touchMove',{id:1,x:a.x+(b.x-a.x)*j/n,y:a.y+(b.y-a.y)*j/n});
            }
            await send('touchEnd');
          }finally{await cdp.detach();}
        }
        await expectState(page,step.expect);
        await checkpoint(step.name);
      }catch(e){
        await checkpoint('失败 · '+step.name);
        throw Error(step.name+' '+e.message);
      }
    }
  }}]};
}
