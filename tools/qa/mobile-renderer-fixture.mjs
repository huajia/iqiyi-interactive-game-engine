import {loadMobileRenderer} from '../../src/mobile-renderer.mjs';
import {PluginRegistry} from '../../src/plugin-registry.mjs';
export function run(kind){
  addEventListener('load',async()=>{
      const canvas=document.querySelector('canvas');
      const registry=new PluginRegistry();
      let counter=0;
      let layaCamera;
      const factories={
        layaair:async()=>{
          canvas.remove();
          await Laya.init(640,360);
          const scene=Laya.stage.addChild(new Laya.Scene3D());
          layaCamera=scene.addChild(new Laya.Camera(0,.1,100));
          layaCamera.transform.translate(new Laya.Vector3(0,0,3));
          layaCamera.enableBuiltInRenderTexture=true;
          const box=scene.addChild(new Laya.MeshSprite3D(Laya.PrimitiveMesh.createBox(1,1,1)));
          const light=scene.addChild(new Laya.Sprite3D());
          light.addComponent(Laya.DirectionLightCom);
          const rotate=()=>{counter++;box.transform.rotate(new Laya.Vector3(.005,.01,0));};
          Laya.timer.frameLoop(1,scene,rotate);
          return {instance:Laya,dispose(){Laya.timer.clear(scene,rotate);scene.destroy(true);}};
        },
        babylon:async()=>{
          const instance=new BABYLON.Engine(canvas,false,{audioEngine:false},false);
          const scene=new BABYLON.Scene(instance);
          const camera=new BABYLON.FreeCamera('eye',new BABYLON.Vector3(0,0,-5),scene);
          camera.setTarget(BABYLON.Vector3.Zero());
          new BABYLON.HemisphericLight('sun',new BABYLON.Vector3(0,1,-1),scene);
          const box=BABYLON.CreateBox('box',{size:2},scene);
          instance.runRenderLoop(()=>{counter++;box.rotation.y+=.01;scene.render();});
          return {instance,dispose(){instance.stopRenderLoop();scene.dispose();instance.dispose();}};
        },
        playcanvas:async()=>{
          const instance=new pc.AppBase(canvas),settings=new pc.AppOptions();
          settings.graphicsDevice=new pc.WebglGraphicsDevice(canvas,{antialias:false});
          settings.componentSystems=[pc.RenderComponentSystem,pc.CameraComponentSystem,pc.LightComponentSystem];
          settings.devtools=false;instance.init(settings);
          instance.setCanvasResolution(pc.RESOLUTION_FIXED,640,360);
          const box=new pc.Entity();box.addComponent('render',{type:'box'});instance.root.addChild(box);
          const camera=new pc.Entity();camera.addComponent('camera',{clearColor:new pc.Color(.2,.13,.24)});
          camera.setPosition(0,0,3);instance.root.addChild(camera);
          const light=new pc.Entity();light.addComponent('light',{type:'directional'});light.setEulerAngles(45,30,0);
          instance.root.addChild(light);
          instance.on('update',dt=>{counter++;box.rotate(15*dt,35*dt,0);});instance.start();
          return {instance,dispose:()=>instance.destroy()};
        },
        phaser:async()=>{
          const instance=new Phaser.Session({type:Phaser.CANVAS,canvas,width:640,height:360,banner:false,
            scene:{create(){
              if(!this.session?.events)throw Error('Missing scene injection');
              this.input.on('pointerdown',()=>{window.receivedTap=true;});
              this.add.graphics().fillStyle(0x66eecc).fillCircle(320,180,50);},update(){counter++;}}});
          return {instance,dispose:()=>instance.destroy(false)};
        }
      };
      const attached=await loadMobileRenderer(registry,kind,factories,{maxPixels:640*360});
      const observer=attached.observer;
      observer.quality.setMode('full');
      window.report=()=>({counter,frames:observer.monitor.snapshot().frames,width:layaCamera?.viewport.width??canvas.width,height:layaCamera?.viewport.height??canvas.height,
        screen:layaCamera?Laya.stage.width:canvas.clientWidth,sound:observer.snapshot().sound,closed:observer.snapshot().closed,level:observer.snapshot().appliedLevel});
      window.lower=()=>observer.quality.setMode('economy');
      window.finish=()=>registry.dispose();
  },{once:true});
}
