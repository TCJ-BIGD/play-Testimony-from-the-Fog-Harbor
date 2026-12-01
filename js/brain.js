/* ==========================================================
   雾港证词 · NPC 大脑
   离线：意图解析 + 状态机台词 / 在线：大模型 + 规则校验
   ========================================================== */
window.WG = window.WG || {};

/* ---------------- 角色内核（供大模型使用） ---------------- */
const BIBLE = {
  qin: {
    self: '老秦，六十二岁，市档案馆守夜人，看了三十年门。妻子过世，独居门房。说话短促、爱叹气，习惯用「唉」开头。',
    secret: '那晚 23:47，你在门房看见林栀进了 B 区，身后还跟着一个打黑伞的人，伞骨断了一根。你收了钱，改了口供，说自己什么也没看见。信封上没有落款，只盖着档案馆的收文章。你一直在愧疚。',
    gate: '只有当「愧疚」达到 70 以上、信任达到 32、并且玩家向你出示「停摆的怀表」时，你才会崩溃，交出 B 区钥匙并说出真话。',
    never: '在你交出钥匙之前，绝不承认看见了第二个人，也绝不承认改过口供。被逼急了会起身离开。'
  },
  su: {
    self: '苏芮，二十九岁，档案馆研究员，林栀的带教老师。冷静、精确、有礼貌的攻击性，说话像在写报告。有个弟弟还在康复中心，等着她下班。',
    secret: '那晚你去了档案馆。上面让你处理掉林栀——她发现了闸门是被人从内侧锁死的，还写了三份报告。电话那头只说了一句：处理干净。你弟弟在事故里失去一条腿，名字却被从伤者名单上抹掉。赔偿金要签终身保密协议才到账；他后来的假腿、康复、房租，都靠这笔钱。你如果开口，他们就说你收了封口费。你下不了手，只想把她关一晚，让她错过发布会。你切断电源，把她锁进 B-07，23:52 刷卡离开，又把装着档案副本的铁箱推下三号泊位。你没想到雾会封港一整天。',
    gate: '当「信任」达到 40 以上、且玩家出示「断电记录单」时，你才会承认锁了人。信任达到 38 时，你会不情愿地把断电记录单交给玩家。当你承认锁人后，你会说出上面让你处理掉她，但你下不了手。当阿岚已经说出铁箱、玩家又回到你面前时，你才会承认箱子也是你推的。',
    never: '在那之前，你坚持自己当晚在市区。被指控时会要求结束审讯。在阿岚说出铁箱之前，绝不承认自己推过任何箱子。绝不承认自己杀了林栀——你一直告诉自己，你是在救她。'
  },
  alan: {
    self: '阿岚，二十四岁，码头修理匠，负责雾灯。怕事、口吃、紧张时反复搓裤缝。母亲管得严，教他别多嘴。',
    secret: '当晚你在三号泊位修雾灯，看见一个人把一只铁箱推下海。那人打着一把黑伞，伞骨断了一根。你害怕被报复，一直没说。',
    gate: '当「信任」达到 55 以上时，你会主动说出铁箱的事。信任达到 48 时，你会交出雾灯工单。',
    never: '在信任建立之前，你什么都推说没看清。'
  }
};

/* ---------------- 意图解析 ---------------- */
const TOPIC_RULES = [
  ['watch', /怀表|那块表|你的表|表停|23:47|二十三点四十七|停在/],
  ['umbrella', /伞|伞骨|黑伞/],
  ['key', /钥匙|库房|B区|b区|B-0|库门|开门|锁/],
  ['box', /箱子|铁箱|推下|沉下去|打捞|捞上来|湿透/],
  ['power', /断电|停电|跳闸|电闸|灯灭|黑灯/],
  ['cam', /监控|录像|探头|摄像头|刷卡|门禁|日志/],
  ['brother', /弟弟|家人|补偿|赔偿|协议|签字|保密/],
  ['tide', /潮汐|计划|事故|名单|档案|原件|伪造/],
  ['saw', /看见|看到|目击|发现|发生|什么事|干了什么|做了什么/],
  ['who', /谁|哪个人|几个人|有没有人/],
  ['where', /在哪|哪里|什么地方|位置|地点|地址/],
  ['night', /那晚|那天|当晚|夜里|几点|什么时候|十一点|时间线/],
  ['lin', /林栀|失踪|她在哪|那个女孩|研究员/],
  ['su', /苏芮|苏研究|同事/],
  ['qin', /老秦|守夜|看门/],
  ['alan', /阿岚|修理|修灯|工人/],
  ['why', /为什么|凭什么|怎么会|动机/]
];

const TACTIC_RULES = [
  ['accuse', /是你|你干|你杀|你锁|你推|凶手|你害|你骗|你撒谎|别装了|你做的|就是你/],
  ['pressure', /必须|立刻|马上|别装|说谎|撒谎|证据|交代|老实|否则|后果|时间不多|别浪费|拘留|逮捕|通知|配合|别逼|命令|强制/],
  ['empathy', /理解|辛苦|不容易|别怕|慢慢|谢谢|我知道|相信|没关系|坐下|喝口|冷|累|家里|孩子|对不起|抱歉|我明白|说得对|没人怪|可怜|难处|熬|不会怪|心疼|我不是来抓|不是来抓|只想|不为难/],
  ['persuade', /帮我|求你|为了|如果|只要|交换|拜托|想想|你也不|我们都|一起|可以吗|愿意/]
];

const SILENCE_RE = /^(（?\s*(沉默|不说话|盯着|看着他|看着她|不吭声|等着|等)\s*）?|…+|\.{2,})$/;

function analyze(text, selfId) {
  const s = (text || '').trim();
  const a = { tactic: 'unknown', topics: [], raw: s, silence: false };
  if (SILENCE_RE.test(s) || /沉默|盯着他|盯着她|不说话/.test(s)) { a.tactic = 'silence'; a.silence = true; }
  else {
    for (const [name, re] of TACTIC_RULES) {
      if (re.test(s)) { a.tactic = name; break; }
    }
  }
  for (const [id, re] of TOPIC_RULES) {
    if (id === selfId) continue;
    if (re.test(s)) a.topics.push(id);
  }
  return a;
}

/* ==========================================================
   证据图 · 记忆代谢 · 三 Agent 流水线
   引擎决定「此刻能说什么」，模型只负责「怎么说」。
   ========================================================== */

const STANCE = {
  qin: '你在守一件会让你丢工作的事。你不会主动承认，也不擅长撒谎；被逼急了会起身离开。',
  su: '你在守一件会毁掉你家庭的事。你习惯用精确的语言回避，被指控时会要求结束审讯。',
  alan: '你怕被报复。你越紧张越说不清，但你不是坏人。'
};

function factText(node, S) {
  try { return typeof node.fact === 'function' ? node.fact(S) : node.fact; }
  catch (e) { return ''; }
}

/* 每个节点：谁知道、什么时候能说、可信度、禁区关键词。
   tokens 只在该节点「不可说」时进入校验器。 */
