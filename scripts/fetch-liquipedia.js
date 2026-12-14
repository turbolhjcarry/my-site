/**
 * 生成 data/esports-liquipedia.json（选手档案与赛事海报快照）。
 * - 种子数据为人工核实的公开资料：姓名、国籍、最近可查证队伍、位置、来源页
 * - 默认先请求 Liquipedia API 校正 Infobox 字段，失败则保留种子值，保证可重复运行
 * - Liquipedia 对脚本访问限流严格（HTTP 429），必要时用 OFFLINE=1 跳过网络
 * 运行：node scripts/fetch-liquipedia.js
 * 离线：OFFLINE=1 node scripts/fetch-liquipedia.js
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const UA = 'TURBO-SPARK-PersonalSite/1.0 (https://github.com/turbocalhj; contact: 2383261679@qq.com)';
const API = 'https://liquipedia.net';
const DELAY = 1200;
const OFFLINE = process.env.OFFLINE === '1';

const GAMES = {
  apex: { wiki: 'apexlegends', name: 'Apex Legends', short: 'APEX', color: '#da2929' },
  ow: { wiki: 'overwatch', name: 'Overwatch 2', short: 'OW2', color: '#f99e1a' },
  valorant: { wiki: 'valorant', name: 'VALORANT', short: 'VAL', color: '#ff4655' },
  cs2: { wiki: 'counterstrike', name: 'Counter-Strike 2', short: 'CS2', color: '#d99b34' },
};

// [项目, ID, 姓名, 国籍, 最近可查证队伍, 位置, 来源页（可选，缺省为 Liquipedia 选手页）]
const SEEDS = [
  ['apex', 'ImperialHal', 'Phillip Dosen', 'United States', 'Team Falcons', 'IGL'],
  ['apex', 'Reps', 'Jordan Wolfe', 'United States', 'TSM', 'Support'],
  ['apex', 'Verhulst', 'Evan Verhulst', 'United States', 'Crazy Thieves', 'Fragger'],
  ['apex', 'Genburten', 'Noyan Ozkose', 'Australia', 'Crazy Thieves', 'Fragger'],
  ['apex', 'Zer0', 'Rhys Perry', 'Australia', 'Team Liquid', 'IGL'],
  ['apex', 'Sharky', 'Rick Wirth', 'Australia', 'S8UL Esports', 'Fragger'],
  ['apex', 'Sweetdreams', 'Christopher Sexton', 'United States', 'NRG', 'IGL'],
  ['apex', 'Nafen', 'Nathan Nguyen', 'United States', 'NRG', 'Fragger'],
  ['apex', 'Hakis', 'John Håkansson', 'Sweden', 'Alliance', 'IGL', 'https://thealliance.gg/divisions/apex-legends/'],
  ['apex', 'Yuki', 'Oscar Jiang', 'United Kingdom', 'Alliance', 'Support', 'https://prosettings.net/players/yuki'],
  ['apex', 'Effect', 'Miron Novikov', 'Russia', 'Aurora Gaming', 'Fragger', 'https://esportsinsider.com/?p=242680'],
  ['apex', 'Emtee', 'Matthew Trengove', 'Australia', 'GodLike Esports', 'Fragger', 'https://liquipedia.net/apexlegends/Emtee'],
  ['apex', 'Knoqd', 'Logan Layou', 'United States', 'Geekay Esports', 'Support', 'https://liquipedia.net/apexlegends/Knoqd'],
  ['apex', 'SkittleCakes', 'William August', 'United States', 'Team Stallions', 'Fragger', 'https://prosettings.net/players/skittlecakes'],
  ['apex', 'Dropped', 'Mark Thees', 'United States', 'Free Agent', 'IGL', 'https://www.setup.gg/player/dropped'],
  ['apex', 'Sikezz', 'Nicholas Odom', 'United States', 'Team Liquid', 'Fragger', 'https://tankiji.com/cn/x-major-20261103-algs-team-liquid-title'],

  ['ow', 'Proper', 'Kim Dong-hyun', 'South Korea', 'ZETA DIVISION', 'DPS'],
  ['ow', 'Fleta', 'Kim Byung-sun', 'South Korea', 'T1', 'Coach'],
  ['ow', 'Lip', 'Lee Jae-won', 'South Korea', 'Crazy Raccoon', 'DPS'],
  ['ow', 'Leave', 'Huang Xin', 'China', 'Weibo Gaming', 'DPS'],
  ['ow', 'Guxue', 'Xu Qiulin', 'China', 'Weibo Gaming', 'Tank'],
  ['ow', 'Shu', 'Kim Jin-seo', 'South Korea', 'ZETA DIVISION', 'Support'],
  ['ow', 'Chiyo', 'Han Hyeon-seok', 'South Korea', 'Team Falcons', 'Support'],
  ['ow', 'Hanbin', 'Choi Han-bin', 'South Korea', 'Team Falcons', 'Tank'],
  ['ow', 'Stalk3r', 'Jeong Hak-yong', 'South Korea', 'Crazy Raccoon', 'DPS', 'https://owtics.gg/en-US/esports/player/stalk3r'],
  ['ow', 'Fielder', 'Kwon Joon', 'South Korea', 'Team Falcons', 'Support', 'https://owtics.gg/en-US/esports/player/fielder'],
  ['ow', 'Smurf', 'Yoo Myeong-hwan', 'South Korea', 'Disguised', 'Tank', 'https://owtics.gg/en-US/esports/player/smurf'],
  ['ow', 'Kevster', 'Kevin Persson', 'Sweden', 'Virtus.Pro', 'DPS', 'https://owtics.gg/en-US/esports/player/kevster'],
  ['ow', 'Someone', 'Ham Jeong-wan', 'South Korea', 'Team Falcons', 'Tank', 'https://owtics.gg/en-US/esports/player/someone'],
  ['ow', 'Vega', 'Diego Moran', 'United States', 'Team Liquid', 'Support', 'https://owtics.gg/en-US/esports/player/vega'],
  ['ow', 'Checkmate', 'Baek Seung-hun', 'South Korea', 'Team Falcons', 'DPS', 'https://owtics.gg/en-US/esports/player/checkmate'],
  ['ow', 'MER1T', 'Choi Tae-min', 'South Korea', 'Team Falcons', 'DPS', 'https://owtics.gg/en-US/esports/team/team-falcons'],

  ['valorant', 'TenZ', 'Tyson Ngo', 'Canada', 'T1', 'Duelist', 'https://www.ludens.com.tw/tenz-t1-valorant-return/'],
  ['valorant', 'Boaster', 'Jake Howlett', 'United Kingdom', 'Gentle Mates', 'IGL', 'https://www.vlr.gg/794381/gentle-mates-unveil-2027-roster-with-boaster-alfajer-ruxic-kozzy-and-magnum'],
  ['valorant', 'Derke', 'Nikita Sirmitev', 'Finland', 'Aurora Gaming', 'Duelist', 'https://www.vlr.gg/781628/aurora-gaming-enters-valorant-with-star-studded-roster'],
  ['valorant', 'ZmjjKK', 'Zheng Yongkang', 'China', 'XLG', 'Duelist', 'https://news.qq.com/rain/a/20261201A0CYIN00'],
  ['valorant', 'CHICHOO', 'Wan Shunzhi', 'China', 'Trace Esports', 'Sentinel', 'https://www.sina.cn/news/detail/5367431565678725.html'],
  ['valorant', 'aspas', 'Erick Santos', 'Brazil', 'FUT Esports', 'Duelist', 'https://www.vlr.gg/791646'],
  ['valorant', 'Less', 'Felipe de Loyola Basso', 'Brazil', 'KRÜ Esports', 'Sentinel', 'https://www.talkesport.com/wiki/players/less'],
  ['valorant', 'f0rsakeN', 'Jason Susanto', 'Indonesia', 'Paper Rex', 'Flex'],
  ['valorant', 'something', 'Ilya Petrov', 'Russia', 'Paper Rex', 'Duelist', 'https://wiki.biligame.com/valorant/Something'],
  ['valorant', 'Jinggg', 'Wang Jing Jie', 'Singapore', 'All Gamers', 'Duelist', 'https://www.ginx.tv/en/all-gamers-sign-jinggg-spring-vct-2027'],
  ['valorant', 'Chronicle', 'Timofey Khromov', 'Russia', 'Team Vitality', 'Initiator', 'https://wiki.biligame.com/valorant/Chronicle'],
  ['valorant', 'zekken', 'Zachary Patrone', 'United States', 'NRG', 'Duelist'],
  ['valorant', 'jawgemo', 'Alexander Mor', 'United States', 'G2 Esports', 'Duelist', 'https://g2esports.com/pages/team-member/jawgemo'],
  ['valorant', 'Boostio', 'Kelden Pupello', 'United States', '100 Thieves', 'Sentinel', 'http://vlr.gg/post/5702155/100-thieves-part-ways-with-zikz-and-kess'],
  ['valorant', 'cNed', 'Mehmet Yağız İpek', 'Turkey', 'PCIFIC Esports', 'Duelist', 'https://www.talkesport.com/wiki/players/cned'],
  ['valorant', 'Mako', 'Kim Myeong-gwan', 'South Korea', 'Gen.G', 'Controller', 'https://www.ginx.tv/en/gen-g-dambi-mako-2027-valorant-roster'],

  ['cs2', 's1mple', 'Oleksandr Kostyliev', 'Ukraine', 'BC.Game', 'AWPer', 'https://pley.gg/players/s1mple'],
  ['cs2', 'ZywOo', 'Mathieu Herbaut', 'France', 'Team Vitality', 'AWPer', 'https://vitality.gg/en/pages/teams/counter-strike-2'],
  ['cs2', 'donk', 'Danil Kryshkovets', 'Russia', 'Team Spirit', 'Rifler', 'https://cs2vibecheck.com/teams/team-spirit'],
  ['cs2', 'NiKo', 'Nikola Kovač', 'Bosnia and Herzegovina', 'Team Falcons', 'Rifler', 'https://csgo.com/news/151383-hltv-falcons-to-replace-karrigan-after-major'],
  ['cs2', 'm0NESY', 'Ilya Osipov', 'Russia', 'Team Falcons', 'AWPer', 'https://csgo.com/news/149790-official-m0nesy-extends-contract-with-falcons'],
  ['cs2', 'device', 'Nicolai Reedtz', 'Denmark', '100 Thieves', 'AWPer', 'https://www.talkesport.com/wiki/players/device'],
  ['cs2', 'ropz', 'Robin Kool', 'Estonia', 'Team Vitality', 'Rifler', 'https://vitality.gg/en/pages/teams/counter-strike-2'],
  ['cs2', 'Twistzz', 'Russel Van Dulken', 'Canada', 'FaZe Clan', 'IGL', 'https://cs2collections.net/teams/faze'],
  ['cs2', 'sh1ro', 'Dmitry Sokolov', 'Russia', 'Team Spirit', 'AWPer', 'https://www.talkesport.com/wiki/players/sh1ro/'],
  ['cs2', 'chopper', 'Leonid Vishnyakov', 'Russia', 'Team Spirit', 'IGL', 'https://pley.gg/cs2/spirit-part-ways-with-major-winning-captain-chopper'],
  ['cs2', 'broky', 'Helvijs Saukants', 'Latvia', 'FaZe Clan', 'AWPer', 'https://csgo.com/news/145131-faze-benches-broky'],
  ['cs2', 'frozen', 'David Čerňanský', 'Slovakia', 'FaZe Clan', 'Rifler', 'https://csgo.com/news/142366-official-karrigan-departs-faze'],
  ['cs2', 'torzsi', 'Ádám Torzsás', 'Hungary', 'MOUZ', 'AWPer', 'https://www.talkesport.com/wiki/players/torzsi/'],
  ['cs2', 'stavn', 'Martin Lund', 'Denmark', 'Ninjas in Pyjamas', 'AWPer', 'https://csgo.5eplay.com/article/260415yshr1f'],
  ['cs2', 'jabbi', 'Jakob Nygaard', 'Denmark', 'Astralis', 'Rifler', 'https://csgo.com/news/151047-jabbi-leaves-astralis'],
  ['cs2', 'huNter-', 'Nemanja Kovač', 'Bosnia and Herzegovina', 'G2 Esports', 'IGL', 'https://g2esports.com/pages/team-member/hunter'],
];

// [项目, 中文名, 英文名, 年份, 来源页, 标签, 主题色]
const POSTERS = [
  ['apex', 'ALGS 世界锦标赛', 'ALGS Championship', '2025', 'https://liquipedia.net/apexlegends/ALGS_Championship/2025', 'OFFICIAL EVENT', '#da2929'],
  ['apex', 'ALGS 季前赛', 'ALGS Split 2 Playoffs', '2025', 'https://liquipedia.net/apexlegends/ALGS/Split_2/2025', 'PLAYOFFS', '#e85d3d'],
  ['apex', 'ALGS 第四年决赛', 'ALGS Year 4 Championship', '2024', 'https://liquipedia.net/apexlegends/ALGS_Championship/2024', 'GRAND FINAL', '#b51f1f'],
  ['ow', '守望先锋冠军系列赛', 'Overwatch Champions Series', '2025', 'https://liquipedia.net/overwatch/Overwatch_Champions_Series/2025', 'OWCS', '#f99e1a'],
  ['ow', 'OWCS Major', 'OWCS Major', '2025', 'https://liquipedia.net/overwatch/Overwatch_Champions_Series/2025/Major', 'MAJOR', '#ffb84d'],
  ['ow', '守望先锋联赛总决赛', 'Overwatch League Grand Finals', '2023', 'https://liquipedia.net/overwatch/Overwatch_League/2023/Grand_Finals', 'GRAND FINALS', '#d97a00'],
  ['valorant', 'VCT 全球冠军赛', 'VCT Champions', '2025', 'https://liquipedia.net/valorant/VCT/2025/Champions', 'CHAMPIONS', '#ff4655'],
  ['valorant', 'VCT 多伦多大师赛', 'VCT Masters Toronto', '2025', 'https://liquipedia.net/valorant/VCT/2025/Masters/Toronto', 'MASTERS', '#ff6b78'],
  ['valorant', 'VCT 马德里大师赛', 'VCT Masters Madrid', '2024', 'https://liquipedia.net/valorant/VCT/2024/Masters/Madrid', 'MASTERS', '#c4303d'],
  ['valorant', 'VCT 太平洋联赛', 'VCT Pacific', '2025', 'https://liquipedia.net/valorant/VCT/2025/Pacific', 'LEAGUE', '#e03a4a'],
  ['cs2', 'PGL 哥本哈根 Major', 'PGL Major Copenhagen', '2024', 'https://liquipedia.net/counterstrike/PGL/2024/Copenhagen', 'MAJOR', '#d99b34'],
  ['cs2', 'BLAST Premier 世界总决赛', 'BLAST Premier World Final', '2024', 'https://liquipedia.net/counterstrike/BLAST/Premier/2024/World_Final', 'WORLD FINAL', '#f0b429'],
  ['cs2', 'IEM 卡托维兹', 'IEM Katowice', '2025', 'https://liquipedia.net/counterstrike/IEM/Katowice/2025', 'IEM', '#c98b1f'],
  ['cs2', 'ESL Pro League', 'ESL Pro League Season 21', '2025', 'https://liquipedia.net/counterstrike/ESL/Pro_League/Season_21', 'ESL', '#b87a12'],
  ['cs2', 'PGL 布达佩斯 Major', 'PGL Major Budapest', '2025', 'https://liquipedia.net/counterstrike/PGL/2025/Budapest', 'MAJOR', '#e0a83c'],
  ['cs2', 'IEM 科隆', 'IEM Cologne', '2025', 'https://liquipedia.net/counterstrike/Intel_Extreme_Masters/2025/Cologne', 'IEM', '#c98b1f'],
  ['cs2', 'BLAST 奥斯汀 Major', 'BLAST.tv Austin Major', '2025', 'https://liquipedia.net/counterstrike/BLAST/Major/2025/Austin', 'MAJOR', '#e0a83c'],
  ['cs2', 'ESL Pro League S22', 'ESL Pro League Season 22', '2025', 'https://liquipedia.net/counterstrike/ESL/Pro_League/Season_22', 'ESL', '#b87a12'],
  ['cs2', 'IEM 卡托维兹 2024', 'IEM Katowice 2024', '2024', 'https://liquipedia.net/counterstrike/Intel_Extreme_Masters/2024/Katowice', 'IEM', '#c98b1f'],
  ['valorant', 'VCT 曼谷大师赛', 'VCT Masters Bangkok', '2025', 'https://wiki.biligame.com/valorant/VCT/Masters/2025_S1', 'MASTERS', '#ff6b78'],
  ['valorant', 'VCT 全球冠军赛 2024', 'VCT Champions 2024', '2024', 'https://liquipedia.net/valorant/VCT/2024/Champions', 'CHAMPIONS', '#c4303d'],
  ['valorant', 'VCT 美洲联赛', 'VCT Americas', '2025', 'https://news.qq.com/rain/a/20250505A02KS100', 'LEAGUE', '#e03a4a'],
  ['valorant', 'VCT EMEA 联赛', 'VCT EMEA', '2025', 'https://www.talkesport.com/wiki/valorant/vct-emea/2025', 'LEAGUE', '#ff4655'],
  ['ow', 'OWCS 2024', 'Overwatch Champions Series 2024', '2024', 'https://liquipedia.net/overwatch/Overwatch_Champions_Series/2024', 'OWCS', '#f99e1a'],
  ['ow', 'OWCS Major 2024', 'OWCS Major 2024', '2024', 'https://liquipedia.net/overwatch/Overwatch_Champions_Series/2024/Major', 'MAJOR', '#ffb84d'],
  ['ow', '守望先锋世界杯', 'Overwatch World Cup', '2023', 'https://liquipedia.net/overwatch/Overwatch_World_Cup/2023', 'WORLD CUP', '#d97a00'],
  ['ow', 'OWCS 亚洲赛区', 'OWCS Asia', '2025', 'https://owtics.gg/zh-CN/esports/tournament/2025-owcs-asia-stage-1', 'REGIONAL', '#f99e1a'],
  ['apex', 'ALGS 2023 世界锦标赛', 'ALGS Championship 2023', '2023', 'https://www.talkesport.com/wiki/apex-legends/algs-championship/2023', 'CHAMPIONSHIP', '#b51f1f'],
  ['apex', 'ALGS 2025 第一赛段', 'ALGS Split 1 2025', '2025', 'https://liquipedia.net/apexlegends/Apex_Legends_Global_Series/2025-26', 'SPLIT', '#e85d3d'],
  ['apex', 'ALGS 2024 第二赛段', 'ALGS Split 2 2024', '2024', 'https://liquipedia.net/apexlegends/Apex_Legends_Global_Series/2024/Split_2/Playoffs', 'SPLIT', '#da2929'],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWikitext(wiki, page) {
  const url = `${API}/${wiki}/api.php?action=parse&page=${encodeURIComponent(page)}&prop=wikitext&format=json&formatversion=2`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept-Encoding': 'gzip', Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data?.parse?.wikitext || '';
}

function field(wikitext, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = wikitext.match(new RegExp(`\\|\\s*${escaped}\\s*=\\s*([^\\n|]*)`));
  return m ? m[1].replace(/<[^>]+>/g, '').trim() : '';
}

async function main() {
  if (OFFLINE) console.log('[offline] 跳过 Liquipedia 请求，直接使用已核实的种子数据');
  const players = [];
  for (let i = 0; i < SEEDS.length; i++) {
    const [game, id, fallbackName, fallbackCountry, fallbackTeam, fallbackRole, overrideUrl] = SEEDS[i];
    const meta = GAMES[game];
    let realName = fallbackName;
    let country = fallbackCountry;
    let team = fallbackTeam;
    let role = fallbackRole;
    const source = overrideUrl || `${API}/${meta.wiki}/${encodeURIComponent(id)}`;
    let sourced = false; // 是否真的抓到 Infobox（区分「线上核实」与「本地种子」）
    if (!OFFLINE) {
      try {
        const wt = await fetchWikitext(meta.wiki, id);
        if (wt) {
          realName = field(wt, 'name') || realName;
          country = field(wt, 'country') || country;
          team = field(wt, 'team') || team;
          role = field(wt, 'roles') || role;
          sourced = Boolean(field(wt, 'name') || field(wt, 'country') || field(wt, 'team'));
          console.log(`[${sourced ? 'ok' : 'seed'}] ${game}/${id} -> ${realName} / ${country}`);
        }
      } catch (err) {
        console.warn(`[seed] ${game}/${id}: ${err.message}`);
      }
      await sleep(DELAY);
    }
    players.push({
      id,
      game,
      name: realName,
      country,
      team,
      role,
      title: game,
      url: source,
      sourced,
    });
  }

  const posters = POSTERS.map(([game, name, en, year, url, tag, color]) => ({ game, title: game, name, en, year, url, tag, color }));
  const titles = Object.entries(GAMES).map(([key, g]) => ({ key, name: g.name, short: g.short, color: g.color }));
  const payload = {
    updated: new Date().toISOString().slice(0, 10),
    source: '人工核实的公开资料（Liquipedia / VLR / HLTV / 战队官网等），字段含姓名、国籍、最近可查证队伍与位置',
    titles,
    players,
    posters,
  };
  const out = path.join(ROOT, 'data', 'esports-liquipedia.json');
  fs.writeFileSync(out, JSON.stringify(payload, null, 2) + '\n');
  console.log(`wrote ${players.length} players / ${posters.length} posters -> ${out}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
