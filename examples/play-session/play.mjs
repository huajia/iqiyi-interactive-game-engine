import {createRound} from './rules.mjs';
export const create=()=>createRound({external:true});
export const loops=['instant'];
export const cases=[
  {name:'提前出招、犹豫与双击',steps:[
    {send:'primary',expect:{accepted:false,gold:0}},
    {wait:1.3,expect:{cue:true,state:'move'}},
    {move:[1,0],wait:.75,expect:{state:'strike',cue:false}},
    {send:'swipe',loop:'instant',expect:{state:'reward',gold:1,accepted:true}},
    {send:'primary',expect:{gold:1,accepted:false}}
  ]},
  {name:'暂停不推进，恢复后操作',steps:[
    {pause:true,move:[1,0],wait:4,expect:{ms:0,state:'move',cue:false}},
    {pause:false,move:[1,0],wait:1,expect:{state:'strike'}},
    {send:'primary',expect:{state:'reward',gold:1}}
  ]}
];
