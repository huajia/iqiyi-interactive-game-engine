import test from 'node:test';
import assert from 'node:assert/strict';
import {createCurrentPlatformBridge, PlatformError} from '../src/platform-bridge.mjs';
import {TaodouRoles} from '../src/index.mjs';
import {createRoleDialogue} from '../examples/taodou-dialogue.mjs';
import {findPlatformCapabilityWarnings} from '../tools/platform-capability-check.mjs';

const card = roleId => ({roleId,roleName:'角色'+roleId,qVersionImage:'',briefDesc:''});
const page = {current:1,size:20,total:2,pages:1,items:[card('4'),card('1')]};
const ok = data => ({code:0,data});
const fail = (reason,requestId,msg) => ({code:669,msg,data:{reason,requestId}});
const turn = {roleId:'4',pe:'准备好了', generateVoice:true};
const flush = () => new Promise(resolve=>setImmediate(resolve));
function setup(t, options) {
  const calls=[];
  const bridge=createCurrentPlatformBridge({globalRef:{iqiyi:{isNewVersion:true,
    nativeCallback(group,method,params,reply) {
      calls.push({group,method,params,reply});
      return calls.length;
    }
  }}});
  const client=new TaodouRoles(bridge,options);
  t.after(()=>{client.dispose();bridge.dispose();});
  const last=()=>calls.at(-1);
  const body=()=>JSON.parse(last().params.bodyStr);
  return {calls,bridge,client,last,body};
}

