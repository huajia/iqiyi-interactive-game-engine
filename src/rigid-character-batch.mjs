// Preserve an authored rigid hierarchy and its poses, while submitting its
// coloured surfaces and ink shell as two GPU-skinned draws. No CPU vertex work
// occurs per frame; the original joint objects remain the animation API.
export function batchRigidCharacter(THREE,person){
 const root=person.root,sources=[];root.updateMatrixWorld(true);
 root.traverse(mesh=>{if(!mesh.isMesh)return;for(let p=mesh;p&&p!==root;p=p.parent)if(p===person.carry)return;sources.push(mesh);});
 if(!sources.length||sources.some(m=>Array.isArray(m.material)||m.material.map||m.material.transparent||!(m.material.isMeshToonMaterial||m.material.isMeshBasicMaterial)))return person;
 const inverse=root.matrixWorld.clone().invert(),joints=[],jointIndex=new Map(),groups=new Map();
 const jointFor=mesh=>{let p=mesh.parent;while(p.isMesh)p=p.parent;if(!jointIndex.has(p)){jointIndex.set(p,joints.length);joints.push(p);}return jointIndex.get(p);};
 for(const mesh of sources){const kind=mesh.material.isMeshToonMaterial?'surface':'ink';if(!groups.has(kind))groups.set(kind,{parts:[],source:mesh.material});const group=groups.get(kind),joint=jointFor(mesh),clone=mesh.geometry.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld)),flat=clone.index?clone.toNonIndexed():clone,count=flat.getAttribute('position').count,colors=new Float32Array(count*3),indices=new Uint16Array(count*4),weights=new Float32Array(count*4),existing=flat.getAttribute('color'),c=mesh.material.color;
  for(let i=0;i<count;i++){for(let k=0;k<3;k++)colors[i*3+k]=[c.r,c.g,c.b][k]*(existing?[existing.getX(i),existing.getY(i),existing.getZ(i)][k]:1);indices[i*4]=joint;weights[i*4]=1;}
  flat.setAttribute('color',new THREE.BufferAttribute(colors,3));flat.setAttribute('skinIndex',new THREE.BufferAttribute(indices,4));flat.setAttribute('skinWeight',new THREE.BufferAttribute(weights,4));group.parts.push(flat);if(flat!==clone)clone.dispose();
 }
 const bones=joints.map(j=>{const bone=new THREE.Bone();bone.matrixAutoUpdate=false;bone.matrix.copy(inverse.clone().multiply(j.matrixWorld));root.add(bone);return bone;}),skeleton=new THREE.Skeleton(bones),meshes=[],geometries=[],materials=[];
 root.updateMatrixWorld(true);skeleton.calculateInverses();
 for(const [kind,group]of groups){const geometry=new THREE.BufferGeometry();for(const [name,size,Type]of [['position',3,Float32Array],['normal',3,Float32Array],['color',3,Float32Array],['skinIndex',4,Uint16Array],['skinWeight',4,Float32Array]]){const arrays=group.parts.map(g=>g.getAttribute(name).array),all=new Type(arrays.reduce((n,a)=>n+a.length,0));let at=0;for(const a of arrays){all.set(a,at);at+=a.length;}geometry.setAttribute(name,new THREE.BufferAttribute(all,size));}
  geometry.computeBoundingSphere();const material=kind==='surface'?new THREE.MeshToonMaterial({vertexColors:true,gradientMap:group.source.gradientMap}):group.source.clone();if(kind==='ink'){material.vertexColors=false;}
  const mesh=new THREE.SkinnedMesh(geometry,material);mesh.frustumCulled=false;mesh.castShadow=mesh.receiveShadow=kind==='surface';root.add(mesh);mesh.bind(skeleton,root.matrixWorld);meshes.push(mesh);geometries.push(geometry);materials.push(material);for(const g of group.parts)g.dispose();
 }
 for(const mesh of sources)mesh.removeFromParent();
 const sync=()=>{root.updateMatrixWorld(true);const inv=root.matrixWorld.clone().invert();for(let i=0;i<bones.length;i++){bones[i].matrix.copy(inv.clone().multiply(joints[i].matrixWorld));bones[i].matrixWorldNeedsUpdate=true;}};
 const pose=person.pose.bind(person),dispose=person.dispose.bind(person);let closed=false;
 person.pose=value=>{pose(value);sync();};person.dispose=()=>{if(closed)return;closed=true;for(const mesh of meshes)mesh.removeFromParent();for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const b of bones)b.removeFromParent();skeleton.dispose();dispose();};person.renderBatch={meshes:meshes.length,joints:joints.length,skeleton};sync();return person;
}
