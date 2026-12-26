// A post-animation chain. Pivots must be movable and uniformly scaled.
// Each link's endpoint follows its animated world position with a damped spring.
// Only the parent's orientation changes, so authored segment lengths are preserved.
export function createSwayChain(T,chain,{frequency=3,damping=.7,maxAngle=.55,teleport=1,spheres=[]}={}){
  if(!Array.isArray(chain)||chain.length<2||chain.some((o,i)=>!o?.isObject3D||
    (i>0&&o.parent!==chain[i-1])||(i<chain.length-1&&!o.matrixAutoUpdate))||
    ![frequency,damping,maxAngle,teleport].every(v=>Number.isFinite(v)&&v>0)||
    frequency>60||damping>2||maxAngle>Math.PI||!Array.isArray(spheres)||spheres.some(s=>!s?.center?.isVector3||
      !Number.isFinite(s.radius)||s.radius<=0))throw Error('Invalid sway chain');
  const v=()=>new T.Vector3(),q=()=>new T.Quaternion(),omega=2*Math.PI*frequency;
  const links=chain.slice(1).map((child,i)=>({pivot:chain[i],child,rest:q(),pos:v(),velocity:v()}));
  const root=v(),previous=v(),target=v(),origin=v(),direction=v(),from=v(),offset=v(),start=v();
  const swing=q(),parent=q(),identity=q();
  let ready=false,applied=false;
  function restore(){
    if(applied)for(const link of links)link.pivot.quaternion.copy(link.rest);
    applied=false;
  }
  function reset(){restore();ready=false;}
  function update(dt){
    if(!Number.isFinite(dt)||dt<=0)return;
    restore();
    chain[0].getWorldPosition(root);
    const snap=!ready||dt>.12||root.distanceTo(previous)>teleport;
    previous.copy(root);ready=true;
    const steps=Math.ceil(dt*Math.max(120,omega*6)),h=dt/steps;
    for(const {pivot,child,rest,pos,velocity} of links){
      rest.copy(pivot.quaternion);
      pivot.getWorldPosition(origin);
      if(child.matrixAutoUpdate)child.updateMatrix();
      target.setFromMatrixPosition(child.matrix).applyMatrix4(pivot.matrixWorld);
      from.subVectors(target,origin);
      const length=from.length();
      if(snap||length<1e-7){pos.copy(target);velocity.set(0,0,0);continue;}
      from.divideScalar(length);
      for(let i=0;i<steps;i++){
        start.copy(pos);
        velocity.addScaledVector(offset.subVectors(target,pos),omega*omega*h).multiplyScalar(Math.exp(-2*damping*omega*h));
        pos.addScaledVector(velocity,h);
        for(const {center,radius} of spheres){
          offset.subVectors(pos,center);
          if(offset.lengthSq()<radius*radius){
            if(offset.lengthSq()<1e-14)offset.copy(from);
            pos.copy(center).addScaledVector(offset.normalize(),radius);
          }
        }
        direction.subVectors(pos,origin);
        if(direction.lengthSq()<1e-14)direction.copy(from);
        swing.setFromUnitVectors(from,direction.normalize());
        const angle=swing.angleTo(identity);
        if(angle>maxAngle)swing.slerp(identity,1-maxAngle/angle);
        pos.copy(from).applyQuaternion(swing).multiplyScalar(length).add(origin);
        velocity.subVectors(pos,start).divideScalar(h);
      }
      if(pivot.parent){
        pivot.parent.getWorldQuaternion(parent);
        swing.multiply(parent).premultiply(parent.invert());
      }
      pivot.quaternion.premultiply(swing).normalize();
    }
    applied=true;
  }
  return {update,restore,reset};
}
