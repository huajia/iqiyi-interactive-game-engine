import {validateDungeon,findDungeonPath,dungeonFingerprint} from './dungeon-layout.mjs';
// Rules only. Navigation, drawing, animation and persistence belong to the caller.
export class DungeonRun{
  #layout;#identity;#position;#hasKey=false;#doorOpen=false;#escaped=false;#opened=new Set();#closed=false;#revision=0;
  constructor(layout){const verdict=validateDungeon(layout);if(!verdict.passed)throw new TypeError(verdict.issues.join('; '));
    this.#layout={...layout,tiles:layout.tiles.slice(),start:[...layout.start],key:[...layout.key],door:[...layout.door],exit:[...layout.exit],chests:layout.chests.map(c=>({...c,position:[...c.position]}))};
    this.#identity=dungeonFingerprint(layout);this.#position=[...layout.start];
  }
  #open(){if(this.#closed)throw Error('Dungeon run disposed');}
  snapshot(){return{position:[...this.#position],hasKey:this.#hasKey,doorOpen:this.#doorOpen,escaped:this.#escaped,opened:[...this.#opened],identity:this.#identity,revision:this.#revision,closed:this.#closed};}
  routeTo(x,z){this.#open();return findDungeonPath(this.#layout,this.#position,[x,z],{doorOpen:this.#doorOpen||this.#hasKey});}
  move(dx,dz){this.#open();if(!Number.isSafeInteger(dx)||!Number.isSafeInteger(dz)||Math.abs(dx)+Math.abs(dz)!==1)throw new TypeError('Expected one orthogonal step');
    if(this.#escaped)return{moved:false,reason:'escaped',events:[]};
    const x=this.#position[0]+dx,z=this.#position[1]+dz,{width,height,tiles,key,exit,chests}=this.#layout;
    if(x<0||z<0||x>=width||z>=height||!tiles[z*width+x])return{moved:false,reason:'wall',events:[]};
    if(tiles[z*width+x]===2&&!this.#hasKey&&!this.#doorOpen)return{moved:false,reason:'locked',events:[]};
    const events=[];this.#position=[x,z];
    if(tiles[z*width+x]===2&&!this.#doorOpen){this.#doorOpen=true;events.push('door');}
    if(x===key[0]&&z===key[1]&&!this.#hasKey){this.#hasKey=true;events.push('key');}
    for(const chest of chests)if(x===chest.position[0]&&z===chest.position[1]&&!this.#opened.has(chest.id)){this.#opened.add(chest.id);events.push('chest');}
    if(x===exit[0]&&z===exit[1]){this.#escaped=true;events.push('exit');}
    this.#revision++;return{moved:true,reason:null,events};
  }
  serialize(){this.#open();const {identity,position,hasKey,doorOpen,escaped,opened}=this.snapshot();return{schema:1,identity,position,hasKey,doorOpen,escaped,opened};}
  restore(saved){this.#open();const d=this.#layout;
    if(!saved||saved.schema!==1||saved.identity!==this.#identity||![saved.hasKey,saved.doorOpen,saved.escaped].every(v=>typeof v==='boolean')||!Array.isArray(saved.opened)||new Set(saved.opened).size!==saved.opened.length||saved.opened.some(id=>!d.chests.some(c=>c.id===id)))throw new TypeError('Incompatible dungeon progress');
    const p=saved.position;
    if(!Array.isArray(p)||p.length!==2||!p.every(Number.isSafeInteger)||!findDungeonPath(d,d.start,p,{doorOpen:saved.doorOpen})||(saved.doorOpen&&!saved.hasKey)||(!saved.hasKey&&p[0]===d.key[0]&&p[1]===d.key[1])||saved.escaped!==(p[0]===d.exit[0]&&p[1]===d.exit[1])||d.chests.some(c=>c.position[0]===p[0]&&c.position[1]===p[1]&&!saved.opened.includes(c.id)))throw new TypeError('Impossible dungeon progress');
    this.#position=[...p];this.#hasKey=saved.hasKey;this.#doorOpen=saved.doorOpen;this.#escaped=saved.escaped;this.#opened=new Set(saved.opened);this.#revision++;
  }
  reset(){this.#open();this.#position=[...this.#layout.start];this.#hasKey=this.#doorOpen=this.#escaped=false;this.#opened.clear();this.#revision++;}
  dispose(){if(this.#closed)return;this.#opened.clear();this.#layout=null;this.#closed=true;}
}
