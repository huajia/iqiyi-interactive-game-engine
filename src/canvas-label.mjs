// Measure and fit inside an explicit content box; never stretch glyphs or let
// a long label draw into its neighbour. Caller can inspect the returned layout.
export function drawCanvasLabel(ctx,text,{x,y,width,height,fontSize=16,minFontSize=11,weight=800,align='left',color='#305342',maxLines=1}={}){
 if(!ctx||![x,y,width,height,fontSize,minFontSize].every(Number.isFinite)||width<=0||height<=0||fontSize<minFontSize||minFontSize<=0||![1,2,3].includes(maxLines))throw Error('Invalid canvas label box');
 const value=String(text);let size=Math.min(fontSize,height/1.2),lines=[],truncated=false;
 const measure=value=>ctx.measureText(value).width;
 const split=()=>{const out=[];let line='';for(const character of value){if(character==='\n'){out.push(line);line='';continue;}if(line&&measure(line+character)>width){out.push(line);line=character;}else line+=character;}out.push(line);return out;};
 for(;;){ctx.font=weight+' '+size+'px system-ui';lines=split();if(lines.length<=maxLines&&lines.length*size*1.2<=height&&lines.every(line=>measure(line)<=width))break;if(size<=minFontSize)break;size=Math.max(minFontSize,size-1);}
 if(lines.length>maxLines||lines.length*size*1.2>height||lines.some(line=>measure(line)>width)){truncated=true;lines=lines.slice(0,Math.min(maxLines,Math.max(1,Math.floor(height/(size*1.2)))));let last=lines.pop()??'';while(last&&measure(last+'…')>width)last=last.slice(0,-1);lines.push(last+'…');}
 ctx.save();ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();ctx.font=weight+' '+size+'px system-ui';ctx.textBaseline='middle';const center=align==='center';ctx.textAlign=center?'center':'left';ctx.fillStyle=color;const top=y+(height-lines.length*size*1.2)/2;for(const [i,line]of lines.entries())ctx.fillText(line,center?x+width/2:x,top+(i+.5)*size*1.2);const measuredWidth=Math.max(0,...lines.map(line=>measure(line)));ctx.restore();
 return {text:value,lines,fontSize:size,truncated,x,y,width,height,measuredWidth};
}
