import {createGame} from '../../src/game.mjs';
export function createRound(options={}){
  const state={x:-142,gold:0},coin={x:45,y:-46};
  function hit(g){
    state.gold++;
    if(g.layout)g.impacts.record({id:'coin',kind:'gain',target:'hero',group:1,at:g.ms,before:state.gold-1,after:state.gold,x:g.layout.width/2+45,y:g.layout.height*.59-85});
    for(const kind of ['flight'])g.fx.push({id:kind,kind,at:g.ms,...g.node('coin')});
    g.go('reward');
  }
  const game=createGame({...options,nodes:{hero:state,coin},initial:'move',
    states:{
      move:{hud:{move:true,hint:{target:'move',kind:'drag',dx:82,dy:0}},focus:'hero',hintAfter:1.2,update(g,dt){
        const hero=g.node('hero'),dx=g.move.x*245*dt;
        hero.x=Math.min(0,Math.max(-200,hero.x+dx));
        if(dx>0)g.progress();
        if(hero.x===0)g.go('strike');
      }},
      strike:{hud:{primary:'strike',hint:{target:'primary',kind:'tap'}},focus:'coin',hintAfter:1.2,on:{swipe:hit,primary:hit}},
      reward:{hud:{buttons:g=>[{id:'again',label:'再来一次',icon:'retry',main:true,x:g.layout.width*.5,y:g.layout.height*.81}]},on:{again(g){state.x=-142;state.gold=0;g.impacts.clear();g.fx.clear();g.go('move');}}}
    }
  });
  return {round:game,state,read:()=>({...state})};
}
