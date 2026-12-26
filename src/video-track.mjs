import {CinematicPlayer} from './cinematic-player.mjs';

// Sequential shots share a single element. Only verified bytes are prefetched.
// Source leases are never retired while a replaced player still uses them.
export function createVideoTrack(video,cache,options={}){
  if(!video||!cache?.acquire)throw Error('Video and media cache required');
  let current,lease,pending,closed=false,paused=false;
  const player=new CinematicPlayer(video,{...options,sourceFor:file=>file===current?lease?.url:null});
  function select(file){
    if(closed||!file)throw Error('Invalid video selection');
    if(pending?.file===file)return pending.result;
    pending?.controller.abort();
    const job={file,controller:new AbortController()};
    pending=job;
    job.result=(async()=>{
      const signal=job.controller.signal;
      try{
        if(file===current&&lease&&player.state!=='failed')return await player.prepared&&!signal.aborted;
        const next=await cache.acquire(file,{priority:0,signal});
        if(signal.aborted){next.release();return false;}
        const old=lease;
        current=file;lease=next;
        player.stopForSwitch();
        try{return await player.prepare(file,{retry:true})&&!signal.aborted;}
        finally{old?.release();}
      }catch(error){if(signal.aborted)return false;throw error;}
      finally{if(pending===job)pending=null;}
    })();
    return job.result;
  }
  return {select,prefetch(files){if(!closed)cache.prefetch(files,{priority:10});},
    play(){if(closed||pending||paused||player.active||!current)return Promise.resolve(false);return player.start();},
    unlock(){if(!closed&&!paused)player.unlock();},
    pause(value=true){paused=!!value;if(!closed)player.setPaused(paused);},
    snapshot:()=>({...player.snapshot(),pending:!!pending,current}),
    dispose(){if(closed)return;closed=true;pending?.controller.abort();player.dispose();lease?.release();lease=null;}
  };
}
