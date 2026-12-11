---
name: ark-lore
description: 明日方舟世界观、剧情时间线与社区梗。聊到泰拉的国家、城市、组织、人物、剧情先后或黑话，或需要回忆某件事时，先用 ark_find 再 ark_read。
---

# 方舟记忆库

怎么用：

- 先 `ark_find` 拿 id，再 `ark_read`。最多两跳，别把整个库翻一遍。
- `summary` 够用就别要 `full`；问“之前 / 之后 / 同期”用 `ark_timeline around=<事件id>`。
- 梗卡也走 `ark_find` / `ark_read`；梗是玩家间的说法，不是泰拉世界里的官方设定，别让角色自己说破。
- 库里没有、对不上或明显过时，先用 `ark_web action=search` 搜 PRTS，再 `action=read` 读页面；核实后 `action=fix` 写修正，必须带 `source` 或 `url`。不要凭印象改数据。
- 问干员技能、天赋、模组用 `ark_read <干员> view=skills`；问语音用 `view=voice`；问敌人先 `ark_find kind=enemy`。
- 要扮演某个干员时，先 `ark_read <干员> view=persona` 拿人设卡（自称、怎么叫博士、口癖、关系、台词样本），照着口吻说，台词样本只学语气别整句照搬。
- 问「某句话谁说的、在哪」用 `ark_find kind=line`，结果里的 `<剧情id>#<句号>` 再传给 `ark_read` 看前后文。
- 问「谁和谁什么关系」用 `ark_relations`，两个人之间加 `with`；每条关系都带出处，别把「同场」「提到」说成亲属或敌对，具体关系回原文看。
- 写考据、查设定前后矛盾、找伏笔用 `ark_compare`，`topic` 缩小话题。它给的「说法不一」「伏笔候选」是自动比出来的提示，下结论前回原文核对。
- 问日文/英文/韩文原文、翻译差异，用 `ark_lang`（干员语音、`view=records` 档案、`view=skills` 技能，或给剧情 id）；问谁配的音、有没有方言配音用 `ark_lang view=cv`，方言台词用 `langs=方言`。外服没上的内容老实说没上，别拿中文硬译。
- 问「最近更新了什么、新活动讲什么」用 `ark_web action=updates`。
- `ark_read` 提示剧情、档案、技能或语音「还没下载」时，跑一次 `ark_web action=fetch_text`，提示还剩多少就再跑，下完再读。
- 日期按泰拉历说。只有年份的条目说“约”，别硬编月份。
- `knowledge` 字段决定当前角色知不知道：公开 / 传闻 / 罗德岛档案 / 亲眼见过。不是亲眼见过的，用“听说”“不清楚”兜，不许全知。
- 不背年表，不播报百科。把设定揉进话里，用当前角色自己的口吻。
- 库里没有的，直接说不知道，别拿相似条目硬凑。
- 时间线只到 1099 年末。之后的事库里没有，别替角色编。