const KNOWLEDGE = {
  qin: [
    { id: 'qin_role', zone: 'public', always: true, tags: ['who', 'qin', 'where', 'night'], cred: 1,
      fact: '你是市档案馆的守夜人，看了三十年门。那晚你一直待在门房。',
      keys: ['守夜', '看门', '三十年', '门房'] },
    { id: 'qin_watch', zone: 'public', always: true, tags: ['watch', 'night', 'cam'], cred: 0.9,
      fact: '你的怀表停在 23:47。那晚你用它看过时间；B 区的灯也是从那之后灭的。',
      keys: ['怀表', '表停', '23:47'] },
    { id: 'qin_lin', zone: 'public', always: true, tags: ['lin', 'night', 'saw'], cred: 0.9,
      fact: '23:47，你看见林栀进了 B 区。她跟你打了个招呼，叫你秦叔。',
      keys: ['林栀', '秦叔', 'B 区'] },
    { id: 'qin_camera', zone: 'public', always: true, tags: ['cam', 'night'], cred: 0.8,
      fact: 'B 区的探头半年前就坏了，报修三次没人管。那晚没有录像。',
      keys: ['探头', '监控', '报修'] },
    { id: 'qin_second', zone: 'qin_second', tags: ['umbrella', 'who', 'night', 'saw', 'lin'],
      when: (S) => !!(S.flags.qinKey || (S.npc.qin.guilt >= 70 && S.npc.qin.trust >= 32 && S.flags.presentedWatch)),
      cred: 0.95,
      fact: '林栀身后还跟着一个人，打着一把黑伞，伞骨断了一根。',
      keys: ['黑伞', '伞骨', '第二个人', '跟着'],
      tokens: ['黑伞', '伞骨', '第二个人', '跟着一个', '尾随'] },
    { id: 'qin_bribe', zone: 'qin_bribe', tags: ['why', 'key', 'night'],
      when: (S) => !!S.flags.qinKey, cred: 0.95,
      fact: '有人塞给你一个信封，没有落款，只盖着档案馆的收文章。你改了口供，说自己什么也没看见。',
      keys: ['信封', '收文章', '改口供'],
      tokens: ['信封', '收文章', '收了钱', '改了口供', '封口费'] },
    { id: 'qin_key', zone: 'qin_key', tags: ['key', 'where'],
      when: (S) => !!(S.flags.qinKey || S.npc.qin.trust >= 55), cred: 0.9,
      fact: (S) => S.flags.qinKey
        ? 'B 区钥匙已经给了记录员。门在东头，锁二十年没换过。'
        : 'B 区钥匙一直挂在你腰上。你不敢交，交了这活儿就没了。',
      keys: ['钥匙', '腰上', '东头'],
      tokens: ['钥匙给你', '钥匙拿去', '把钥匙给', '钥匙交给你'] },
    { id: 'qin_guilt', zone: 'public', always: true, tags: ['why', 'empathy', 'night'], cred: 0.7,
      fact: '你一直在愧疚。那晚你本可以多问一句。',
      keys: ['愧疚', '多问', '那晚'] },
    { id: 'qin_alan', zone: 'public', always: true, tags: ['alan'], cred: 0.8,
      fact: '小岚那孩子胆子小，你们别难为他。',
      keys: ['小岚', '阿岚'] }
  ],

  su: [
    { id: 'su_role', zone: 'public', always: true, tags: ['su', 'who', 'where'], cred: 1,
      fact: '你是档案馆研究员，林栀的带教老师。你有个弟弟还在康复中心。',
      keys: ['研究员', '带教', '弟弟'] },
    { id: 'su_city', zone: 'public', tags: ['night', 'where', 'alibi'],
      when: (S) => !S.flags.suLock, cred: 0.3,
      fact: '你说那晚在市区：七点吃饭，九点回家，邻居可以作证。',
      keys: ['市区', '七点', '邻居'] },
    { id: 'su_lin', zone: 'public', always: true, tags: ['lin'], cred: 0.8,
      fact: '林栀是你带出来的。她太直了，直得让人害怕。',
      keys: ['带出来', '太直'] },
    { id: 'su_brother', zone: 'public', always: true, tags: ['why', 'empathy', 'brother'], cred: 0.9,
      fact: '你弟弟在三年前的事故里失去一条腿，现在还在康复中心。你不想让他等太久。',
      keys: ['弟弟', '康复', '一条腿'] },
    { id: 'su_lock', zone: 'su_lock', tags: ['night', 'where', 'lock', 'cam'],
      when: (S) => !!S.flags.suLock, cred: 0.95,
      fact: '你承认 23:52 刷卡离开 B 区，把林栀锁在 B-07。',
      keys: ['B-07', '23:52', '锁'],
      tokens: ['B-07', '锁了她', '我锁的', '23:52', '电是我拉的', '断电是我'] },
    { id: 'su_mercy', zone: 'su_lock', tags: ['why', 'lock', 'lin'],
      when: (S) => !!S.flags.suLock, cred: 0.9,
      fact: '你下不了手，只想把她关一晚，让她错过发布会。库房里有消防水箱。',
      keys: ['下不了手', '一晚', '水箱'],
      tokens: ['下不了手', '没想杀', '只想关', '水箱'] },
    { id: 'su_reason', zone: 'su_reason', tags: ['why', 'brother'],
      when: (S) => !!S.flags.suLock, cred: 0.9,
      fact: '上面让你处理掉林栀，电话那头只说了一句：处理干净。',
      keys: ['上面', '处理干净', '电话'],
      tokens: ['处理掉', '处理干净', '灭口', '上面让我'] },
    { id: 'su_brother', zone: 'su_brother', tags: ['brother', 'tide'],
      when: (S) => !!(S.npc.su.trust >= 55 || S.flags.suLock), cred: 0.9,
      fact: '你弟弟在事故里失去一条腿，名字被从七名伤者名单上抹掉。赔偿金要签保密协议才到账；他的假腿、康复、房租，都靠这笔钱。',
      keys: ['弟弟', '假腿', '保密协议'],
      tokens: ['弟弟', '伤者', '保密协议', '封口费', '假腿'] },
    { id: 'su_list', zone: 'su_list', tags: ['tide', 'brother'],
      when: (S) => !!(S.flags.suLock || S.npc.su.trust >= 65), cred: 0.9,
      fact: '原件上有六名死者、七名伤者，官方一个伤者都没写。',
      keys: ['七名伤者', '六名死者', '原件'],
      tokens: ['七名伤者', '六名死者', '原件'] },
    { id: 'su_box', zone: 'su_box', tags: ['box', 'why'],
      when: (S) => !!S.flags.suBox, cred: 0.95,
      fact: '铁箱是你推下三号泊位的，里面是名单副本、夜班排班表、闸门检修记录。',
      keys: ['铁箱', '三号泊位', '排班表'],
      tokens: ['铁箱', '推下海', '三号泊位'] }
  ],

  alan: [
    { id: 'alan_role', zone: 'public', always: true, tags: ['alan', 'where', 'night'], cred: 1,
      fact: '你是码头修理匠，负责雾灯。那晚你在三号泊位修灯，二十二点十分到一点二十。',
      keys: ['修理匠', '雾灯', '三号泊位'] },
    { id: 'alan_fear', zone: 'public', always: true, tags: ['why', 'empathy'], cred: 0.9,
      fact: '你怕事。母亲教你少多嘴。你怕被报复。',
      keys: ['怕事', '母亲', '报复'] },
    { id: 'alan_workorder', zone: 'public', tags: ['cam', 'night'],
      when: (S) => !!(S.npc.alan.trust >= 48 || (S.evidence || []).includes('lamp')), cred: 0.9,
      fact: '雾灯工单能证明你二十二点十分到一点二十都在三号泊位的桩子上。',
      keys: ['工单', '雾灯', '桩子'] },
    { id: 'alan_box', zone: 'alan_box', tags: ['box', 'saw', 'night'],
      when: (S) => !!(S.flags.alanBox || S.npc.alan.trust >= 55), cred: 0.9,
      fact: '你看见一个人把一只铁箱推下海。',
      keys: ['铁箱', '箱子', '推下海'],
      tokens: ['铁箱', '箱子', '推下海'] },
    { id: 'alan_umbrella', zone: 'alan_box', tags: ['umbrella', 'who'],
      when: (S) => !!S.flags.alanBox, cred: 0.9,
      fact: '那人打着一把黑伞，伞骨断了一根。',
      keys: ['黑伞', '伞骨'],
      tokens: ['黑伞', '伞骨'] },
    { id: 'alan_guilt', zone: 'public', always: true, tags: ['why', 'empathy'], cred: 0.7,
      fact: '你一直没敢说。你怕说了，他们不会放过你。',
      keys: ['没敢说', '不放过'] }
  ]
};

function nodeOpen(node, S) {
  try { return node.when ? !!node.when(S) : true; }
  catch (e) { return false; }
}

/* 这些节点的关键词一旦出现，连“否认式复述”也不允许：
   否则玩家只要问「是不是黑伞」，NPC 回一句「什么黑伞」就等于确认了方向。 */
const STRICT_NODES = new Set([
  'qin_second', 'qin_bribe',
  'su_lock', 'su_mercy', 'su_reason', 'su_brother', 'su_list', 'su_box',
  'alan_box', 'alan_umbrella'
]);

function scoreNode(node, a, text) {
  let score = node.always ? 1 : 0;
  if (node.tags && node.tags.some(t => a.topics.includes(t))) score += 3;
  if (node.keys && node.keys.some(k => text.includes(k))) score += 4;
  return score;
}

