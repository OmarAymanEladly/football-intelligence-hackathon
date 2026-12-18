import type { Config, Pos } from './types.ts';

export interface Metric {
  label: string; kind: 'per90' | 'rate' | 'diff90'; d: string; neg?: boolean;
  f?: string; num?: string; den?: string; a?: string; b?: string;
}
export interface Process { label: string; f: string[]; ctx: 'on' | 'off' | 'none'; d: string }
export interface PositionConfig {
  name: string; one: string; slots: number; xy: [number, number]; why: string;
  ips: Record<string, number>; tcs: Record<string, number>; trad: string[];
}

/* Metric dictionary. kind: per90 (count → per 90), rate (num/den %), diff90 ((a−b) per 90) */
export const METRICS: Record<string, Metric> = {
  goals:{label:'Goals',kind:'per90',f:'goals',d:'Goals scored, penalties included'},
  xg:{label:'Expected goals (xG)',kind:'per90',f:'xg',d:'Sum of the scoring probability of every shot taken'},
  sot:{label:'Shots on target',kind:'per90',f:'sot',d:'Shots that would go in without a save, plus goals'},
  assists:{label:'Assists',kind:'per90',f:'assists',d:'Final pass before a goal'},
  xa:{label:'Expected assists (xA)',kind:'per90',f:'xa',d:'xG of the shots a player’s passes created'},
  keyPasses:{label:'Key passes',kind:'per90',f:'keyPasses',d:'Passes that led directly to a shot'},
  crossPct:{label:'Cross completion',kind:'rate',num:'crossesCompleted',den:'crosses',d:'Share of crosses that reached a team-mate'},
  dribbles:{label:'Successful dribbles',kind:'per90',f:'dribbles',d:'Opponents beaten with the ball'},
  boxTouches:{label:'Touches in the box',kind:'per90',f:'boxTouches',d:'Touches inside the opposition penalty area'},
  f3Passes:{label:'Final-third passes',kind:'per90',f:'f3Passes',d:'Completed passes into the final third'},
  progPasses:{label:'Progressive passes',kind:'per90',f:'progPasses',d:'Passes that move the ball clearly closer to goal'},
  progCarries:{label:'Progressive carries',kind:'per90',f:'progCarries',d:'Carries that move the ball clearly closer to goal'},
  passPct:{label:'Pass completion',kind:'rate',num:'passesCompleted',den:'passes',d:'Share of passes completed'},
  turnovers:{label:'Possession lost',kind:'per90',f:'turnovers',neg:true,d:'Dispossessions and miscontrols. Lower is better'},
  tackles:{label:'Tackles won',kind:'per90',f:'tackles',d:'Tackles that won the ball'},
  interceptions:{label:'Interceptions',kind:'per90',f:'interceptions',d:'Opposition passes cut out'},
  recoveries:{label:'Ball recoveries',kind:'per90',f:'recoveries',d:'Loose balls won back'},
  blocks:{label:'Blocks',kind:'per90',f:'blocks',d:'Shots and crosses blocked'},
  clearances:{label:'Clearances',kind:'per90',f:'clearances',d:'Balls cleared from danger'},
  aerialPct:{label:'Aerial duels won',kind:'rate',num:'aerialsWon',den:'aerials',d:'Share of aerial duels won'},
  duelPct:{label:'Ground duels won',kind:'rate',num:'duelsWon',den:'duels',d:'Share of ground duels won'},
  errors:{label:'Errors leading to shots',kind:'per90',f:'errors',neg:true,d:'Mistakes that led to an opposition shot. Lower is better'},
  savePct:{label:'Save percentage',kind:'rate',num:'saves',den:'sotFaced',d:'Share of on-target shots saved'},
  goalsPrevented:{label:'Goals prevented (PSxG − GA)',kind:'diff90',a:'psxg',b:'goalsConceded',d:'Derived: post-shot xG faced minus goals conceded. Negative means more conceded than the shots were worth'},
  crossesClaimed:{label:'Crosses claimed',kind:'per90',f:'crossesClaimed',d:'High balls caught or punched clear'},
  sweeper:{label:'Sweeper actions',kind:'per90',f:'sweeper',d:'Defensive actions outside the penalty area'},
  cleanSheets:{label:'Clean sheets',kind:'per90',f:'cleanSheets',d:'Matches finished without conceding while playing 60+ minutes'}
};

/* Team processes: a player's share of these is the raw material of the Team Contribution Score.
   ctx tells the opportunity adjustment which side of possession creates the chance to act. */
