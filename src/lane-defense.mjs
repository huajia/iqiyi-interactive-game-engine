// Fixed-route defense simulation. No renderer, timers, storage or private loop.
const positive=n=>Number.isFinite(n)&&n>0;
const whole=n=>Number.isSafeInteger(n)&&n>=0;
export class LaneDefense {
  constructor({path,lives=10,step=.05,maxEnemies=128}={}) {
    if(!Array.isArray(path)||path.length<2||path.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n)))||!whole(lives)||lives<1||!positive(step)||step<.01||step>1||!whole(maxEnemies)||maxEnemies<1)throw Error('Invalid defense configuration');
    this.path=path.map(p=>[...p]);this.lengths=path.slice(1).map((p,i)=>Math.hypot(p[0]-path[i][0],p[1]-path[i][1]));
    if(this.lengths.some(n=>n===0))throw Error('Repeated route point');
    this.length=this.lengths.reduce((n,v)=>n+v,0);this.initialLives=lives;this.lives=lives;this.step=step;this.maxEnemies=maxEnemies;
    this.enemies=[];this.towers=new Map();this.pending=null;this.events=[];this.serial=0;this.kills=0;this.wave=0;this.credit=0;
  }
  position(distance) {
    let left=distance;for(let i=0;i<this.lengths.length;i++){if(left<=this.lengths[i]||i===this.lengths.length-1){const t=Math.min(1,left/this.lengths[i]);return {x:this.path[i][0]+(this.path[i+1][0]-this.path[i][0])*t,z:this.path[i][1]+(this.path[i+1][1]-this.path[i][1])*t};}left-=this.lengths[i];}
  }
  setTowers(towers) {
    if(!Array.isArray(towers)||new Set(towers.map(t=>t.id)).size!==towers.length||towers.some(t=>typeof t.id!=='string'||!t.id||![t.x,t.z].every(Number.isFinite)||![t.range,t.damage,t.interval].every(positive)||!['first','nearest','strongest','weakest'].includes(t.targeting??'first')))throw Error('Invalid towers');
    this.towers=new Map(towers.map(t=>[t.id,{...t,cooldown:this.towers.get(t.id)?.cooldown??0}]));
  }
  startWave({count,hp,speed,interval=1,reward=1,damage=1}={}) {
    if(this.pending||this.enemies.length||this.lives<=0)return false;
    if(!whole(count)||count<1||count>10000||![hp,speed,interval].every(positive)||!whole(reward)||!whole(damage)||damage<1)throw Error('Invalid wave');
    this.pending={count,hp,speed,interval,reward,damage,timer:0};this.wave++;this.emit('wave-start',{wave:this.wave});return true;
  }
  advance(seconds,{paused=false}={}) {
    if(!Number.isFinite(seconds)||seconds<0||seconds>1)throw Error('Defense delta must be 0..1 seconds');
    if(paused||this.lives<=0)return;
    this.credit+=seconds;
    while(this.credit+1e-9>=this.step&&this.lives>0){this.credit-=this.step;this.tick(this.step);}
  }
  tick(dt) {
    const pending=this.pending;
    if(pending){pending.timer-=dt;while(pending.count>0&&pending.timer<=0&&this.enemies.length<this.maxEnemies){
      this.enemies.push({id:++this.serial,hp:pending.hp,maxHp:pending.hp,speed:pending.speed,reward:pending.reward,damage:pending.damage,distance:0});
      pending.count--;pending.timer+=pending.interval;
    }}
    for(const enemy of this.enemies)enemy.distance+=enemy.speed*dt;
    for(const tower of [...this.towers.values()].sort((a,b)=>a.id.localeCompare(b.id))){
      tower.cooldown=Math.max(0,tower.cooldown-dt);if(tower.cooldown>1e-9)continue;
      const distance=e=>Math.hypot(this.position(e.distance).x-tower.x,this.position(e.distance).z-tower.z);
      const order=(a,b)=>tower.targeting==='nearest'?distance(a)-distance(b):tower.targeting==='strongest'?b.hp-a.hp:tower.targeting==='weakest'?a.hp-b.hp:b.distance-a.distance;
      const targets=this.enemies.filter(e=>e.hp>0&&e.distance<this.length&&distance(e)<=tower.range).sort((a,b)=>order(a,b)||a.id-b.id);
      const target=targets[0];if(!target)continue;
      target.hp-=tower.damage;tower.cooldown=tower.interval;
      this.emit('shot',{towerId:tower.id,enemyId:target.id,position:this.position(target.distance)});
      if(target.hp<=0){this.kills++;this.emit('reward',{enemyId:target.id,amount:target.reward});}
    }
    for(const enemy of this.enemies)if(enemy.hp>0&&enemy.distance>=this.length){this.lives=Math.max(0,this.lives-enemy.damage);this.emit('leak',{enemyId:enemy.id,lives:this.lives});}
    this.enemies=this.enemies.filter(e=>e.hp>0&&e.distance<this.length);
    if(this.pending?.count===0&&!this.enemies.length){this.pending=null;this.emit('wave-complete',{wave:this.wave});}
    if(this.lives===0){this.pending=null;this.enemies=[];this.emit('defeat',{wave:this.wave});}
  }
  emit(type,data) { this.events.push({type,...data}); }
  drainEvents() { const out=this.events;this.events=[];return out; }
  snapshot() { return {lives:this.lives,wave:this.wave,kills:this.kills,active:!!this.pending,enemies:this.enemies.map(e=>({...e,...this.position(e.distance)})),towers:[...this.towers.values()].map(t=>({...t}))}; }
  serialize() { return {schema:1,signature:JSON.stringify([this.path,this.initialLives,this.step,this.maxEnemies]),lives:this.lives,wave:this.wave,kills:this.kills,serial:this.serial,credit:Math.max(0,this.credit),pending:this.pending?{...this.pending}:null,enemies:this.enemies.map(e=>({...e})),towers:[...this.towers.values()].map(t=>({...t})),events:this.events.map(e=>({...e}))}; }
  restore(data) {
    const next=new LaneDefense({path:this.path,lives:this.initialLives,step:this.step,maxEnemies:this.maxEnemies});
    if(data?.schema!==1||data.signature!==next.serialize().signature||![data.lives,data.wave,data.kills,data.serial].every(whole)||data.lives>this.initialLives||data.kills>data.serial||!Number.isFinite(data.credit)||data.credit<0||data.credit>=this.step+1e-8||!Array.isArray(data.enemies)||data.enemies.length>this.maxEnemies||!Array.isArray(data.events)||data.events.length>10000)throw Error('Invalid defense save');
    next.setTowers(data.towers);for(const tower of data.towers){if(!Number.isFinite(tower.cooldown)||tower.cooldown<0||tower.cooldown>tower.interval)throw Error('Invalid saved cooldown');next.towers.get(tower.id).cooldown=tower.cooldown;}
    const ids=new Set();for(const e of data.enemies){if(!whole(e.id)||!e.id||e.id>data.serial||ids.has(e.id)||![e.hp,e.maxHp,e.speed].every(positive)||e.hp>e.maxHp||!whole(e.reward)||!whole(e.damage)||e.damage<1||!Number.isFinite(e.distance)||e.distance<0||e.distance>=this.length)throw Error('Invalid saved enemy');ids.add(e.id);next.enemies.push({...e});}
    if(data.pending){const p=data.pending;if(!whole(p.count)||p.count>10000||![p.hp,p.speed,p.interval].every(positive)||!whole(p.reward)||!whole(p.damage)||p.damage<1||!Number.isFinite(p.timer)||p.timer>p.interval)throw Error('Invalid saved wave');next.pending={...p};}
    if(!data.lives&&(data.pending||data.enemies.length))throw Error('Defeated save contains active wave');
    for(const e of data.events)if(!['wave-start','shot','reward','leak','wave-complete','defeat'].includes(e.type)||e.type==='reward'&&(!whole(e.amount)||!whole(e.enemyId)||e.enemyId>data.serial)||e.type==='shot'&&(!e.position||![e.position.x,e.position.z].every(Number.isFinite)))throw Error('Invalid saved event');
    Object.assign(next,{lives:data.lives,wave:data.wave,kills:data.kills,serial:data.serial,credit:data.credit,events:data.events.map(e=>({...e}))});Object.assign(this,next);return this;
  }
}
