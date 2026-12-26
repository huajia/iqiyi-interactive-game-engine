// Forward action once, ease into a held pose, then rest before a new action.
export function spritePerformance(seconds,count,fps,{rest=2.4}={}){
 if(!Number.isFinite(seconds)||!Number.isInteger(count)||count<1||!Number.isFinite(fps)||fps<=0||!Number.isFinite(rest)||rest<0)throw new TypeError('Invalid sprite timing');
 const motion=count/fps,period=motion+rest,t=Math.max(0,seconds)%period;
 const phase=Math.min(1,t/motion),progress=1-Math.pow(1-phase,1.65);
 return{frame:Math.min(count-1,Math.floor(progress*count)),moving:t<motion,rest:Math.max(0,t-motion)};
}