export const PROCESSES: Record<string, Process> = {
  finishing:{label:'Finishing',f:['xg'],ctx:'on',d:'xG'},
  creation:{label:'Chance creation',f:['xa'],ctx:'on',d:'xA'},
  progression:{label:'Ball progression',f:['progPasses','progCarries'],ctx:'on',d:'progressive passes and carries'},
  winning:{label:'Ball winning',f:['tackles','interceptions','recoveries'],ctx:'off',d:'tackles, interceptions and recoveries'},
  protection:{label:'Box protection',f:['blocks','clearances','aerialsWon'],ctx:'off',d:'blocks, clearances and aerials won'},
  shotstopping:{label:'Shot stopping',f:['saves'],ctx:'none',d:'saves'},
  command:{label:'Area command',f:['crossesClaimed','sweeper'],ctx:'off',d:'crosses claimed and sweeper actions'}
};
export const MAP_PROCESSES = ['finishing', 'creation', 'progression', 'winning', 'protection', 'shotstopping'];

/* Position configuration: the only place positional football judgement is encoded.
   slots = how many of this role a side normally starts, used to separate starters from cover. */
export const POS: Record<Pos, PositionConfig> = {
  GK:{name:'Goalkeepers',one:'goalkeeper',slots:1,xy:[8,50],
    why:'Judged on goals prevented against shot difficulty, not clean sheets, which belong to the whole defence.',
    ips:{goalsPrevented:.30,savePct:.22,crossesClaimed:.16,sweeper:.12,passPct:.10,errors:.10},
    tcs:{shotstopping:.65,command:.35},trad:['cleanSheets','savePct']},
  FB:{name:'Fullbacks / wingbacks',one:'fullback',slots:2,xy:[36,80],
    why:'A two-way job: carry the ball up the flank, supply the box, and still win the duel at the other end.',
    ips:{progCarries:.16,progPasses:.14,keyPasses:.14,xa:.14,crossPct:.08,tackles:.12,interceptions:.12,duelPct:.10},
    tcs:{progression:.35,creation:.30,winning:.35},trad:['assists','tackles']},
  CB:{name:'Central defenders',one:'central defender',slots:2,xy:[26,28],
    why:'Duel success and reading of play come first, then clean build-up. Clearance volume alone mostly reflects pressure.',
    ips:{duelPct:.18,aerialPct:.18,interceptions:.16,progPasses:.16,blocks:.12,clearances:.08,passPct:.06,errors:.06},
    tcs:{protection:.40,winning:.30,progression:.30},trad:['clearances','cleanSheets']},
  DM:{name:'Defensive midfielders',one:'defensive midfielder',slots:2,xy:[50,46],
    why:'Wins the ball back and starts the next attack. Almost none of it shows up in goals or assists.',
    ips:{recoveries:.20,interceptions:.20,progPasses:.20,tackles:.15,passPct:.15,turnovers:.10},
    tcs:{winning:.45,progression:.40,creation:.15},trad:['tackles','passPct']},
  AM:{name:'Attacking midfielders',one:'attacking midfielder',slots:1,xy:[70,74],
    why:'Measured by the quality of chances made, not by whether a team-mate finished them.',
    ips:{xa:.22,keyPasses:.16,progCarries:.14,f3Passes:.14,xg:.12,dribbles:.10,recoveries:.06,turnovers:.06},
    tcs:{creation:.50,progression:.30,finishing:.20},trad:['goals','assists']},
  FW:{name:'Strikers / wingers',one:'forward',slots:3,xy:[86,34],
    why:'Chance quality outweighs goals, which swing with finishing luck over one season.',
    ips:{xg:.24,xa:.16,goals:.12,sot:.12,dribbles:.12,keyPasses:.10,boxTouches:.08,recoveries:.06},
    tcs:{finishing:.50,creation:.30,progression:.20},trad:['goals','assists']}
};
export const POS_KEYS = Object.keys(POS) as Pos[];

export const DEFAULT_CFG: Config = {
  w: { ips: 30, tcs: 30, ris: 40 },
  ris: { participation: 55, gap: 30, standout: 15 },
  shareWeight: 60, // share against opportunity-adjusted rate inside TCS
  k: 300, // reliability shrinkage, in minutes
  elig: { mode: 'share', value: 40 }, // % of own club's available minutes, or absolute minutes
  drop: null, // metric key left out (ablation test)
  padj: true // possession-adjust defensive actions inside IPS (PAdj)
};

/** Defensive counts scaled by the opponent's share of the ball: a deep-block side's defenders get more chances to act. */
export const PADJ = new Set(['tackles', 'interceptions', 'recoveries', 'blocks', 'clearances']);

/** [part, whole]: a part larger than its whole is impossible, so the adapter treats it as missing. */
export const RAW_PAIRS: [string, string][] = [
  ['goals', 'shots'], ['sot', 'shots'], ['passesCompleted', 'passes'], ['crossesCompleted', 'crosses'],
  ['aerialsWon', 'aerials'], ['duelsWon', 'duels'], ['saves', 'sotFaced']
];
