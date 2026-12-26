// actor = createRoleScene({bridge, scope, role, accept: text => text.length <= 180})
// The caller supplies the current account and branch, the player's pick, and atomic persistence.
export async function chooseDraft(actor,{input,scene,signal,pick,saveOnce}){
  const draft=await actor.draft({input,scene,signal});
  if(draft.status!=='draft')return draft;
  try{
    const index=await pick(draft.choices);
    if(index!==0&&index!==1)return {status:'discarded'};
    const choice=draft.select(index);
    if(choice.status!=='accepted')return choice;
    const memory=actor.snapshot();
    await saveOnce({key:JSON.stringify([memory.scope,choice.entryId]),memory,text:choice.text});
    return choice;
  }finally{draft.discard();}
}
