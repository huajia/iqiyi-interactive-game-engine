// Bounded visual debris and force fields. World units are metres, seconds;
// advance() takes milliseconds. This is not a rigid-body/building fracture engine.
function finite(value, name) { if (!Number.isFinite(value)) throw new TypeError(`Invalid field ${name}`); return value; }
function vector(value) {
  if (!Array.isArray(value) || value.length !== 3 || Array.from(value).some(v => !Number.isFinite(v))) throw new TypeError('Expected finite 3D vector');
  return [...value];
}
function positive(value, name) { if (finite(value, name) <= 0) throw new RangeError(`Invalid field ${name}`); return value; }
export class SpatialFields {
  #bodies = new Map(); #fields = new Map(); #id = 0; #time = 0; #carry = 0; #closed = false;
  #capacity; #maxFields; #step; #maxFrame; #gravity; #maxSpeed; #maxAcceleration; #ground;
  constructor({ capacity = 384, maxFields = 8, stepMs = 1000 / 120, maxFrameMs = 100,
    gravity = -9.8, maxSpeed = 35, maxAcceleration = 70, ground = () => 0 } = {}) {
    if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 65536 || !Number.isSafeInteger(maxFields) || maxFields < 1 || maxFields > 64 || typeof ground !== 'function') throw new TypeError('Invalid spatial field configuration');
    positive(stepMs,'step');positive(maxFrameMs,'frame step');
    if (stepMs > maxFrameMs || maxFrameMs / stepMs > 240) throw new RangeError('Unbounded field substeps');
    this.#capacity=capacity;this.#maxFields=maxFields;this.#step=stepMs;this.#maxFrame=maxFrameMs;
    this.#gravity=finite(gravity,'gravity');this.#maxSpeed=positive(maxSpeed,'speed');this.#maxAcceleration=positive(maxAcceleration,'acceleration');this.#ground=ground;
  }
  #open() { if (this.#closed) throw new Error('Spatial fields disposed'); }
  spawn({ position, velocity = [0,0,0], lifeMs = 5000, drag = .35, radius = .1, bounce = .35, data = null } = {}) {
    this.#open(); const p=vector(position),v=vector(velocity);
    positive(lifeMs,'lifetime');positive(radius,'radius');finite(drag,'drag');finite(bounce,'bounce');
    if(drag<0||bounce<0||bounce>1)throw new RangeError('Invalid debris response');
    if(this.#bodies.size===this.#capacity)return null;
    const id=++this.#id;this.#bodies.set(id,{id,p,v,life:lifeMs,total:lifeMs,drag,radius,bounce,data});return id;
  }
  setField({ id, type, center, radius, strength = 20, lift = 0, inward = 0, durationMs = 3000 } = {}) {
    this.#open();
    if(typeof id!=='string'||!id||!['attractor','vortex'].includes(type))throw new TypeError('Invalid field identity');
    const c=vector(center);positive(radius,'radius');finite(strength,'strength');finite(lift,'lift');finite(inward,'inward');positive(durationMs,'duration');
    if(!this.#fields.has(id)&&this.#fields.size===this.#maxFields)return false;
    this.#fields.set(id,{id,type,center:c,radius,strength,lift,inward,until:this.#time+durationMs});return true;
  }
  removeField(id) { this.#open(); return this.#fields.delete(id); }
  impulse(center, radius, strength) {
    this.#open();const c=vector(center);positive(radius,'impulse radius');finite(strength,'impulse');let affected=0;
    for(const b of this.#bodies.values()){
      const delta=b.p.map((v,i)=>v-c[i]),distance=Math.hypot(...delta);if(distance>=radius)continue;
      const dir=distance>1e-8?delta.map(v=>v/distance):[0,1,0],speed=strength*(1-distance/radius);
      const next=b.v.map((v,i)=>v+dir[i]*speed);if(next.some(v=>!Number.isFinite(v)))throw new RangeError('Debris impulse overflow');
      b.v=next;this.#limit(b.v,this.#maxSpeed);affected++;
    }
    return affected;
  }
  #limit(v, limit) { const length=Math.hypot(...v);if(length>limit)for(let i=0;i<3;i++)v[i]=v[i]/length*limit; }
  advance(ms) {
    this.#open();finite(ms,'elapsed time');if(ms<0)throw new RangeError('Negative field time');
    this.#carry+=Math.min(ms,this.#maxFrame);let steps=0;
    while(this.#carry+1e-9>=this.#step){this.#carry=Math.max(0,this.#carry-this.#step);this.#simulate(this.#step);steps++;}
    return steps;
  }
  #simulate(ms) {
    this.#time+=ms;const dt=ms/1000;
    for(const [id,f] of this.#fields)if(f.until<=this.#time)this.#fields.delete(id);
    for(const [id,b] of this.#bodies){
      b.life-=ms;if(b.life<=0){this.#bodies.delete(id);continue;}
      const force=[0,this.#gravity,0];
      for(const f of this.#fields.values()){
        const dx=b.p[0]-f.center[0],dy=b.p[1]-f.center[1],dz=b.p[2]-f.center[2],distance=f.type==='vortex'?Math.hypot(dx,dz):Math.hypot(dx,dy,dz);
        if(distance>=f.radius)continue;const weight=(1-distance/f.radius)**2,den=Math.max(distance,.25);
        if(f.type==='vortex'){force[0]+=(-dz*f.strength-dx*f.inward)/den*weight;force[1]+=f.lift*weight;force[2]+=(dx*f.strength-dz*f.inward)/den*weight;}
        else{force[0]-=dx/den*f.strength*weight;force[1]-=dy/den*f.strength*weight;force[2]-=dz/den*f.strength*weight;}
      }
      this.#limit(force,this.#maxAcceleration);const decay=Math.exp(-b.drag*dt),v=b.v.map((old,i)=>(old+force[i]*dt)*decay);
      this.#limit(v,this.#maxSpeed);const p=b.p.map((old,i)=>old+v[i]*dt),floor=finite(this.#ground(p[0],p[2]),'ground height')+b.radius;
      if(p[1]<floor){p[1]=floor;if(v[1]<0)v[1]=-v[1]*b.bounce;v[0]*=.94;v[2]*=.94;}
      if(p.some(value=>!Number.isFinite(value))||v.some(value=>!Number.isFinite(value)))throw new RangeError('Nonfinite debris state');
      b.p=p;b.v=v;
    }
  }
  bodies() { this.#open();return [...this.#bodies.values()].map(b=>({id:b.id,position:[...b.p],velocity:[...b.v],life:b.life/b.total,radius:b.radius,data:b.data})); }
  fields() { this.#open();return [...this.#fields.values()].map(f=>({...f,center:[...f.center],remainingMs:Math.max(0,f.until-this.#time)})); }
  snapshot() { return { bodies:this.#bodies.size,fields:this.#fields.size,timeMs:this.#time,pendingMs:this.#carry,capacity:this.#capacity,closed:this.#closed }; }
  clear() { this.#open();this.#bodies.clear();this.#fields.clear();this.#carry=0; }
  dispose() { if(this.#closed)return;this.clear();this.#closed=true; }
}
