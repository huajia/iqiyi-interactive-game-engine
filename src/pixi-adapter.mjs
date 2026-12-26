// Dirty state belongs to this layer, independent from a moving scene below.
export function createPixiLayer({renderer,stage,invalidate=()=>{}}) {
  if(!renderer?.render||!stage)throw Error('Expected a renderer and stage');
  let dirty=true,closed=false,draws=0,skipped=0,size;
  function mark(){if(!closed&&!dirty){dirty=true;invalidate();}}
  return {
    invalidate:mark,
    resize(w,h,resolution=1){
      if(closed||size&&size[0]===w&&size[1]===h&&size[2]===resolution)return false;
      renderer.resize(w,h,resolution);size=[w,h,resolution];mark();return true;
    },
    draw(animated=false){
      if(closed||!dirty&&!animated){skipped++;return false;}
      dirty=false;
      try{renderer.render({container:stage});draws++;return true;}
      catch(error){dirty=true;throw error;}
    },
    snapshot:()=>({draws,skipped,dirty}),
    dispose(){closed=true;}
  };
}

// The caller constructs the CSP-safe renderer and loads assets first. This
// adapter never starts Application/ticker/RAF and never creates a second canvas.
// The caller constructs the CSP-safe renderer and loads assets first. This
// adapter never starts Application/ticker/RAF and never creates a second canvas.
export function pixiRendererPlugin({ renderer, stage, ownsRenderer = false }) {
  if (!renderer?.render || !stage)
    throw Error("An initialized Pixi renderer and stage are required");
  let closed = false;
  const adapter = {
    canvas: renderer.canvas,
    draw() {
      if (closed) throw Error("Pixi adapter disposed");
      renderer.render({ container: stage });
    },
    resize(width, height, resolution) {
      if (!closed) renderer.resize(width, height, resolution);
    },
  };
  return {
    id: "pixi-renderer",
    apiVersion: 1,
    provides: ["renderer"],
    install(_context, scope) {
      scope.own(() => {
        closed = true;
        if (ownsRenderer) renderer.destroy(true);
      });
    },
    register(registry) {
      registry.provide(this.id, "renderer", adapter);
    },
  };
}
