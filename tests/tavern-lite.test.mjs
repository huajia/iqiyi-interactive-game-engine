import test from 'node:test';
import assert from 'node:assert/strict';
import {createTavern} from '../src/tavern-lite.mjs';

const opts={scope:'a:jiang:main',card:'老同学',lore:[
  {id:'exam',tags:['考研'],keys:['考研'],text:'问候备考',sticky:1,cooldown:2},
  {id:'car',keys:['驾校'],text:'问候学车',stages:['好友'],delay:1}
]};
const input={scene:'夜聊',input:'我在考研'};
const send=(t,opts=input,extra={})=>{const p=t.prepare(opts);t.commit(p,{reply:'好',...extra});return p;};
test('显式主题或关键词匹配，持续期结束后冷却，失败或预览不消耗机会',()=>{
 const t=createTavern(opts);
 assert.equal(t.prepare(input).rules,1);
 assert.throws(()=>t.commit(t.prepare(input),{reply:''}));
 assert.equal(t.snapshot().turn,0);
 assert.equal(send(t).rules,1);
 assert.equal(send(t,{scene:'下文'}).rules,1);
 assert.equal(send(t).rules,0);
 assert.equal(send(t).rules,0);
 assert.equal(send(t,{scene:'晚安',topics:['考研']}).rules,1);
});
test('阶段、最少消息数和归档隔离',()=>{
 const t=createTavern(opts), p={scene:'练车',stage:'好友',input:'驾校'};
 assert.equal(send(t,p).rules,0);assert.equal(send(t,{...p,stage:'初识'}).rules,0);
 assert.equal(send(t,p).rules,1);
 assert.throws(()=>createTavern({...opts,scope:'b'},t.snapshot()));
 assert.throws(()=>createTavern(opts,{...t.snapshot(),lines:[null]}));
});
test('草稿只能由原会话提交一次，不采纳迟到、伪造和已销毁会话的结果',()=>{
 const t=createTavern(opts), u=createTavern(opts), draft=t.prepare(input);
 assert.throws(()=>u.commit(draft,{reply:'迟到'}));
 assert.throws(()=>t.commit({...draft},{reply:'假消息'}));
 send(t);
 assert.throws(()=>t.commit(draft,{reply:'迟到'}));
 const current=t.prepare(input);t.dispose();
 assert.throws(()=>t.commit(current,{reply:'迟到'}));
});
test('长上下文按完整消息裁剪，优先保留当前发言和固定事实，长度计入表情',()=>{
 const t=createTavern(opts);
 send(t,input,{remember:[{id:'first',text:'只在周末联系',pinned:true}]});
 for(let k=0;k<25;k++) send(t,{scene:'旧',input:'我'.repeat(300)},{reply:'很久以前'.repeat(80)});
 const pe=t.prepare({scene:'现在',input:'🌊'.repeat(250)}).pe;
 assert.ok(pe.length<=2000 && pe.includes('只在周末联系') && pe.endsWith('🌊'.repeat(250)+'"'));
 assert.throws(()=>t.prepare({scene:'测试',input:'a'.repeat(501)}));
 assert.throws(()=>createTavern({...opts,budget:12}).prepare(input));
});
test('替换偏好、遗忘证据，同时停止召回旧引文，临时情绪自动过期',()=>{
 const t=createTavern(opts);
 send(t,{scene:'早饭',input:'我爱咖啡'},{remember:[{id:'drink',text:'咖啡',tags:['饮品']},{id:'sad',text:'难过',ttl:1,pinned:true}]});
 const p=send(t,{scene:'改口',input:'改喝茶了',topics:['饮品']},{remember:[{id:'drink',text:'喝茶',tags:['饮品']}]});
 assert.match(p.pe,/难过/);
 const draft=t.prepare({scene:'晚饭',topics:['饮品']});assert.doesNotMatch(draft.pe,/难过|咖啡/);assert.match(draft.pe,/喝茶/);
 t.forget('m2');assert.throws(()=>t.commit(draft,{reply:'好'}));
 assert.doesNotMatch(t.prepare({scene:'晚饭',topics:['饮品']}).pe,/喝茶/);
});
test('保留独立记忆跨越历史截断和读档，容量满不覆盖固定项',()=>{
 const limits={...opts,keep:2,maxFacts:1}, t=createTavern(limits);
 send(t,input,{remember:[{id:'place',text:'青岛',tags:['远行'],pinned:true}]});
 for(let i=0;i<10;i++)send(t);
 const s=t.snapshot();assert.equal(s.lines.length,2);
 const t2=createTavern(limits,s);s.facts[0].text='上海';
 assert.match(t2.prepare(input).pe,/青岛/);
 assert.throws(()=>send(t2,input,{remember:[{id:'place2',text:'杭州'}]}));
 assert.equal(t2.snapshot().turn,11);
});
test('隐私回合不进入后续引文，跨会话一次性记忆不串入',()=>{
 const t=createTavern(opts);
 send(t,{scene:'试验',input:'一次性的秘密'},{privateTurn:true});
 assert.doesNotMatch(t.prepare(input).pe,/秘密/);
 assert.equal(t.snapshot().lines.length,0);
});