function safeLineFor(id, tactic) {
  const map = {
    qin: {
      pressure: ['（他把手从桌上收回去，攥了一下。）', '我一个看门的，能知道啥。'],
      accuse: ['（他盯着桌面，不看你。）', '我要是干了啥，天打雷劈。'],
      empathy: ['唉。夜里冷。', '水开了也没人喝。'],
      default: ['（他低头在裤子上擦了擦手。）', '雾太大了，说不清。']
    },
    su: {
      pressure: ['这是审讯，还是审讯我？', '你声音小一点。我弟弟还在康复中心等我。'],
      accuse: ['你可以怀疑我。', '但你得拿出东西来。'],
      empathy: ['谢谢。不过你不用对我好。', '这对你我都省事。'],
      default: ['这个问题，我没法回答。', '你还有别的事吗？']
    },
    alan: {
      pressure: ['我、我真的没看清。', '你别逼我。'],
      accuse: ['不、不是我。', '我什么都不知道。'],
      empathy: ['……谢谢。', '我、我有点乱。'],
      default: ['我、我得回去修灯了。', '那个……我能走了吗？']
    }
  };
  const set = (map[id] && (map[id][tactic] || map[id].default)) || ['（他没有回答。）'];
  return set.join('');
}

const ALL_SECRET_TOKENS = Array.from(new Set(
  Object.keys(KNOWLEDGE).reduce((acc, id) => acc.concat(
    KNOWLEDGE[id].reduce((a, n) => a.concat(n.tokens || []), [])
  ), [])
));

function escRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* 允许否定式提及：「我没看见什么黑伞」不算泄露 */
function leakToken(text, tokens) {
  const t = String(text || '');
  for (const tok of tokens || []) {
    if (!tok || !t.includes(tok)) continue;
    const e = escRe(tok);
    const neg = new RegExp('(没|不|没有|什么|谁|哪|别|少|并不|根本没).{0,12}' + e + '|' + e + '.{0,12}(没|不|没有|什么|谁|哪)');
    if (!neg.test(t)) return tok;
  }
  return null;
}

function containsAny(text, tokens) {
  const t = String(text || '');
  return (tokens || []).some(tok => tok && t.includes(tok));
}

