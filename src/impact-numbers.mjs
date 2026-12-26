// Snapshot of actual rule changes. Never edits HP, storage or rewards.
const defaults={damage:'#fff3d2',critical:'#ffcc40',loss:'#ff7366',heal:'#78ffc0',gain:'#80ebff'};
export function createImpactNumbers({capacity=18,mergeMs=320,duration=870}={}){
  if(!Number.isInteger(capacity)||capacity<1||capacity>128||![duration,mergeMs].every(Number.isFinite)||duration<=0||mergeMs<0)throw Error('Invalid limits');
  let last=-Infinity;
  const rows=[],ids=new Set();
  function advance(at){
    if(!Number.isFinite(at)||at<last)throw Error('Reset before rewinding');
    last=at;
    for(let i=rows.length-1;i>=0;i--)if(at-rows[i].at>=duration)rows.splice(i,1);
  }
  function record({id,target,group,kind='damage',at,before,after,x,y,direction=1,label='',unit=''}){
    if(id==null||target==null||group==null||!Object.hasOwn(defaults,kind)||
      ![before,after,x,y,direction].every(Number.isFinite))throw Error('Missing change or owner');
    if(ids.has(id))return false;
    const amount=['heal','gain'].includes(kind)?after-before:before-after;
    if(amount<0||!Number.isFinite(amount))throw Error('Change has wrong sign');
    advance(at);ids.add(id);if(ids.size>capacity*8)ids.delete(ids.values().next().value);
    if(!amount)return false;
    const prev=rows.find(r=>r.target===target&&r.group===group&&r.kind===kind&&r.label===label&&r.unit===unit&&at-r.at<mergeMs);
    if(prev){prev.amount+=amount;prev.at=at;prev.count++;return true;}
    if(rows.length===capacity)rows.shift();
    rows.push({target,group,kind,at,amount,x,y,direction:Math.sign(direction),label,unit,count:1});
    return true;
  }
  function sample(now,{width,height,avoid=[],reduced=false,measure}){
    if(![width,height].every(n=>Number.isFinite(n)&&n>=48))throw Error('Invalid viewport');
    advance(now);
    const boxes=avoid.slice(),out=[];
    for(let i=rows.length-1;i>=0;i--){
      const r=rows[i],age=now-r.at,t=age/duration;
      const overshoot=age<55?age/55*.33:age<130?.33-(age-55)/75*.42:age<210?-.09*(210-age)/80:0;
      const scale=reduced?1:1+overshoot*(r.count>1?.5:1);
      const size=Math.min(38,Math.max(18,Math.min(width,height)*.09),17+4*Math.log2(1+r.amount))*scale;
      const text=r.label+(['heal','gain'].includes(r.kind)?'+':'−')+Number(r.amount.toFixed(2))+r.unit+(r.count>1?' · '+r.count+'连':'');
      const w=Math.min(width-8,(measure?.(text,size)??text.length*size*.84)+8),h=size*1.25+4;
      const anchorX=r.x+(reduced?0:r.direction*(8+43*t)),anchorY=r.y-(reduced?0:86*t-58*t*t);
      const x=Math.max(w/2+4,Math.min(width-w/2-4,anchorX));
      for(const offset of [0,-1,1,-2,2,-3,3]){
        const y=Math.max(h/2+4,Math.min(height-h/2-4,anchorY+offset*(h+4)));
        const left=x-w/2,top=y-h/2;
        if(top<0||top+h>height||boxes.some(b=>left<b.x+b.width&&left+w>b.x&&top<b.y+b.height&&top+h>b.y))continue;
        boxes.push({x:left,y:top,width:w,height:h});
        out.push({...r,text,x,y,w,h,size,alpha:Math.min(1,(1-t)*4)});break;
      }
    }
    return out;
  }
  function draw(ctx,now,options){
    if(!rows.length)return [];
    ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
    const font=size=>'900 '+size+'px system-ui,sans-serif';
    const output=sample(now,{...options,measure(text,size){ctx.font=font(size);return ctx.measureText(text).width;}});
    for(const r of output){
      ctx.font=font(r.size);ctx.globalAlpha=r.alpha;ctx.lineWidth=4;ctx.strokeStyle='#152139';
      ctx.fillStyle=options.colors?.[r.kind]??defaults[r.kind];
      ctx.strokeText(r.text,r.x,r.y,r.w-8);ctx.fillText(r.text,r.x,r.y,r.w-8);
    }
    ctx.restore();return output;
  }
  return {record,sample,draw,clear(){rows.length=0;ids.clear();last=-Infinity;}};
}
