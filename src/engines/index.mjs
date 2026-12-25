import { searchAmu } from './amu.mjs';
import { searchGugeso } from './gugeso.mjs';
import { searchHaisou } from './haisou.mjs';
import { searchHaitunsou } from './haitunsou.mjs';
import { searchIkantv } from './ikantv.mjs';
import { searchKkv } from './kkv.mjs';
import { searchMeitizy } from './meitizy.mjs';
import { searchMelost } from './melost.mjs';
import { searchPansou } from './pansou.mjs';
import { searchPanxiaozi } from './panxiaozi.mjs';
import { searchPanshare, warmupPanshare } from './panshare.mjs';
import { searchQlf } from './qlf.mjs';
import { searchQuarkres } from './quarkres.mjs';
import { searchXbkjz } from './xbkjz.mjs';
import { searchYunso } from './yunso.mjs';

export const ENGINES = {
  melost: {
    id: 'melost',
    name: '影盘社 Melost',
    shortName: '影盘社',
    description: '深度索引，最多 8 页 × 30 条夸克结果',
    home: 'https://www.melost.cn',
    color: '#0071e3',
    categories: ['film'],
    search: searchMelost,
  },
  meitizy: {
    id: 'meitizy',
    name: 'Meitizy 资源',
    shortName: 'Meitizy',
    description: '最多 4 页自动翻页，标题与文件简介一起返回',
    home: 'https://video.451024.xyz',
    color: '#34c759',
    categories: ['film'],
    search: searchMeitizy,
  },
  yunso: {
    id: 'yunso',
    name: '小云搜索',
    shortName: '小云',
    description: '新接口 30 条 + 旧版双页，夸克结果更新快',
    home: 'https://www.yunso.net',
    color: '#60a5fa',
    categories: ['film'],
    search: searchYunso,
  },
  ikantv: {
    id: 'ikantv',
    name: '爱看搜索',
    shortName: '爱看',
    description: '多网盘公开聚合接口，夸克结果稳定',
    home: 'https://api.naspt.vip',
    color: '#ff9f0a',
    categories: ['film'],
    search: searchIkantv,
  },
  haitunsou: {
    id: 'haitunsou',
    name: '海豚搜索',
    shortName: '海豚',
    description: '站点 JSON 索引，标题与日期直接可取',
    home: 'https://www.haitunsou.com',
    color: '#5e5ce6',
    categories: ['film'],
    search: searchHaitunsou,
  },
  kkv: {
    id: 'kkv',
    name: '小悠家 KKV',
    shortName: '小悠家',
    description: '影视剧集与游戏，搜索页 + 详情页直链',
    home: 'http://kkv.q-23.cn',
    color: '#64d2ff',
    categories: ['film', 'game'],
    search: searchKkv,
  },
  quarkres: {
    id: 'quarkres',
    name: '热门夸克资源',
    shortName: '热门',
    description: '热门夸克库，链接带实时校验',
    home: 'https://squark.cc.cd',
    color: '#30d158',
    categories: ['film'],
    search: searchQuarkres,
  },
  amu: {
    id: 'amu',
    name: '阿木资源',
    shortName: '阿木',
    description: 'PC/Switch 游戏资源，夸克与百度直链',
    home: 'https://amuyouxi.cn',
    color: '#bf5af2',
    categories: ['game'],
    search: searchAmu,
  },
  panshare: {
    id: 'panshare',
    name: 'PanShare 复古游戏',
    shortName: 'PanShare',
    description: '53 个复古游戏资源包，2 万+ 游戏名索引，夸克直链',
    home: 'https://panshare.cc.cd',
    color: '#ff375f',
    categories: ['game'],
    search: searchPanshare,
    warmup: warmupPanshare,
  },
  panxiaozi: {
    id: 'panxiaozi',
    name: '盘小子',
    shortName: '盘小子',
    description: '搜索页 + 详情页直链，影视资源多',
    home: 'https://pan.xiaozi.cc',
    color: '#fbbf24',
    categories: ['film'],
    search: searchPanxiaozi,
  },
  pansou: {
    id: 'pansou',
    name: '盘搜 PanSou',
    shortName: '盘搜',
    description: '公共聚合引擎，全量结果本地去重，可换成自建 PanSou 地址',
    home: 'https://so.252035.xyz',
    color: '#2dd4bf',
    categories: ['film', 'game'],
    search: searchPansou,
  },
  qlf: {
    id: 'qlf',
    name: 'QLF 盘搜镜像',
    shortName: 'QLF镜像',
    description: '87 插件 / 127 频道的 PanSou 镜像，与主实例互补',
    home: 'https://so.qlf.net.cn',
    color: '#a78bfa',
    categories: ['film', 'game'],
    search: searchQlf,
  },
  xbkjz: {
    id: 'xbkjz',
    name: '小宝网盘',
    shortName: '小宝',
    description: 'PanHub 插件聚合，直链多但响应较慢',
    home: 'https://pan.xbkjz.icu',
    color: '#38bdf8',
    categories: ['film', 'game'],
    search: searchXbkjz,
  },
  gugeso: {
    id: 'gugeso',
    name: '谷哥搜',
    shortName: '谷哥搜',
    description: '独立索引，SSE 搜索 + 批量解密夸克链接',
    home: 'https://gugeso.com',
    color: '#fb7185',
    categories: ['film', 'game'],
    search: searchGugeso,
  },
  haisou: {
    id: 'haisou',
    name: '海搜',
    shortName: '海搜',
    description: 'API v2 索引，共享出口可能限流',
    home: 'https://haisou.cc',
    color: '#f472b6',
    categories: ['film', 'game'],
    search: searchHaisou,
  },
};

export const ENGINE_LIST = Object.values(ENGINES);

export async function searchEngine(id, options) {
  const engine = ENGINES[id];
  if (!engine) throw new Error(`未知搜索引擎：${id}`);
  const started = Date.now();
  const payload = await engine.search(options);
  const results = Array.isArray(payload?.results) ? payload.results : [];
  return {
    engine: id,
    results,
    meta: payload?.meta || {},
    elapsed: Date.now() - started,
  };
}