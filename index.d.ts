// dsh-ark-lore 的类型声明。说明见 docs/API.md。

export type EntityType = 'nation' | 'city' | 'org' | 'person' | 'concept'
export type Confidence = 'high' | 'medium' | 'low' | 'pending'
export type FindKind = 'any' | 'entity' | 'event' | 'meme' | 'story' | 'enemy' | 'line'
export type ReadView = 'summary' | 'full' | 'context' | 'records' | 'skills' | 'voice'

export interface TerraTime {
  year: number
  month?: number
  day?: number
  precision: 'day' | 'month' | 'year' | 'circa'
}

export interface Entity {
  id: string
  type: EntityType
  name: string
  aliases: string[]
  faction: string
  summary: string
  body: string
  tags: string[]
  knowledge: 'public' | 'rumor' | 'rhodes' | 'seen'
  confidence: Confidence
  source: string
  asOf: string
  background: boolean
  file: string
  /** 库里没有、按下载的游戏数据自动补的干员卡 */
  generated?: boolean
}

export interface LoreEvent {
  id: string
  title: string
  time: TerraTime
  order: number
  factions: string[]
  /** 实体 id */
  entities: string[]
  summary: string
  body: string
  chapter: string
  confidence: Confidence
  source: string
  imported: boolean
  /** 在时间线里的位置（从 0 开始） */
  index: number
}

export interface Meme {
  id: string
  term: string
  aliases: string[]
  kind: 'nickname' | 'voice' | 'story' | 'gameplay' | 'community'
  meaning: string
  origin: string
  usage: string
  avoid: string
  confidence: Confidence
  source: string
  freshUntil: string
}

export interface StoryLine {
  speaker: string
  text: string
}

export interface Story {
  id: string
  title: string
  chapter: string
  file: string
  aliases: string[]
  /** 原文没下载时是空数组，pending 为 true */
  lines: StoryLine[]
  source: string
  pending: boolean
  format: string
}

export interface OperatorRecord {
  name?: string
  source?: string
  sections: { title: string; text: string }[]
}

export interface FindRow {
  kind: 'entity' | 'event' | 'meme' | 'story' | 'enemy'
  id: string
  name: string
  score: number
  /** 给人看的一行说明 */
  line: string
}

/** kind=line 的结果：一句剧情台词或干员语音 */
export interface LineRow {
  kind: 'story' | 'voice'
  /** 剧情是「剧情id#句号」，语音是实体 id */
  id: string
  speaker: string
  text: string
  [key: string]: unknown
}

export interface CorpusStats {
  entities: number
  events: number
  memes: number
  records: number
  recordSections: number
  recordsPending: number
  stories: number
  storiesPending: number
  storyLines: number
  chars: number
  warnings: number
  schemaVersion: number
  dataVersion: string
}

export interface TimelineOptions {
  /** 年份或年月，如 1096、1097-01 */
  from?: string
  to?: string
  /** 事件 id：看它前后 */
  around?: string
  /** 势力名，如 龙门、乌萨斯 */
  faction?: string
  /** 最多几条，默认 8，最大 30 */
  limit?: number
}

/** createArkLore() 返回的资料库。 */
export interface Corpus {
  readonly canon: string
  readonly entities: Entity[]
  readonly events: LoreEvent[]
  readonly memes: Meme[]
  readonly stories: Story[]
  readonly byId: Map<string, Entity>
  readonly eventById: Map<string, LoreEvent>
  readonly memeById: Map<string, Meme>
  readonly storyById: Map<string, Story>
  /** 实体 id → 干员档案（下载过原文才有） */
  readonly records: Map<string, OperatorRecord>
  /** 有档案但还没下载的实体 id */
  readonly pendingRecords: Set<string>
  /** 下载的游戏数据：游戏内 charId → 技能/天赋/模组，charId → 语音列表，敌人图鉴 */
  readonly operators: Map<string, object>
  readonly voices: Map<string, { title: string; text: string; set?: string }[]>
  readonly enemies: { id: string; name: string; [key: string]: unknown }[]
  readonly loadWarnings: string[]

  /** 按名字、别名、关键词找。text 是给人/模型看的列表，rows 是结构化结果。 */
  find(query: string, kind?: FindKind, limit?: number, options?: { speaker?: string; limit?: number }): { text: string; rows: (FindRow | LineRow)[] }
  /** id、名字或别名 → id；找不到返回 null。 */
  resolveId(value: string): string | null
  /** 读一条，返回排好版的文字。 */
  read(idOrName: string, view?: ReadView, maxChars?: number): string
  /** 时间线，返回排好版的文字。 */
  timeline(options?: TimelineOptions): string
  stats(): CorpusStats
  /** 数据检查：重复 id、引用不存在的实体等 */
  lint(): { errors: string[]; warnings: string[] }
}

export interface ArkLoreConfig {
  /** 设定数据目录，默认包里的 数据/ */
  dataDir?: string
  /** 原文、修正、新梗存哪儿，默认 ~/.dsh/ark-lore；支持 ~ */
  stateDir?: string
  /** ark_read 默认最多返回多少字 */
  maxChars?: number
  /** ark_web 抓网页最多多少字 */
  webMaxChars?: number
}

export interface ArkLoreTool {
  name: string
  description: string
  /** JSON Schema */
  parameters: object
  execute(args: Record<string, unknown>): Promise<{ text: string }>
}

export interface Logger {
  info?(message: string): void
  warn?(message: string): void
}

/** 不依赖 DSH 的核心：加载数据，建好七个工具（ark_find / ark_read / ark_timeline / ark_relations / ark_compare / ark_lang / ark_web）。 */
export declare function createArkLore(config?: ArkLoreConfig, logger?: Logger): {
  corpus: Corpus
  tools: ArkLoreTool[]
  dataDir: string
  stateDir: string
}

/** 把老版本写在数据目录里的 corrections.json / dynamic.json 复制到 stateDir。 */
export declare function migrateState(dataDir: string, stateDir: string, logger?: Logger): string[]

/** DSH 插件入口 */
export declare const name: string
export declare const inject: string[]
export declare function apply(ctx: unknown, config?: ArkLoreConfig): () => void