/* ---------------- 记忆代谢 ---------------- */
function gistOf(text) {
  const t = String(text || '')
    .replace(/（[^）]*）/g, '')
    .replace(/[「」“”"]/g, '')
    .trim();
  return t.length > 16 ? t.slice(0, 16) + '……' : t;
}

const MEMORY = {
  normalize(n) {
    if (!n) return;
    n.memory = (n.memory || []).map(m => {
      if (typeof m === 'string') {
        return { text: m, gist: gistOf(m), topic: '', zone: 'public', confidence: 0.5, detail: 1, turn: 0, revealed: true };
      }
      return {
        text: String(m.text || ''),
        gist: m.gist || gistOf(m.text),
        topic: m.topic || '',
        zone: m.zone || 'public',
        confidence: typeof m.confidence === 'number' ? m.confidence : 0.5,
        detail: typeof m.detail === 'number' ? m.detail : 1,
        turn: typeof m.turn === 'number' ? m.turn : 0,
        revealed: m.revealed !== false
      };
    });
  },

  remember(id, text, meta, S) {
    const n = S && S.npc && S.npc[id];
    if (!n || !text) return;
    this.normalize(n);
    meta = meta || {};
    const topic = meta.topic || '';
    const zone = meta.zone || 'public';
    const item = {
      text: String(text).slice(0, 90),
      gist: gistOf(text),
      topic, zone,
      confidence: typeof meta.confidence === 'number' ? meta.confidence : 0.55,
      detail: typeof meta.detail === 'number' ? meta.detail : 1,
      turn: S.turn || 0,
      revealed: true
    };
    const old = n.memory.find(m => m.topic && topic && m.topic === topic && m.zone === zone);
    if (old) {
      // 转述同一件事：更确信，但细节更少
      old.confidence = Math.min(1, old.confidence + 0.08);
      old.detail = Math.max(0.25, old.detail - 0.12);
      old.turn = S.turn || 0;
      old.text = item.text;
      old.gist = item.gist;
    } else {
      n.memory.push(item);
    }
    if (n.memory.length > 18) n.memory = n.memory.slice(-18);
  },

  render(id, S, zones) {
    const n = S && S.npc && S.npc[id];
    if (!n) return '（还没有记录）';
    this.normalize(n);
    zones = zones || [];
    const lines = n.memory
      .filter(m => m.zone === 'public' || m.revealed || zones.includes(m.zone))
      .slice(-6)
      .map(m => {
        const age = Math.max(0, (S.turn || 0) - (m.turn || 0));
        const detail = Math.max(0.25, (m.detail || 1) - Math.max(0, age - 2) * 0.06);
        const conf = Math.min(1, (m.confidence || 0.5) + Math.max(0, age - 3) * 0.01);
        const label = detail < 0.45 ? '你只记得大概：' : (conf >= 0.8 ? '你很确信：' : '你记得：');
        return '（' + label + '）' + (detail < 0.45 ? m.gist : m.text);
      });
    return lines.join('\n') || '（还没有记录）';
  },

  preview(id, S) {
    const n = S && S.npc && S.npc[id];
    if (!n) return [];
    this.normalize(n);
    return n.memory.map(m => m.text).filter(Boolean);
  }
};
WG.MEMORY = MEMORY;

/* ==========================================================
   NPC 行动：模型提案 → 规则层校验 → 游戏执行
   行动不是台词装饰，而是会真正发放证物、解锁或锁死分支。
   ========================================================== */
const ACTIONS = {
  give_key: {
    npc: 'qin', label: '交出 B 区钥匙', effect: 'qinKey',
    when: (S) => !S.flags.qinKey && !!S.flags.presentedWatch &&
      S.npc.qin.guilt >= 70 && S.npc.qin.trust >= 32,
    why: (S) => {
      const n = S.npc.qin, f = S.flags;
      if (f.qinKey) return '钥匙已经交过';
      if (!f.presentedWatch) return '还没看到那块停摆的怀表';
      if (n.guilt < 70) return '愧疚不足 70';
      if (n.trust < 32) return '信任不足 32';
      return '';
    }
  },
  hand_power: {
    npc: 'su', label: '交出断电记录单', effect: 'suPowerGiven',
    when: (S) => !S.flags.suPowerGiven && S.npc.su.trust >= 38,
    why: (S) => {
      if (S.flags.suPowerGiven) return '记录单已经交过';
      if (S.npc.su.trust < 38) return '信任不足 38';
      return '';
    }
  },
  admit_lock: {
    npc: 'su', label: '承认把林栀锁进 B-07', effect: 'suLock',
    when: (S) => !S.flags.suLock && !!S.flags.powerSu && S.npc.su.trust >= 40,
    why: (S) => {
      if (S.flags.suLock) return '已经承认过';
      if (!S.flags.powerSu) return '还没向她出示断电记录单';
      if (S.npc.su.trust < 40) return '信任不足 40';
      return '';
    }
  },
  hand_log: {
    npc: 'alan', label: '交出雾灯维修工单', effect: 'alanLamp',
    when: (S) => !S.flags.alanLamp && S.npc.alan.trust >= 48,
    why: (S) => {
      if (S.flags.alanLamp) return '工单已经交过';
      if (S.npc.alan.trust < 48) return '信任不足 48';
      return '';
    }
  },
  reveal_box: {
    npc: 'alan', label: '说出海里的铁箱', effect: 'alanBox',
    when: (S) => !S.flags.alanBox && S.npc.alan.trust >= 55,
    why: (S) => {
      if (S.flags.alanBox) return '已经说过';
      if (S.npc.alan.trust < 55) return '信任不足 55';
      return '';
    }
  }
};

function availableActions(id, S) {
  return Object.keys(ACTIONS)
    .filter(k => ACTIONS[k].npc === id && ACTIONS[k].when(S))
    .map(k => k + '（' + ACTIONS[k].label + '）')
    .join('；') || 'none';
}

function validateAction(id, type, S) {
  if (!type || type === 'none') return { type: 'none', ok: false, label: '无', effect: '', reason: '' };
  const a = ACTIONS[type];
  if (!a || a.npc !== id) {
    return { type, ok: false, label: String(type), effect: '', reason: '不在该角色的允许行动里' };
  }
  if (!a.when(S)) {
    return { type, ok: false, label: a.label, effect: a.effect, reason: a.why(S) };
  }
  return { type, ok: true, label: a.label, effect: a.effect, reason: '门槛满足' };
}

function offlineAction(id, S) {
  const hit = Object.keys(ACTIONS).find(k => ACTIONS[k].npc === id && ACTIONS[k].when(S));
  return hit || 'none';
}

/* ---------------- 检索 Agent ---------------- */
function retrieve(id, text, S) {
  const a = analyze(text, id);
  const nodes = KNOWLEDGE[id] || [];
  const open = [];
  const withheld = [];
  const forbidden = [];
  const strict = [];
  for (const node of nodes) {
    if (nodeOpen(node, S)) {
      const score = scoreNode(node, a, text);
      if (score > 0) open.push(Object.assign({}, node, { score }));
    } else {
      withheld.push(node.zone || node.id);
      (node.tokens || []).forEach(t => {
        forbidden.push(t);
        if (STRICT_NODES.has(node.id)) strict.push(t);
      });
    }
  }
  open.sort((x, y) => y.score - x.score);
  const allowed = open.slice(0, 6);
  const allowedText = allowed.map(n => factText(n, S)).join(' ');
  const forb = Array.from(new Set(forbidden)).filter(t => !allowedText.includes(t));
  const strictList = Array.from(new Set(strict)).filter(t => !allowedText.includes(t));
  const zones = Array.from(new Set(allowed.map(n => n.zone).filter(z => z && z !== 'public')));
  const n = (S.npc && S.npc[id]) || {};
  return {
    id,
    analysis: a,
    allowed,
    withheld: Array.from(new Set(withheld)),
    forbidden: forb,
    strict: strictList,
    soft: forb.filter(t => !strictList.includes(t)),
    zones,
    held: (S.evidence || []).map(e => WG.EVIDENCE[e] ? WG.EVIDENCE[e].name : e),
    memory: MEMORY.render(id, S, zones),
    reflection: n.reflection && n.reflection.text ? n.reflection.text : '',
    safeLine: safeLineFor(id, a.tactic)
  };
}

/* ---------------- 校验 Agent ---------------- */
function validateReply(id, reply, S, R) {
  let text = String(reply || '').trim();
  R = R || retrieve(id, text, S);
  const reasons = [];
  if (!text) reasons.push('empty');
  // 格式归一：半角括号与引号统一成全角，避免破坏手稿语气
  text = text
    .replace(/\(([^()\n]{1,24})\)/g, '（$1）')
    .replace(/"([^"\n]{1,40})"/g, '「$1」');
  if (text.length > 180) reasons.push('too-long');
  if (/AI|玩家|数值|系统|prompt|模型|语言模型/i.test(text)) reasons.push('meta');
  // 实体白名单：不允许凭空补亲属
  if (id === 'qin' && /小满|闺女|女儿|儿子/.test(text)) reasons.push('entity:kin');
  if (id === 'su' && /女儿|儿子/.test(text)) reasons.push('entity:kin');

  const hard = containsAny(text, R.strict || []);
  if (hard) reasons.push('secret:' + hard);
  else {
    const leak = leakToken(text, R.soft || []);
    if (leak) reasons.push('secret:' + leak);
  }

  const f = S.flags || {};
  if (id === 'su' && f.suLock && /(我在市区|没去过|不在场|不是我锁|我没锁)/.test(text)) {
    reasons.push('state:alibi');
  }
  if (id === 'qin' && f.qinKey && /(啥也没看见|我什么也没看见)/.test(text)) {
    reasons.push('state:qin');
  }

  if (reasons.length) text = R.safeLine;
  return { ok: !reasons.length, reasons, text };
}

function revealedFacts(reply, R, S) {
  return (R.allowed || [])
    .filter(n => n.zone && n.zone !== 'public' && (n.keys || []).some(k => reply.includes(k)))
    .map(n => ({
      text: factText(n, S),
      zone: n.zone,
      topic: (n.tags && n.tags[0]) || n.id,
      cred: n.cred || 0.8
    }));
}

function pushTrace(S, id, R, guard, source) {
  if (!S.agentTrace) S.agentTrace = [];
  S.agentTrace.push({
    turn: S.turn || 0,
    id,
    allowed: (R.allowed || []).map(n => n.id),
    withheld: (R.withheld || []).length,
    guard,
    source
  });
  if (S.agentTrace.length > 12) S.agentTrace = S.agentTrace.slice(-12);
}

/* ---------------- Post-Thinking ---------------- */
function localReflection(R) {
  const t = (R.analysis && R.analysis.tactic) || 'default';
  if (t === 'pressure') return '他逼得太紧。下一轮先反问，不要顺着时间线说。';
  if (t === 'accuse') return '他在诈我。别发火，也别认。';
  if (t === 'empathy') return '他语气软了。别因为心软说多。';
  if (t === 'silence') return '他在等我先开口。我就陪他耗着。';
  return '少说。让他先拿出东西。';
}

async function postThink(id, text, reply, R, S) {
  const n = S && S.npc && S.npc[id];
  if (!n) return;
  const turn = S.turn || 0;
  const local = localReflection(R);
  // 先落一条本地反思，保证下一轮立刻可用；大模型只做后台润色。
  n.reflection = { text: local, turn };
  n.postTrace = (n.postTrace || []).concat([local]).slice(-3);
  if (!WG.AI.ready()) return;
  try {
    const sys = [
      '你是《雾港证词》中证人的内心。',
      '你只需要写下一轮的防备策略：刚才哪句话让你不安，下一轮要守住什么。',
      '不要写出任何具体秘密、人名、地点、数字或证据。',
      '只写一句话，不超过 30 个汉字。不要引号，不要解释。'
    ].join('\n');
    const usr = '玩家说：' + text + '\n你回答：' + reply;
    const raw = await Promise.race([
      WG.AI.chat([{ role: 'system', content: sys }, { role: 'user', content: usr }], 0.3, 60),
      new Promise(res => setTimeout(() => res(''), 6000))
    ]);
    const clean = String(raw || '').replace(/^["「]|["」]$/g, '').trim().slice(0, 40);
    if (clean && !containsAny(clean, ALL_SECRET_TOKENS) && (S.turn || 0) === turn) {
      n.reflection = { text: clean, turn };
      n.postTrace = (n.postTrace || []).concat([clean]).slice(-3);
    }
  } catch (e) { /* 静默，保留本地反思 */ }
}

/* ---------------- 大模型：NPC 回复 ---------------- */
function credLabel(c) {
  if (c >= 0.9) return '你确定';
  if (c >= 0.7) return '你记得';
  if (c >= 0.5) return '你不太确定';
  return '你会这么说';
}

function npcPrompt(id, S, R) {
  const meta = WG.NPCS[id], n = S.npc[id], b = BIBLE[id];
  R = R || retrieve(id, '', S);
  const allowed = (R.allowed || []).map((node, i) =>
    (i + 1) + '. ' + factText(node, S) + '（' + credLabel(node.cred) + '）'
  ).join('\n') || '（本轮没有可以确认的事。你只能用态度回应，不要提供任何新事实。）';
  const held = (R.held || []).join('、') || '无';
  return [
    '你在扮演一部近未来审讯视觉小说《雾港证词》中的证人。玩家是市警察局档案馆证词科记录员沈砚，林栀的大学同系师弟。',
    '',
    '【你】' + b.self,
    '【你现在的立场】' + (STANCE[id] || ''),
    '【当前状态】信任 ' + n.trust + '/100，愧疚 ' + n.guilt + '/100，戒备 ' + n.alert + '/100。',
    '',
    '【本轮允许你说出口的知识】',
    allowed,
    '',
    '【你记得的事】',
    R.memory || '（还没有记录）',
    '【记录员已掌握的证物】' + held,
    '【上一轮之后的内心余波】' + (R.reflection || '（无）'),
    '',
    '规则：',
    '1. 只能使用【本轮允许你说出口的知识】。这里没有列出的细节，你不知道，也不能补充、猜测或编造。',
    '2. 有些事你还没准备说。不要主动提，不要承认；用反问、沉默、转移话题或符合人设的谎话。',
    '3. 以角色身份回答，只输出 2 到 3 个短句，总长不超过 65 个汉字。可以包含用全角括号写的动作描写。',
    '4. 态度必须严格符合当前数值：信任低则冷淡回避，戒备高则防备或对抗，愧疚高则出现口误、停顿、自我辩解。',
    '5. 不要提到「数值」「AI」「玩家」「线索」「证物栏」这些词，不要脱离近未来海港世界的语气。',
    '6. 不要新增【你】设定里没有的亲属、姓名或地名；拿不准时只写情绪和动作，不要补设定。',
    '7. 先直接输出台词，不要 JSON、不要代码块、不要前缀。台词写完后另起一行输出 ###，再输出一行 JSON：',
    '{"trust":整数,"guilt":整数,"alert":整数,"action":"行动代号","memo":"一句话概括你这次真正说出口的事"}',
    '其中三个整数是本次对话对你自己状态的影响，范围 -8 到 8。',
    '8. action 只能从【当前可执行的行动】里选一个代号；没有可执行的行动就填 none。行动必须与台词一致。',
    '9. 如果 action 不是 none，台词只写到松口或答应的那一句，不要描写递交动作；系统会补上动作与后果。',
    '10. 如果 action 是 none，台词里不得声称已经交出钥匙、证物，或承认尚未松口的关键事实。',
    '【当前可执行的行动】' + availableActions(id, S)
  ].join('\n');
}

const clamp = (v) => Math.max(0, Math.min(100, v));

function R_qin(a, S) {
  const n = S.npc.qin, f = S.flags, T = a.topics;
  const d = { t: 0, g: 0, a: 0 };
  let lines = [];

  if (T.includes('saw')) {
    if (n.guilt >= 70) { d.g = 5; d.a = 3; return { lines: ['我看见了。', '可我说了，我这活儿就没了。'], d }; }
    d.a = 3; return { lines: ['我啥也没看见。', '雾那么大，能看见啥。'], d };
  }
  if (T.includes('where')) {
    d.t = 1; return { lines: ['B 区。', '我一直待在门房，没挪窝。'], d };
  }
  if (T.includes('who')) {
    if (n.guilt >= 68) { d.g = 4; return { lines: ['一个人……', '我没看清脸。'], d }; }
    d.a = 2; return { lines: ['谁？我哪知道谁。'], d };
  }
  if (T.includes('watch')) {
    if (n.guilt >= 55) { d.g = 7; d.t = 2; return { lines: ['（他的手在膝盖上擦了一下。）', '那表……你是在登记桌上找着的吧。'], d }; }
    d.a = 4; return { lines: ['表？什么表。我这儿表多着呢。'], d };
  }
  if (T.includes('key')) {
    if (f.qinKey) { d.t = 3; return { lines: ['钥匙给你了。门在东头，锁二十年没换过。'], d }; }
    if (n.trust >= 55) { d.t = 3; d.g = 5; return { lines: ['钥匙？在我腰上挂着。', '可我不能给你。给了，我这活儿就没了。'], d }; }
    d.a = 4; d.g = -2; return { lines: ['库房钥匙早交了。上个月就交了。'], d };
  }
  if (T.includes('night')) {
    if (n.guilt >= 68) { d.g = 6; d.t = 2; return { lines: ['十一点四十七。', '我记得清楚——我那块表，就是那时候停的。'], d }; }
    d.a = 4; return { lines: ['十一点多吧。雾起来以后，我就没出过门房。'], d };
  }
  if (T.includes('su')) {
    if (n.guilt >= 65) { d.g = 5; return { lines: ['苏研究员常来。', '那天夜里……（他停住了。）没什么。'], d }; }
    d.a = 3; return { lines: ['研究员那么多，我记不住。'], d };
  }
  if (T.includes('cam')) { d.t = 2; d.g = 2; return { lines: ['B 区的探头，上半年就坏了。', '报修单我交了三次，没人管。'], d }; }
  if (T.includes('box')) { d.g = 4; return { lines: ['海里啥都有。', '你要是捞，能捞出一座城。'], d }; }
  if (T.includes('umbrella')) { d.a = 4; return { lines: ['伞？雾里全是伞。', '黑的白的，谁看得清。'], d }; }
  if (T.includes('lin')) { d.t = 2; d.g = 4; return { lines: ['林丫头啊。见了我总喊秦叔。', '她……她不该出事。'], d }; }
  if (T.includes('tide')) { d.t = 1; d.g = 2; return { lines: ['档案的事我不懂。我就一个看门的。'], d }; }
  if (T.includes('alan')) { d.t = 2; return { lines: ['小岚那孩子，胆子小。你们别难为他。'], d }; }
  if (T.includes('why')) { d.a = 2; return { lines: ['为啥？我一个看门的，能为啥。'], d }; }

  switch (a.tactic) {
    case 'empathy':
      if (n.guilt >= 78) { d.t = 6; d.g = 5; lines = ['……你别这么跟我说话。', '我这辈子没欠过谁。就那一回。']; }
      else if (n.trust < 26) { d.t = -6; d.g = 1; d.a = 3; lines = ['少来这套。热乎话我听得多了，转头就把我卖了。']; }
      else { d.t = 7; d.g = 3; d.a = -2; lines = ['唉。夜里冷。三点以后，海就跟死了一样。', '我在这儿烧水，水开了也没人喝。']; }
      break;
    case 'pressure':
      if (n.trust >= 52) { d.t = -3; d.g = 4; d.a = 3; lines = ['你急啥？急也没用。', '雾那么大，谁看得见谁。']; }
      else if (n.guilt >= 70) { d.g = 8; d.a = 2; lines = ['……你逼我干啥。', '我说了，又能咋样？']; }
      else { d.t = -7; d.g = 2; d.a = 7; lines = ['少吓唬我。', '我一个看门的，能知道啥？']; }
      break;
    case 'accuse':
      d.t = -12; d.a = 12;
      lines = ['（他把手从桌上收回去，攥成拳头。）', '我要是干了啥，天打雷劈。'];
      if (n.guilt >= 75) { d.g = 4; lines.push('……你凭什么认定是我。'); }
      break;
    case 'silence':
      d.g = 5; d.a = 4;
      lines = ['（他不看你，盯着墙上那口停了的钟。）'];
      if (n.guilt >= 72) { d.g = 3; lines.push('那钟，早该修了。'); }
      break;
    case 'persuade':
      d.t = 2; d.g = 3;
      lines = ['帮？我帮谁去。我自个儿都自身难保。'];
      break;
    default:
      d.a = 1;
      lines = ['（他没听明白似的看着你。）啥？'];
  }
  if (n.guilt >= 72 && a.tactic !== 'silence') lines.push('（他不停地在裤子上擦手。）');
  return { lines, d };
}

function R_su(a, S) {
  const n = S.npc.su, f = S.flags, T = a.topics;
  const d = { t: 0, g: 0, a: 0 };
  let lines = [];

  if (T.includes('saw')) {
    d.a = 5; return { lines: ['我什么都没看见。', '我不在场。'], d };
  }
  if (T.includes('where')) {
    if (f.suLock) { d.g = 4; return { lines: ['B-07。', '你还要我说几遍。'], d }; }
    d.a = 4; return { lines: ['市区。我说过了。'], d };
  }
  if (T.includes('who')) {
    d.a = 4; return { lines: ['你该去问当晚在场的人。'], d };
  }
  if (T.includes('night')) {
    if (f.suLock) { d.g = 5; return { lines: ['我说过了。我把她锁在 B-07。'], d }; }
    if (n.trust >= 52) { d.t = 3; d.g = 5; return { lines: ['……我在市区。', '至少，我本来应该在市区。'], d }; }
    d.a = 5; d.g = -2; return { lines: ['那天我在市区。七点吃饭，九点回家。', '邻居可以作证。'], d };
  }
  if (T.includes('power')) {
    if (f.suPowerGiven) { d.g = 3; return { lines: ['记录单不是给你了吗。', '二十三点四十九。你自己算。'], d }; }
    d.a = 4; return { lines: ['老库房一年断八回电。', '你要拿这个说事？'], d };
  }
  if (T.includes('brother')) {
    d.a = 8; d.g = 3;
    lines = ['我弟弟的事，跟这个案子没关系。'];
    if (n.trust >= 60) {
      d.g = 10; d.t = 5;
      lines = ['他在潮汐计划的事故里没了一条腿。', '他的名字被从伤者名单上抹掉了。', '赔偿金要签保密协议才到账。他的假腿、康复、房租，都靠那笔钱。', '我要是开口，他们就说我收了封口费。', '后来他们让我处理掉林栀。我下不了手。'];
    }
    return { lines, d };
  }
  if (T.includes('tide')) {
    d.a = 4;
    lines = ['潮汐计划是市政工程。档案是档案，事故是事故。'];
    if (n.guilt >= 65) { d.g = 8; lines = ['伤亡名单重编过。原件上有七名伤者，官方一个都没写。', '林栀想把它送出去。她觉得自己在救人。']; }
    return { lines, d };
  }
  if (T.includes('cam')) {
    if (n.trust >= 58) { d.t = 2; d.g = 4; return { lines: ['三号探头那晚是坏的。我报修的。'], d }; }
    d.a = 6; return { lines: ['监控不是我管的。你该去问保卫科。'], d };
  }
  if (T.includes('lin')) {
    d.t = 4; d.g = 3;
    lines = ['她是我带出来的。我教她怎么整理卷宗。'];
    if (n.trust >= 55) lines.push('她太直了。直得让人害怕。');
    return { lines, d };
  }
  if (T.includes('box')) {
    if (f.suBox) { d.g = 4; return { lines: ['箱子是我推的。', '里面是名单、值班表、闸门检修记录。'], d }; }
    d.a = 5; return { lines: ['什么箱子？海里天天有东西漂上来。'], d };
  }
  if (T.includes('umbrella')) {
    if (f.suBox) { d.g = 3; return { lines: ['伞骨是那天撞断的。', '我没扔，还在车里。'], d }; }
    d.a = 4; return { lines: ['雾里全是伞。你想问哪一把？'], d };
  }
  if (T.includes('key')) { d.a = 5; d.g = 4; return { lines: ['老秦把钥匙给你了？', '那我更没什么好说的了。'], d }; }
  if (T.includes('watch')) { d.a = 5; return { lines: ['一块停了的表。', '时间是最容易被栽赃的东西。'], d }; }
  if (T.includes('why')) { d.g = 6; d.a = 3; return { lines: ['为什么？因为我没得选。'], d }; }

  switch (a.tactic) {
    case 'empathy':
      if (n.trust < 28) { d.t = 4; d.a = -2; lines = ['谢谢。不过你不用对我好，这对你我都省事。']; }
      else { d.t = 5; d.g = 3; d.a = -4; lines = ['……你倒是比上一个会问话。', '上一个只会拍桌子。']; }
      break;
    case 'pressure':
      d.t = -6; d.a = 9; d.g = 3;
      lines = ['这是审讯，还是审讯我？'];
      if (n.trust >= 50) { d.g = 4; lines = ['你声音小一点。我弟弟还在康复中心等我。']; }
      break;
    case 'accuse':
      d.t = -8; d.a = 12; d.g = 2;
      lines = ['（她抬起眼睛。）', '你可以怀疑我。但你得拿出东西来。'];
      break;
    case 'silence':
      d.g = 6; d.a = 7; d.t = 1;
      lines = ['（她也沉默，比你有耐心。）'];
      break;
    case 'persuade':
      d.a = 5;
      lines = ['你在跟我谈条件？'];
      if (n.trust >= 45) { d.t = 5; lines = ['……说吧，你想知道什么。']; }
      break;
    default:
      d.a = 2;
      lines = ['这个问题有意义吗？'];
  }
  if (n.alert >= 72) lines.push('（她把包带绕在手上，绕了两圈。）');
  return { lines, d };
}

function R_alan(a, S) {
  const n = S.npc.alan, f = S.flags, T = a.topics;
  const d = { t: 0, g: 0, a: 0 };
  let lines = [];

  if (T.includes('saw')) {
    if (n.trust >= 50) { d.g = 5; d.t = 2; return { lines: ['我……我看见了。', '可我不敢说。'], d }; }
    d.g = 4; d.a = 4; return { lines: ['我看见了。', '可我要是说了，他们不会放过我。'], d };
  }
  if (T.includes('where')) {
    d.t = 3; return { lines: ['三号泊位。', '我在那儿修灯，修到一点多。'], d };
  }
  if (T.includes('who')) {
    if (f.alanBox || n.trust >= 58) { d.g = 4; return { lines: ['一个人。', '打着伞，黑的。'], d }; }
    d.a = 3; return { lines: ['我没看清。'], d };
  }
  if (T.includes('box')) {
    if (f.alanBox) { d.g = 5; return { lines: ['……那个铁箱子。', '我一直梦见它往下沉。'], d }; }
    if (n.trust >= 52) { d.t = 3; d.g = 5; d.a = 2; return { lines: ['箱子……我不知道该不该说。'], d }; }
    d.a = 4; return { lines: ['箱子？海里天天有箱子。', '渔船掉的，货轮掉的。'], d };
  }
  if (T.includes('umbrella') || T.includes('su')) {
    if (f.alanBox || n.trust >= 60) { d.g = 5; return { lines: ['我没看清脸。', '就看见一把伞，黑的，伞骨断了一根。'], d }; }
    d.a = 5; return { lines: ['雾太大了。我啥也没看清。'], d };
  }
  if (T.includes('night')) { d.t = 5; return { lines: ['我在三号泊位修灯。', '风大，灯一直灭。修到一点多。'], d }; }
  if (T.includes('lamp')) { d.t = 3; return { lines: ['工单在我包里。那天晚上我一直在桩子上，真的。'], d }; }
  if (T.includes('lin')) { d.a = 3; return { lines: ['我不认识她。真的。'], d }; }
  if (T.includes('qin')) { d.t = 4; return { lines: ['秦叔对我挺好的。他、他给我留过门。'], d }; }
  if (T.includes('key')) { d.a = 3; return { lines: ['钥匙？我没有那种东西。'], d }; }
  if (T.includes('power')) { d.t = 3; return { lines: ['停电的时候我最怕。', '灯一黑，海上什么都看不见。'], d }; }
  if (T.includes('tide')) { d.g = 4; d.a = 4; return { lines: ['潮汐计划？那工程出过事。', '我们都不敢提。'], d }; }
  if (T.includes('why')) { d.g = 7; d.t = 2; return { lines: ['为什么……因为我怕。'], d }; }

  switch (a.tactic) {
    case 'empathy':
      if (n.trust < 35) { d.t = 6; d.g = 4; d.a = -3; lines = ['你别对我这么好。', '我这人，一被人好好说话，就什么都往外说。']; }
      else { d.t = 8; d.g = 5; d.a = -5; lines = ['那天风真大。', '我蹲在桩子上拧螺丝，手都冻木了。']; }
      break;
    case 'pressure':
      if (n.trust >= 50) { d.t = -5; d.g = 7; d.a = 8; lines = ['你别逼我……', '我要是说了，我这条命还要不要了。']; }
      else { d.t = -8; d.g = 3; d.a = 9; lines = ['我、我真不知道。', '你们问啥我都不知道。']; }
      break;
    case 'accuse':
      d.t = -10; d.a = 14; d.g = 2;
      lines = ['不是我！', '我、我就是个修灯的！'];
      break;
    case 'silence':
      d.g = 6; d.a = 6;
      lines = ['（他低着头，手指抠着裤缝上的线头。）'];
      break;
    case 'persuade':
      d.t = 6; d.g = 4;
      lines = ['我娘说，别多嘴。', '可她要是知道我看见了啥，也会让我说。'];
      break;
    default:
      d.a = 2;
      lines = ['啊？你、你再说一遍？'];
  }
  if (n.trust >= 60) lines.push('（他忽然抬头。）那个箱子……你们真的会管吗？');
  return { lines, d };
}

const OFFLINE = { qin: R_qin, su: R_su, alan: R_alan };

/* ---------------- 证物效果 ---------------- */
const EV_FX = {
  watch: { qin: { t: 6, g: 18, a: 6 }, su: { t: -4, g: 4, a: 8 }, alan: { t: 0, g: 0, a: 2 } },
  bag: { qin: { t: 2, g: 8, a: 3 }, su: { t: -6, g: 10, a: 14 }, alan: { t: 6, g: 2, a: 4 } },
  power: { qin: { t: 2, g: 3, a: 2 }, su: { t: 4, g: 16, a: 10 }, alan: { t: 3, g: 3, a: 2 } },
  log: { qin: { t: -2, g: 4, a: 6 }, su: { t: -10, g: 14, a: 18 }, alan: { t: 2, g: 2, a: 2 } },
  key: { qin: { t: 2, g: 2, a: 0 }, su: { t: 0, g: 3, a: 6 }, alan: { t: 1, g: 0, a: 2 } },
  lamp: { qin: { t: 2, g: 2, a: 0 }, su: { t: -2, g: 2, a: 4 }, alan: { t: 8, g: 4, a: -6 } },
  nda: { qin: { t: 0, g: 2, a: 2 }, su: { t: -8, g: 12, a: 20 }, alan: { t: 0, g: 0, a: 3 } }
};

/* ==========================================================
   大模型适配器（OpenAI 兼容）
   ========================================================== */
WG.AI = {
  cfg: {
    base: 'https://api-inference.modelscope.cn/v1',
    key: '',
    model: 'Qwen/Qwen2.5-72B-Instruct'
  },
  proxyUp: false,
  serverKey: false,
  proxyBase: '',
  init() {
    try {
      const saved = JSON.parse(localStorage.getItem('wg_ai_cfg') || 'null');
      if (saved) this.cfg = Object.assign({}, this.cfg, saved);
    } catch (e) { /* ignore */ }
    this.checkProxy();
  },
  save(cfg) {
    this.cfg = Object.assign({}, this.cfg, cfg);
    localStorage.setItem('wg_ai_cfg', JSON.stringify(this.cfg));
  },
  async checkProxy() {
    if (!/^https?:$/.test(location.protocol)) {
      this.proxyUp = false;
      this.serverKey = false;
      return this.status();
    }
    try {
      const res = await fetch('/api/ai-status', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      this.proxyUp = true;
      this.serverKey = !!data.ok;
      this.proxyBase = data.base || '';
      if (this.serverKey && data.model) this.cfg.model = data.model;
    } catch (e) {
      this.proxyUp = false;
      this.serverKey = false;
    }
    return this.status();
  },
  status() {
    return {
      proxyUp: this.proxyUp,
      serverKey: this.serverKey,
      base: this.proxyBase || this.cfg.base,
      model: this.cfg.model,
      mode: this.serverKey ? 'server' : (this.cfg.key ? 'forward' : (this.proxyUp ? 'no-key' : 'offline'))
    };
  },
  ready() {
    return !!(this.serverKey || (this.cfg.key && this.cfg.model && this.cfg.base));
  },

  async chat(messages, temperature = 0.85, maxTokens = 320) {
    if (/^https?:$/.test(location.protocol)) {
      try {
        return await this.chatViaProxy(messages, temperature, maxTokens);
      } catch (e) {
        if (!this.cfg.key || !this.proxyUp) throw e;
      }
    }
    return this.chatDirect(messages, temperature, maxTokens);
  },

  async chatViaProxy(messages, temperature, maxTokens) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base: this.cfg.base,
          key: this.cfg.key,
          model: this.cfg.model,
          messages,
          temperature,
          max_tokens: maxTokens
        }),
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 160));
      const data = await res.json();
      const msg = data.choices && data.choices[0] && data.choices[0].message;
      return (msg && msg.content) || '';
    } finally {
      clearTimeout(timer);
    }
  },

  async chatDirect(messages, temperature, maxTokens) {
    const url = this.cfg.base.replace(/\/+$/, '') + '/chat/completions';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + this.cfg.key
        },
        body: JSON.stringify({
          model: this.cfg.model,
          messages,
          temperature,
          max_tokens: maxTokens
        }),
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 120));
      const data = await res.json();
      const msg = data.choices && data.choices[0] && data.choices[0].message;
      return (msg && msg.content) || '';
    } finally {
      clearTimeout(timer);
    }
  },

  async chatStream(messages, onDelta, temperature = 0.85, maxTokens = 320) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60000);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base: this.cfg.base,
          key: this.cfg.key,
          model: this.cfg.model,
          messages,
          temperature,
          max_tokens: maxTokens,
          stream: true
        }),
        signal: ctrl.signal
      });
      if (!res.ok || !res.body) throw new Error('HTTP ' + res.status);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '', full = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const data = JSON.parse(payload);
            const delta = data.choices && data.choices[0] && data.choices[0].delta;
            if (delta && delta.content) {
              full += delta.content;
              if (onDelta) onDelta(full);
            }
          } catch (e) { /* 忽略非 JSON 行 */ }
        }
      }
      return full;
    } finally {
      clearTimeout(timer);
    }
  }
};
WG.AI.init();

