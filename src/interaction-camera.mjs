// Shared context camera intent, advanced by the owner's FrameHost only.
import {stationDistance,withinStationReach} from './station-proximity.mjs';
const zoneSurface=zone=>({footprint:zone.footprint,contactRadius:zone.radius});
// The painted/operable zone is also the camera's entry and exit region.
export function workCameraCandidate(nodes,player,{preferredId}={}){
 const surface=node=>node.workZone?zoneSurface(node.workZone):node;
 return nodes.filter(node=>(node.active||node.opening)&&(node.workZone?
  node.playerInRange!==false&&withinStationReach(player,surface(node),node.workZone.radius):stationDistance(player,node)<1.8))
  .sort((a,b)=>Number(b.id===preferredId)-Number(a.id===preferredId)||stationDistance(player,surface(a))-stationDistance(player,surface(b))||a.id.localeCompare(b.id))[0]??null;
}
export class InteractionCamera {
 constructor({nearRatio=.78,enterSeconds=.28,leaveSeconds=.65,holdSeconds=.7}={}){Object.assign(this,{nearRatio,enterSeconds,leaveSeconds,holdSeconds});this.amount=0;this.hold=0;this.node=null;this.focus=null;this.region=null;}
 update(seconds,{enabled=true,node=null,active=false,player}={}){
  const dt=Math.max(0,Math.min(.1,seconds||0));
  if(enabled&&node&&active){this.node=node.id;this.focus={x:node.cameraFocus?.x??node.x,z:node.cameraFocus?.z??node.z-.8,...(Number.isFinite(node.cameraFocus?.y)?{y:node.cameraFocus.y}:{}),...(node.cameraFocus?{contactX:node.x,contactZ:node.z}:{})};this.region=node.workZone?structuredClone(node.workZone):null;this.hold=this.holdSeconds;}
  else this.hold=Math.max(0,this.hold-dt);
  const inside=!!player&&!!this.focus&&(this.region?withinStationReach(player,zoneSurface(this.region),this.region.radius):Math.hypot(player.x-(this.focus.contactX??this.focus.x),player.z-(this.focus.contactZ??this.focus.z+.8))<=2.15);
  if(!enabled||!inside)this.hold=0;
  const desired=this.hold>0?1:0,tau=desired?this.enterSeconds:this.leaveSeconds;
  this.amount+=(desired-this.amount)*(1-Math.exp(-dt/tau));if(this.amount<.001&&!desired){this.amount=0;this.node=null;this.focus=null;this.region=null;}
  return this.snapshot();
 }
 snapshot(){return {amount:this.amount,distanceRatio:1-(1-this.nearRatio)*this.amount,node:this.node,focus:this.focus?{...this.focus}:null};}
}
