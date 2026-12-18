export type Pos = 'GK' | 'FB' | 'CB' | 'DM' | 'AM' | 'FW';
export type Dim = 'ips' | 'tcs' | 'ris';
export type Tier = 'A' | 'B' | 'C';
export type Maybe<T> = T | null | undefined;
export type Counts = Record<string, Maybe<number>>;

/* ---- Dataset contract v1.0: exactly the fields of the original prototype ---- */
export interface SegmentParticipation {
  adj: Maybe<number>; se?: Maybe<number>;
  onXgd90?: Maybe<number>; offXgd90?: Maybe<number>; onMin?: Maybe<number>; offMin?: Maybe<number>;
}
export interface MatchParticipation {
  adj: Maybe<number>; se?: Maybe<number>;
  withPpg?: Maybe<number>; withoutPpg?: Maybe<number>; nWith?: Maybe<number>; nWithout?: Maybe<number>;
}
export type Participation = SegmentParticipation & MatchParticipation;
export interface Draws { ips: number[]; tcs: number[]; ris: number[] }

export interface Official {
  position: number; points: number; w: number; d: number; l: number; matches: number; group: string;
}
export interface Team {
  id: string; name: string; code?: string; logo?: string; colors: string[];
  matches: number; minutesAvailable: number | null; possession: number | null;
  points?: Maybe<number>; w?: number; d?: number; l?: number; gf?: Maybe<number>; ga?: Maybe<number>;
  xgFor?: Maybe<number>; xgAgainst?: Maybe<number>; official?: Official; totals: Counts;
}
export interface Player {
  id: string; name: string; teamId: string; position: Pos | null; roleBasis?: string; photo?: string;
  age?: Maybe<number>; foot?: string; apps?: Maybe<number>; starts?: Maybe<number>; minutes: number; stats: Counts;
  participation?: { segment?: SegmentParticipation | null; match?: MatchParticipation | null } | null;
  bootstrap?: { segment?: Draws; match?: Draws } | null;
  explanation?: { headline?: string };
}
export interface Match {
  id: string; md: number; phase?: string; home: string; away: string; hg: number; ag: number; hxg: number; axg: number;
}
/** [index into matches, minutes, match index 1-99, goals, assists] */
export type PlayerMatch = [number, number, number, number, number];
/** [player id, index into matches, minute, x, y, xG, 0 off target | 1 saved | 2 goal] */
export type Shot = [string, number, number, number, number, number, number];
export interface Validation {
  bootstrapDraws?: number; splitHalf?: { ips?: number; tcs?: number };
  recovery?: Record<string, number>; recoveryLeagues?: number; recoveryWins?: number;
  [key: string]: unknown;
}
export interface Meta {
  schemaVersion?: string; source: string; label: string; competition?: string; season?: string; tier?: string;
  notice?: string; format?: string; capabilities?: Record<string, boolean>; seed?: number; realIdentities?: boolean;
}
export interface Dataset {
  meta: Meta; teams: Team[]; players: Player[]; matches: Match[];
  playerMatches: Record<string, PlayerMatch[]>; shots: Shot[]; validation: Validation; maxTier: Tier;
}

/* ---- What scoring needs: a player as seen at one data tier ---- */
export interface ViewPlayer extends Omit<Player, 'participation'> {
  participation?: Participation | null;
  draws?: Draws | null;
}
export interface View extends Omit<Dataset, 'players'> { players: ViewPlayer[] }
export interface ScoringInput { teams: Team[]; players: ViewPlayer[] }

export interface Weights { ips: number; tcs: number; ris: number }
export interface Config {
  w: Weights;
  ris: { participation: number; gap: number; standout: number };
  shareWeight: number;
  k: number;
  elig: { mode: 'share' | 'minutes'; value: number };
  drop: string | null;
  padj: boolean;
}

export interface Cell { v: number | null; pct: number | null }
/** `v` is always the raw per-90, percentage or difference. `adj` is the possession-adjusted figure, and only exists
 *  for defensive counts while the adjustment is on. Percentiles and scores use `adj` when it is there. */
export interface MetricCell extends Cell { adj: number | null }
export type PartKey = 'participation' | 'gap' | 'standout';

export interface Row {
  p: ViewPlayer; t: Team; id: string; pos: Pos; eligible: boolean; availableShare: number | null;
  metrics: Record<string, MetricCell>; shares: Record<string, Cell>; rates: Record<string, Cell>; parts: Record<PartKey, Cell>;
  ipsRaw: number | null; tcsRaw: number | null; risRaw: number | null;
  ips: number | null; tcs: number | null; ris: number | null; cpis: number | null;
  coverage: number; risCoverage: number; shareScore: number | null; rateScore: number | null; trad: number;
  cover: Row[]; coverIps: number | null; gap: number | null; standout: number | null; participation: number | null;
  rank?: number; rankIps?: number; rankTcs?: number; rankRis?: number; rankTrad?: number; n?: number;
  percentile?: number; ipsPct?: number | null; tcsPct?: number | null; risPct?: number | null; gain?: number | null;
}
export interface Ruler { m: number; m2: number; s: number }
export interface Scored {
  byId: Record<string, Row>; ranks: Record<Pos, Row[]>; leaders: Record<Pos, Row | null>;
  rulers: Record<string, Ruler>; cfg: Config;
}
export interface Stability { top1: number; top3: number; best: number; worst: number }