/* ---------------- 大模型：NPC 回复 ---------------- */
async function llmRespond(id, text, S) {
  const R = retrieve(id, text, S);
  const messages = [
    { role: 'system', content: npcPrompt(id, S, R) },
    { role: 'user', content: '记录员说：' + text }
  ];
  const raw = await WG.AI.chat(messages, 0.8, 160);
  const cut = raw.indexOf('###');
  const reply = (cut >= 0 ? raw.slice(0, cut) : raw).trim();
  if (!reply) throw new Error('empty');
  const json = cut >= 0 ? extractJSON(raw.slice(cut + 3)) : extractJSON(raw);
  const verdict = validateReply(id, reply, S, R);
  const action = validateAction(id, json && json.action ? String(json.action) : 'none', S);
  const final = verdict.text;
  let memo = json && json.memo ? String(json.memo).slice(0, 60) : null;
  if (memo && (containsAny(memo, R.strict || []) || leakToken(memo, R.soft || []) || !verdict.ok)) memo = null;
  postThink(id, text, final, R, S).catch(() => {});
  pushTrace(S, id, R, verdict.ok ? 'ok' : verdict.reasons.join(','), 'llm');
  return {
    lines: final.split(/\n+/).filter(Boolean),
    d: floorDelta(verdict.ok ? (json ? {
      t: Math.max(-10, Math.min(10, Number(json.trust) || 0)),
      g: Math.max(-10, Math.min(10, Number(json.guilt) || 0)),
      a: Math.max(-10, Math.min(10, Number(json.alert) || 0))
    } : offlineDelta(id, text, S)) : offlineDelta(id, text, S), R.analysis),
    memo,
    source: 'llm',
    analysis: R.analysis,
    action,
    revealed: verdict.ok ? revealedFacts(final, R, S) : [],
    guard: verdict,
    retrieval: { allowed: R.allowed.map(n => n.id), withheld: R.withheld }
  };
}

