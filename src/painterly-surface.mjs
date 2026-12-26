// Original material study: geometry lighting, stable world-space dabs and
// world-state sampling. This is not a screen-space paint filter or a Three port.
export function painterlySurfaceShaders({ derivatives = false, vertexTextures = true } = {}) {
  return {
    vertex: `
attribute vec3 position; attribute vec3 normal; attribute vec3 color;
attribute float wind; attribute float kind; attribute float seed;
uniform vec3 camera; uniform vec3 right; uniform vec3 up; uniform vec3 forward;
uniform vec2 lens; uniform float time; uniform sampler2D surfaceState; uniform vec4 stateWindow;
varying vec3 pigment; varying vec3 anchor; varying vec3 facing;
varying vec3 character; varying float distanceToEye;
vec4 stateAt(vec2 world){
 ${vertexTextures ? `
 vec2 uv=(world-stateWindow.xy)/stateWindow.zw;
 float inside=step(0.,uv.x)*step(0.,uv.y)*step(uv.x,.9999)*step(uv.y,.9999);
 return texture2D(surfaceState,clamp(uv,0.,1.))*inside;
 ` : 'return vec4(0.);'}
}
void main(){
 vec3 p=position;vec4 state=stateAt(position.xz);
 float vegetation=1.-step(2.5,kind);
 float growth=1.+state.a*.45;
 float alive=1.-state.r*.86;
 p.y+=wind*(growth*alive-1.)*vegetation;
 p.x+=sin(time*1.6+position.x*.25+position.z*.13+seed*4.)*wind*.3*alive;
 p.z+=cos(time*1.2+position.z*.21+seed*3.)*wind*.18*alive;
 vec3 q=p-camera;float d=dot(q,forward);
 gl_Position=vec4(dot(q,right)/lens.x,dot(q,up)/lens.y,1.000667*d-.200067,d);
 pigment=color;anchor=position;facing=normal;character=vec3(kind,seed,wind);distanceToEye=d;
}`,
    fragment: `${derivatives ? '#extension GL_OES_standard_derivatives : enable\n' : ''}
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D surfaceState;uniform vec4 stateWindow;uniform vec3 camera;
uniform vec4 lamps[4];uniform vec3 lampColors[4];
varying vec3 pigment;varying vec3 anchor;varying vec3 facing;
varying vec3 character;varying float distanceToEye;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float field(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
vec4 stateAt(vec2 world){vec2 uv=(world-stateWindow.xy)/stateWindow.zw;float inside=step(0.,uv.x)*step(0.,uv.y)*step(uv.x,.9999)*step(uv.y,.9999);return texture2D(surfaceState,clamp(uv,0.,1.))*inside;}
float dab(vec2 p,vec2 scale,float aa){
 vec2 q=p/scale;float row=floor(q.y);q.x+=hash(vec2(row,4.))*1.8;
 vec2 cell=floor(q),f=fract(q)-.5;
 float length=.29+.18*hash(cell+7.);
 float taper=1.-.55*smoothstep(0.,length,abs(f.x));
 float rim=abs(f.y)/max(.08,taper*.38);
 float cover=(1.-smoothstep(length-aa,length+aa,abs(f.x)))*(1.-smoothstep(.72-aa,1.+aa,rim));
 float bristle=.82+.18*sin((f.y+hash(cell))*39.);
 return cover*bristle*(hash(cell+13.)-.5);
}
void main(){
 float type=character.x;vec3 n=normalize(facing);
 if(type>.5&&type<1.5&&!gl_FrontFacing)n=-n;
 vec3 sun=normalize(vec3(-.48,.82,.25));float facingSun=max(0.,dot(n,sun));
 float sky=.52+.48*max(0.,n.y);
 vec3 lit=pigment*(vec3(.40,.52,.52)*sky+vec3(1.03,.88,.57)*facingSun);
 vec3 normalWeight=abs(n);vec2 plane=normalWeight.y>.55?anchor.xz:normalWeight.x>normalWeight.z?anchor.zy:anchor.xy;
 float broad=field(plane*.18),drift=field(plane*.7+3.);
 vec2 brush=mat2(.86,-.5,.5,.86)*plane+vec2(drift*.3,broad*.35);
 float aa=${derivatives ? 'clamp(length(fwidth(brush))*.7,.008,.2)' : 'clamp(distanceToEye*.0007,.008,.2)'};
 float marks=dab(brush,vec2(.65,.21),aa)+.5*dab(brush+3.17,vec2(.23,.09),aa);
 float detail=1.-smoothstep(55.,140.,distanceToEye);
 lit*=.94+.12*broad+marks*.30*detail;
 lit+=vec3(.04,.025,-.025)*marks*detail;
 vec4 state=stateAt(anchor.xz);
 if(type<2.5){
   lit=mix(lit,vec3(.12,.095,.075)*( .8+.4*field(plane*1.4)),state.r*.94);
   lit=mix(lit,vec3(.70,.85,.88)*( .8+.18*facingSun),state.g*.88);
   lit+=vec3(.8,.16,.025)*state.b*.22*(1.-state.g);
 }
 if(type>.5&&type<1.5){
   float trans=pow(max(dot(normalize(camera-anchor),-sun),0.),2.);
   lit+=pigment*.18*(1.-state.r);
   lit+=pigment*vec3(.63,.63,.21)*trans*.3*(1.-state.r);
 }
 for(int i=0;i<4;i++){float d=distance(anchor,lamps[i].xyz)/max(.01,lamps[i].w);float glow=(1.-smoothstep(.05,1.,d))/(1.+d*d*7.);lit+=lampColors[i]*glow*.42;}
 if(type>3.5)lit=pigment*(1.2+max(0.,character.z)*.3);
 vec3 haze=mix(vec3(.64,.74,.70),vec3(.85,.80,.64),pow(max(dot(normalize(anchor-camera),sun),0.),4.));
 lit=mix(lit,haze,smoothstep(38.,140.,distanceToEye)*.8);
 gl_FragColor=vec4(clamp(lit,0.,1.),1.);
}`,
  };
}
