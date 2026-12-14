import { storyScene, chooseStory, checkStory } from "../../src/story-flow.mjs";
export const start = { node: "first", flags: [] };
const opt = (id, label, icon, feedback, to, stamp) => ({
  id,
  label,
  icon,
  feedback,
  stamp,
  to,
  add: [id],
});
const ending = (id, label, icon, feedback, title, line, stamp) => ({
  ...opt(id, label, icon, feedback, "end", stamp),
  title,
  line,
});
const rule = (fact, text, mood, prop, choices) => ({
  requires: [fact],
  text,
  mood,
  prop,
  choices,
});
const cases = [
  rule("keeper", "有客敲门，掌柜还睡呢！", "wink", "bell", [
    ending(
      "whisper",
      "悄悄接客",
      "moon",
      "小橘给门铃裹了层棉花。",
      "无声客栈",
      "客人学着猫步进了门。",
      "轻点",
    ),
    ending(
      "double",
      "请他代班",
      "cat",
      "小橘打起领结，接过大印。",
      "最小掌柜",
      "你一睁眼，伙计给自己放了三天假。",
      "代班",
    ),
  ]),
  rule("inn", "第一位枕头客，想包月！", "happy", "pillow", [
    ending(
      "single",
      "先收一位",
      "pillow",
      "小橘给客人垫了双层枕头。",
      "好梦一号房",
      "客人醒了，抱着枕头不肯退房。",
      "入住",
    ),
    ending(
      "full",
      "全店开张",
      "bell",
      "房间全满，连柜台都订出去了。",
      "一枕难求",
      "今晚你只能站着睡了。",
      "客满",
    ),
  ]),
  rule("share", "值夜的又饿啦，加点什么？", "hungry", "bowl", [
    ending(
      "soup",
      "熬一锅粥",
      "bowl",
      "小橘一勺一勺，先喂饱了大家。",
      "深夜食堂",
      "最后那碗最稠的，他悄悄留给你。",
      "开饭",
    ),
    ending(
      "meat",
      "一人一腿",
      "leg",
      "大家捧着鸡腿，又排成一队。",
      "夜班抢手货",
      "白班全递了换班条。",
      "加餐",
    ),
  ]),
  rule("audit", "管事递来请假条，批吗？", "owl", "note", [
    ending(
      "rest",
      "准他睡",
      "moon",
      "小橘给管事盖上小被子。",
      "一视同仁",
      "你值班，整家客栈睡得最香。",
      "准睡",
    ),
    ending(
      "work",
      "请他值夜",
      "bell",
      "管事系上了三只铃铛。",
      "不眠之夜",
      "他一打盹，全店一起醒。",
      "值夜",
    ),
  ]),
];
const ends = cases.flatMap((c) =>
  c.choices.map((x) => ({
    requires: [x.id],
    text: x.title,
    line: x.line,
    prop: x.icon,
    mood: x.id === "work" ? "owl" : "happy",
    end: "success",
  })),
);
export const graph = {
  first: {
    text: "值夜睡着了，怎么办？",
    mood: "sleep",
    prop: "leg",
    choices: [
      opt(
        "permit",
        "准他睡",
        "moon",
        "准睡！隔壁三个也排上了。",
        "sweep",
        "准睡",
      ),
      opt("fine", "扣鸡腿", "leg", "鸡腿上交！小橘要留底。", "sweep", "照罚"),
    ],
  },
  sweep: {
    variants: [
      rule("permit", "三张假条，挨个盖！", "happy", "moon", [
        opt(
          "stamped",
          "盖好三张",
          "moon",
          "三个脑袋，倒成一排。",
          "nap",
          "准睡",
        ),
      ]),
      rule("fine", "一式三联，每张都要盖！", "sad", "note", [
        opt("stub", "盖好三联", "note", "小橘偷偷收好了一联。", "nap", "留底"),
      ]),
    ],
  },
  nap: {
    variants: [
      rule("stamped", "你也睡着了！小橘来救场", "wink", "sign", [
        opt(
          "keeper",
          "挂我门上",
          "sign",
          "嘘！小橘替你挡住了管事。",
          "again",
          "闭关",
        ),
        opt(
          "inn",
          "挂全店门口",
          "moon",
          "全店歇业，管事竟开卖午睡票！",
          "again",
          "歇业",
        ),
      ]),
      rule("stub", "你也睡着了！小橘拿出罚单", "smug", "note", [
        opt(
          "share",
          "我认罚",
          "leg",
          "掌柜交出鸡腿，小橘分给了大家。",
          "again",
          "认罚",
        ),
        opt(
          "audit",
          "全店查岗",
          "owl",
          "管事也睡着了！小橘又端来一只碗。",
          "again",
          "查岗",
        ),
      ]),
    ],
  },
  again: { variants: cases },
  end: { variants: ends },
};
export function replay(history = []) {
  let state = start,
    last = null,
    view = storyScene(graph, state);
  for (const id of history) {
    last = view.choices.find((c) => c.id === id);
    state = chooseStory(graph, state, id).next;
    view = storyScene(graph, state);
  }
  return { state, view, last };
}
export const check = () => checkStory(graph, start);