test('capability audit recognizes exactly the three role methods',()=>{
  for(const method of ['role.list','role.get','role.speak'])
    assert.deepEqual(findPlatformCapabilityWarnings('bridge.call("apiCall","'+method+'",{})'),[]);
  assert.equal(findPlatformCapabilityWarnings('bridge.call("apiCall","role.send",{})')[0].code,'PLATFORM_API_UNDOCUMENTED');
});
test('search trims, forwards only business fields and supports empty overflow pages',async t=>{
  const {client,last}=setup(t);
  const p=client.list({searchKey:'  灯  ',page:12,size:50,game_id:55});
  assert.equal(last().group,'apiCall');
  assert.equal(last().method,'role.list');
  assert.deepEqual(last().params,{bodyStr:JSON.stringify({searchKey:'灯',page:12,size:50})});
  const empty={...page,current:12,size:50,items:[]};
  last().reply(ok(empty));assert.deepEqual(await p,empty);
  const q=client.list();
  assert.deepEqual(last().params,{bodyStr:JSON.stringify({searchKey:'',page:1,size:20})});
  last().reply(ok(page));assert.deepEqual(await q,page);
});
test('single card, duplicate-only batch, skipped IDs and requested order, with 20 digit IDs kept as strings',async t=>{
  const {client,last}=setup(t);
  const big='99999999999999999999';
  let p=client.get([big]);
  assert.equal(last().method,'role.get');
  assert.deepEqual(last().params,{bodyStr:JSON.stringify({roleId:big})});
  last().reply(ok(card(big))); assert.deepEqual(await p,card(big));
  p=client.get(['4','4']);
  assert.deepEqual(last().params,{bodyStr:JSON.stringify({roleId:'4,4'})});
  last().reply(ok([card('4')])); assert.deepEqual(await p,[card('4')]);
  p=client.get('4,3,1,4');
  last().reply(ok([card('1'),card('4')])); assert.deepEqual(await p,[card('4'),card('1')]);
  p=client.get('4,3'); last().reply(ok([])); assert.deepEqual(await p,[]);
  p=client.get('1'); last().reply(fail('ROLE_UNAVAILABLE')); await assert.rejects(p,{code:'ROLE_UNAVAILABLE'});
});
test('invalid inputs including empty IDs, duplicates above 50 and UTF-16 overflow never call Native',async t=>{
  const {client,calls,last,body}=setup(t);
  for(const bad of [[],1,'','1,,2','009','0','-1','1，2','2, 1','3\n','9'.repeat(21),[1],Array(51).fill('4'),Array(2)])
    await assert.rejects(client.get(bad),{code:'BAD_PARAM'});
  for(const bad of [{searchKey:4},{searchKey:'猫'.repeat(65)},{size:51},{page:0},{page:1.5},{size:0}])
    await assert.rejects(client.list(bad),{code:'BAD_PARAM'});
  for(const bad of [{roleId:'4,1'},{roleId:['4']},{pe:'🙂'.repeat(1001)},{pe:3},{generateVoice:1},{maxTokens:'1'},{maxTokens:0},{maxTokens:5001}])
    await assert.rejects(client.speak({...turn,...bad}),{code:'BAD_PARAM'});
  assert.equal(calls.length,0);
  const p=client.speak({roleId:'1',pe:'🙂'.repeat(1000),maxTokens:5000,uid:'x'});
  assert.deepEqual(Object.keys(last().params),['bodyStr']);
  assert.equal(last().method,'role.speak');
  assert.deepEqual(body(),{roleId:'1',pe:'🙂'.repeat(1000),maxTokens:5000,generateVoice:false});
  last().reply(ok({text:'好'}));await p;
});
test('deduplicated native login, read resume once, no infinite login, no automatic speech replay', async t=>{
  const {client,calls,last}=setup(t);
  const list=client.list(),get=client.get('1');
  calls[0].reply(fail('NOT_LOGGED_IN'));calls[1].reply({code:669,msg:'未登录'});await flush();
  assert.equal(calls.length,3);assert.equal(last().group,'User');assert.equal(last().method,'getProfile');
  assert.deepEqual(last().params,{});
  last().reply(ok({uid:'private'}));await flush();
  assert.equal(calls.length,5);
  calls[3].reply(ok(page));calls[4].reply(fail('NOT_LOGGED_IN'));
  assert.deepEqual(await list,page);await assert.rejects(get,{code:'NOT_LOGGED_IN'});
  const speak=client.send(turn);
  last().reply(fail('NOT_LOGGED_IN','fixture-one'));await flush();
  assert.equal(last().method,'getProfile');last().reply(ok({}));
  await assert.rejects(speak,{code:'NOT_LOGGED_IN',loggedIn:true,requestId:'fixture-one'});
  assert.equal(calls.filter(c=>c.method==='role.speak').length,1);
  const cancel=client.get('1'); last().reply(fail('NOT_LOGGED_IN'));await flush();
  last().reply(null,{errorCode:'LOGIN_CANCEL',message:'用户取消登录'});
  await assert.rejects(cancel,{code:'LOGIN_CANCEL'});
});
test('reads retry unavailable only once, msg-only failures and transport errors remain distinct',async t=>{
  const {client,calls,last}=setup(t);
  const list=client.list();
  last().reply(fail('UNAVAILABLE'));await flush();
  last().reply(fail('UNAVAILABLE'));await assert.rejects(list,{code:'UNAVAILABLE'});
  assert.equal(calls.length,2);
  const get=client.get('1');last().reply({code:669,msg:'暂未开放',data:{requestId:'x'}});
  await assert.rejects(get,{code:'ROLE_BUSINESS_ERROR',businessCode:669,message:'暂未开放',requestId:'x'});
  const broken=client.list();last().reply(null,{errorCode:'NETWORK_ERROR',message:'网络断开'});
  await assert.rejects(broken,{code:'NETWORK_ERROR',message:'网络断开'});
  const missing=new TaodouRoles(createCurrentPlatformBridge({globalRef:{}}));
  await assert.rejects(missing.list(),{code:'OFFICIAL_UNAVAILABLE'});missing.dispose();
});
test('one in-flight send per bridge across scenes, no retries on any speech failure, request IDs preserved',async t=>{
  const receipts=[];
  const {client,calls,bridge,last}=setup(t,{onRequestId:row=>receipts.push(row)});
  const other=new TaodouRoles(bridge);
  for(const reason of ['TIMEOUT','UNAVAILABLE','ROLE_UNAVAILABLE','BAD_PARAM']) {
    const p=client.speak(turn);
    await assert.rejects(client.send(turn),{code:'BUSY'});
    await assert.rejects(other.speak(turn),{code:'BUSY'});
    last().reply(fail(reason,reason+'-id'));
    await assert.rejects(p,{code:reason,requestId:reason+'-id'});assert.equal(client.busy,false);
  }
  assert.equal(calls.length,4);
  const p=client.send(turn);
  client.dispose();await assert.rejects(other.send(turn),{code:'BUSY'});
  last().reply(ok({text:'迟到'}));await assert.rejects(p,{code:'ABORTED'});
  assert.equal(other.busy,false);assert.equal(receipts.length,4);
  assert.equal(client.lastRequestId,'BAD_PARAM-id');other.dispose();
});
test('read and speech deadlines, late callbacks and rate limit across methods',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:100});
  const {client,calls,last}=setup(t);
  for(const start of [()=>client.list(),()=>client.get('4')]){
    const read=start();t.mock.timers.tick(3000);
    await assert.rejects(read,{code:'TIMEOUT'});
  }
  const p=client.send(turn),old=last();
  t.mock.timers.tick(29999);assert.equal(client.busy,true);
  t.mock.timers.tick(1);await assert.rejects(p,{code:'TIMEOUT'});
  old.reply(ok({text:'迟到'}));
  const q=client.send(turn);last().reply(fail('RATE_LIMITED','r1'));
  await assert.rejects(q,{code:'RATE_LIMITED',retryAfterMs:1000});
  t.mock.timers.tick(999);await assert.rejects(client.list(),{code:'RATE_LIMITED',retryAfterMs:1});
  assert.equal(calls.length,4);
  t.mock.timers.tick(1);const read=client.list();last().reply(ok(page));await read;
});
test('accepted context stays per role, bounded to complete turns, audited failures never echo',async t=>{
  const {client,last,body}=setup(t);
  const first=client.send(turn);last().reply(ok({text:'可以开始',requestId:'yes'}));
  assert.deepEqual(await first,{text:'可以开始',requestId:'yes'});
  const bad=client.send({roleId:'4',pe:'不展示的输入'});
  assert.match(body().pe,/准备好了.*\n角色：可以开始/);
  last().reply({code:669,msg:'拒绝原文',data:{reason:'AUDIT_REJECTED',text:'未审回复',requestId:'rejected'}});
  await assert.rejects(bad,error=>{
    assert.ok(error instanceof PlatformError);
    assert.equal(error.message,'内容未通过审核');assert.equal(error.requestId,'rejected');
    assert.doesNotMatch(JSON.stringify(error),/拒绝原文|未审回复|不展示的输入/);return true;
  });
  for (const [id,pe] of [['1','另一人'],['4','继续'],['4','🙂'.repeat(1000)]]) {
    const p=client.send({roleId:id,pe});
    const prompt=body().pe;
    assert.doesNotMatch(prompt,/拒绝原文|未审回复|不展示的输入/);
    if(pe==='继续')assert.match(prompt,/可以开始/);else assert.equal(prompt,pe);
    last().reply(ok({text:'谢谢'}));await p;
  }
  client.clearContext('4');
  const p=client.send({roleId:'4'});assert.equal(body().pe,'');last().reply(ok({text:'好'}));await p;
});
test('voice unsupported affects only that role on the next explicit send, playback errors leave text usable',async t=>{
  const actions=[];
  const {client,last,body,calls}=setup(t,{createAudio:url=>({
    play(){actions.push(url);return Promise.reject(Error('autoplay'));},pause(){actions.push('pause');}
  })});
  const p=client.send(turn); last().reply(fail('VOICE_UNSUPPORTED'));
  await assert.rejects(p,{code:'VOICE_UNSUPPORTED'});
  assert.equal(calls.length,1);assert.equal(client.isTextOnly('4'),true);
  const q=client.send(turn);assert.equal(body().generateVoice,false);
  const audioUrl='https://example.com/voice.mp3';
  last().reply(ok({text:'纯文字',audioUrl}));assert.deepEqual(await q,{text:'纯文字'});
  const r=client.speak({...turn,roleId:'1'});assert.equal(body().generateVoice,true);
  last().reply(ok({text:'顺利',audioUrl}));assert.deepEqual(await r,{text:'顺利',audioUrl});
  await flush();assert.deepEqual(actions,[audioUrl,'pause']);
  const s=client.speak({...turn,roleId:'1'});client.stopVoice();
  last().reply(ok({text:'无声',audioUrl}));await s;assert.equal(actions.length,2);
});
test('abort cancels reads, duplicate callbacks are ignored, invalid replies are not rendered',async t=>{
  const {client,last}=setup(t);
  const abort=new AbortController(),read=client.get('1',{signal:abort.signal});abort.abort();
  await assert.rejects(read,{code:'ABORTED'});last().reply(ok(card('1')));
  const p=client.send(turn);last().reply(ok({audioUrl:'https://example.com/'}));last().reply(ok({text:'二次回调'}));
  await assert.rejects(p,{code:'INVALID_RESPONSE'});
  const q=client.list();client.dispose();await assert.rejects(q,{code:'ABORTED'});
});
test('example ignores late searches, reads selection in order and suppresses late speech after leaving a card',async t=>{
  const {bridge,last,calls}=setup(t),frames=[];
  const view=createRoleDialogue({bridge,render:frame=>frames.push(frame)});
  const a=view.search('甲'),b=view.search('乙',2);
  calls[1].reply(ok({...page,current:2}));await b;calls[0].reply(ok(page));await a;
  assert.equal(frames.length,1);assert.equal(frames[0].page.current,2);
  for(const id of ['4','1']){const pick=view.choose(id);last().reply(ok(card(id)));await pick;}
  const send=view.send('出发');await view.send('出发');
  const reply=last();const selected=view.selected();
  assert.deepEqual(last().params,{bodyStr:JSON.stringify({roleId:'4,1'})});
  last().reply(ok([card('1'),card('4')]));await selected;
  reply.reply(ok({text:'迟到'}));await send;
  assert.deepEqual(frames.at(-1),{cards:[card('4'),card('1')]});
  assert.equal(calls.filter(row=>row.method==='role.speak').length,1);
  view.dispose();
});