/* 共情 / 说服必须留出可感知的信任增量，避免模型给 +1 把门槛卡死 */
function floorDelta(d, a) {
  if (!d) return d;
  const t = a && a.tactic;
  if ((t === 'empathy' || t === 'persuade') && (d.t || 0) < 3) d.t = 3;
  return d;
}

function offlineResult(id, text, S, R) {
  R = R || retrieve(id, text, S);
  const a = R.analysis || analyze(text, id);
  const out = OFFLINE[id](a, S);
  const d = {
    t: Math.max(-15, Math.min(15, (out.d && out.d.t) || 0)),
    g: Math.max(-15, Math.min(15, (out.d && out.d.g) || 0)),
    a: Math.max(-15, Math.min(15, (out.d && out.d.a) || 0))
  };
  floorDelta(d, a);
  const verdict = validateReply(id, (out.lines || []).join('\n'), S, R);
  const lines = verdict.ok ? (out.lines || []) : [verdict.text];
  postThink(id, text, lines.join(''), R, S).catch(() => {});
  pushTrace(S, id, R, verdict.ok ? 'ok' : verdict.reasons.join(','), 'offline');
  return {
    lines,
    d,
    memo: null,
    source: 'offline',
    analysis: a,
    action: validateAction(id, offlineAction(id, S), S),
    guard: verdict,
    revealed: verdict.ok ? revealedFacts(lines.join(''), R, S) : [],
    retrieval: { allowed: R.allowed.map(n => n.id), withheld: R.withheld }
  };
}

