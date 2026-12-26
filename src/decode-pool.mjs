import {ResourcePool} from './resource-pool.mjs';

// A decoded value stays resident after the last visible consumer has gone.
// A caller must include revision and decode parameters in the cache key.
export function createDecodePool({decode,bytes,maxBytes,destroy=value=>value.close?.(),onError}={}){
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||typeof decode!=='function'||typeof bytes!=='function')throw Error('Invalid decode pool');
  const idle=new Map(),refs=new Map();
  let used=0,loads=0,closed=false;
  const pool=new ResourcePool({load:async(key,options)=>{
    loads++;
    const value=await decode(key,options);
    let size;
    try{
      size=bytes(value);
      if(!Number.isSafeInteger(size)||size<1)throw Error('Invalid decoded size');
    }catch(e){destroy(value);throw e;}
    return {value,size};
  },destroy:row=>destroy(row.value),onError});
  function trim(target=0){
    if(!Number.isSafeInteger(target)||target<0)throw Error('Invalid trim limit');
    for(const [key,record] of idle){
      if(used<=target)break;
      idle.delete(key);used-=record.size;record.lease.release();
    }
  }
  function acquire(key,{signal}={}){
    if(closed||signal?.aborted)throw signal?.reason??new DOMException('Closed','AbortError');
    // Keep a pin when idle. Hand it to a live consumer without a zero-ref gap.
    const lease=pool.acquire(key),cached=idle.get(key);
    if(cached){idle.delete(key);used-=cached.size;cached.lease.release();}
    const ref=refs.get(key)??{count:0};
    refs.set(key,ref);ref.count++;
    let active=true, decoded;
    const ready=lease.ready.then(row=>{
      if(!active)throw new DOMException('Released','AbortError');
      decoded=row;
      return row.value;
    },error=>{release();throw error;});
    ready.catch(()=>{});
    function release(){
      if(!active)return false;
      signal?.removeEventListener('abort',release);active=false;
      if(--ref.count===0){
        refs.delete(key);
        if(decoded&&!closed&&decoded.size<=maxBytes){
          idle.set(key,{lease,size:decoded.size});used+=decoded.size;trim(maxBytes);return true;
        }
      }
      lease.release();return true;
    }
    signal?.addEventListener('abort',release,{once:true});
    return {ready,release};
  }
  return {acquire,trim,snapshot:()=>({loads,active:refs.size,idle:idle.size,idleBytes:used}),
    dispose(){closed=true;trim();}};
}