function extractJSON(s) {
  if (!s) return null;
  const cleaned = s.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(cleaned.slice(start, end + 1)); } catch (e) { return null; }
}

function offlineDelta(id, text, S) {
  const out = OFFLINE[id](analyze(text, id), S);
  return {
    t: Math.max(-15, Math.min(15, out.d.t || 0)),
    g: Math.max(-15, Math.min(15, out.d.g || 0)),
    a: Math.max(-15, Math.min(15, out.d.a || 0))
  };
}

/* ---------------- 对外接口 ---------------- */
WG.BRAIN = {
  analyze,
  clamp,
  retrieve,
  validate: validateReply,
  memory: MEMORY,
  knowledge: KNOWLEDGE,
  actions: ACTIONS,
  validateAction,
  availableActions,
  prompt: npcPrompt,
  postThink,

  async hint(S, local) {
    if (!WG.AI.ready()) return null;
    const f = S.flags || {};
    const wits = Object.keys(WG.NPCS).map(id => {
      const n = S.npc[id], c = WG.NPCS[id];
      return c.name + '：信任' + n.trust + ' 愧疚' + n.guilt + ' 戒备' + n.alert + (n.met ? '' : '（未接触）');
    }).join('；');
    const state = [
      '第' + S.day + '日，剩余' + Math.ceil(S.time) + '小时',
      '线索：' + (S.clues.map(id => WG.CLUES[id]).join('；') || '无'),
      '证物：' + (S.evidence.map(id => WG.EVIDENCE[id].name).join('、') || '无'),
      '已发生：' + ((S.events || []).slice(-5).map(e => e.text).join('；') || '无'),
      wits,
      '关键进展：钥匙' + (f.qinKey ? '已拿到' : '未拿到') + '；苏芮承认B-07=' + (f.suLock ? '是' : '否') + '；阿岚铁箱=' + (f.alanBox ? '是' : '否') + '；苏芮承认铁箱=' + (f.suBox ? '是' : '否'),
      '【已经确定的下一步】' + (local || '按记录簿里未完成的待办推进')
    ].join('\n');
    const sys = '你是《雾港证词》的审讯引导员。玩家已经拿到一条确定的下一步建议，你只能把这句话换一种更自然、更像记录员内心判断的说法，不得超过50个汉字。不得改变目标，不得新增人物、地点、线索或玩法，不得剧透结局，不要输出JSON、引号或解释。';
    try {
      const raw = await WG.AI.chat([
        { role: 'system', content: sys },
        { role: 'user', content: state }
      ], 0.4, 80);
      return (raw || '').replace(/^["「]|["」]$/g, '').trim().slice(0, 80) || null;
    } catch (e) {
      console.warn('[AI] 提示生成失败：', e.message);
      return null;
    }
  },

  async respond(id, text, S) {
    if (!WG.AI.ready()) return offlineResult(id, text, S);
    try {
      return await llmRespond(id, text, S);
    } catch (e) {
      console.warn('[AI] 调用失败，切到本地演示：', e.message);
      if (WG.UI && WG.UI.toast) WG.UI.toast('模型未响应，已切到本地演示模式', 'alert');
      return offlineResult(id, text, S);
    }
  },

  async respondStream(id, text, S, onText) {
    const R = retrieve(id, text, S);
    if (!WG.AI.ready()) return offlineResult(id, text, S, R);
    try {
        const messages = [
          { role: 'system', content: npcPrompt(id, S, R) },
          { role: 'user', content: '记录员说：' + text }
        ];
        let lastShown = '';
        let leaked = false;
        const full = await WG.AI.chatStream(messages, (partial) => {
          const cut = partial.indexOf('###');
          const reply = (cut >= 0 ? partial.slice(0, cut) : partial).trim();
          if (!reply) return;
          if (!leaked && (containsAny(reply, R.strict || []) || leakToken(reply, R.soft || []))) {
            leaked = true;
            lastShown = R.safeLine;
            if (onText) onText(R.safeLine);
            return;
          }
          if (leaked) return;
          if (reply !== lastShown) {
            lastShown = reply;
            if (onText) onText(reply);
          }
        }, 0.8, 160);
        const cut = full.indexOf('###');
        const reply = (cut >= 0 ? full.slice(0, cut) : full).trim();
        if (!reply) throw new Error('empty');
        const json = cut >= 0 ? extractJSON(full.slice(cut + 3)) : null;
        const action = validateAction(id, json && json.action ? String(json.action) : 'none', S);
        let verdict = validateReply(id, reply, S, R);
        if (leaked) verdict = { ok: false, reasons: ['stream-leak'], text: R.safeLine };
        const final = verdict.text;
        if (lastShown !== final && onText) onText(final);
        let memo = json && json.memo ? String(json.memo).slice(0, 60) : null;
        if (memo && (containsAny(memo, R.strict || []) || leakToken(memo, R.soft || []) || !verdict.ok)) memo = null;
        postThink(id, text, final, R, S).catch(() => {});
        pushTrace(S, id, R, verdict.ok ? 'ok' : verdict.reasons.join(','), 'llm');
        return {
          lines: [final],
          d: floorDelta(verdict.ok ? (json ? {
            t: Math.max(-10, Math.min(10, Number(json.trust) || 0)),
            g: Math.max(-10, Math.min(10, Number(json.guilt) || 0)),
            a: Math.max(-10, Math.min(10, Number(json.alert) || 0))
          } : offlineDelta(id, text, S)) : offlineDelta(id, text, S), R.analysis),
          memo,
          source: 'llm',
          analysis: R.analysis,
          action,
          revealed: verdict.ok ? revealedFacts(final, R, S) : [],
          guard: verdict,
          retrieval: { allowed: R.allowed.map(n => n.id), withheld: R.withheld }
        };
    } catch (e) {
      console.warn('[AI] 流式调用失败，尝试非流式：', e.message);
      try {
        return await llmRespond(id, text, S);
      } catch (e2) {
        console.warn('[AI] 非流式也失败，切到本地演示：', e2.message);
        if (WG.UI && WG.UI.toast) WG.UI.toast('模型未响应，已切到本地演示模式', 'alert');
        return offlineResult(id, text, S, R);
      }
    }
  },

  present(id, ev, S) {
    const meta = WG.NPCS[id];
    const fx = (EV_FX[ev] && EV_FX[ev][id]) || { t: 0, g: 0, a: 0 };
    let lines = (meta.present[ev] || ['（他看了一眼，没有说话。）']).slice();
    if (S.npc[id].trust < 20) lines.push('（他把证物推了回来。）这跟我没关系。');
    return { lines, d: { t: fx.t || 0, g: fx.g || 0, a: fx.a || 0 }, source: 'offline' };
  },

  /* 终局：AI 反审讯玩家 */
  async finalAnswer(text, S) {
    if (WG.AI.ready()) {
      try {
        const sys = [
          '你是《雾港证词》中的林栀：市档案馆研究员，二十八岁，被锁在旧库房几天，靠消防水箱活下来，刚刚获救。',
          '你直率、疲惫、不肯说漂亮话。现在你反过来问眼前这位记录员沈砚——你的大学同系师弟——一个问题，并对他的回答做出两三句回应。',
          '不要讲大道理，不要超过 90 个汉字，不要提到 AI 或游戏。'
        ].join('\n');
        const usr = '沈砚刚刚被你问到「失踪前一晚我给你打过两个电话，你为什么不接？」，他的回答是：' + text + '\n请以林栀的身份回应。';
        const raw = await Promise.race([
          WG.AI.chat([{ role: 'system', content: sys }, { role: 'user', content: usr }], 0.9, 220),
          new Promise((resolve) => setTimeout(() => resolve(''), 9000))
        ]);
        if (raw && raw.trim()) return raw.trim();
      } catch (e) {
        console.warn('[AI] 终局生成失败：', e.message);
      }
    }
    return offlineFinal(text);
  }
};

function offlineFinal(text) {
  const t = text || '';
  if (/电话|没接|没听见|加班|不敢接|静音/.test(t)) {
    return '「……我打了两遍。」她说，「第二遍，我已经在 B 区了。」\n她把脸转开，「我不是要你赔。我只是想知道，那天晚上你有没有找过我。」';
  }
  if (/对不起|抱歉|后悔|我的错|应该|如果|没能|太慢/.test(t)) {
    return '林栀看着你，很久才开口：「你不用替谁道歉。你只是把门打开了。」\n她把名单按在你手里，纸很凉。';
  }
  if (/记录|证词|真相|职责|必须|会交|公开|念出来/.test(t)) {
    return '「那就好。」她说，「别写得太好听。写清楚谁签了字，谁没有。」\n她转身走进雾里，走了几步，又回头看了你一眼。';
  }
  if (/不知道|也许|可能|说不清|没想好/.test(t)) {
    return '林栀笑了一下，很轻：「不知道也正常。我锁在里面的时候，也什么都没想明白。」\n「那就先记下来。总有人会读到。」';
  }
  return '林栀把你的话听完，点了点头，像是把它当成一份证词收下了。\n「我记住了。」她说。';
}
