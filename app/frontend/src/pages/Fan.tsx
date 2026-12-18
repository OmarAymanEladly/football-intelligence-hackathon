/* Fan Zone pages. They only read a session; every rule and every score lives in fan/sessions.ts. */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { mean, METRICS, POS, type Row } from '../engine/index.ts';
import { Avatar, Bar, Crest, EvList, Un } from '../components/ui.tsx';
import { Fan as Progress, G, gameModel, gameView, LEVELS, today } from '../fan/progress.ts';
import { QUIZ } from '../fan/quiz.ts';
import * as play from '../fan/sessions.ts';
import { explain } from '../model/explain.ts';
import { fmt, mval, ord } from '../model/format.ts';
import { sur } from '../model/players.ts';
import { FEATURES, isDemo, S, teamOf, update } from '../model/store.ts';

const GAMES: Record<string, () => ReactNode> = { guess: Guess, 'higher-lower': HigherLower, quiz: Quiz, predict: Replay, xi: ImpactXI, daily: Daily };

export function Fan({ game }: { game?: string }) {
  if (!FEATURES.fanZone) return <Un>The Fan Zone is switched off.</Un>;
  const Game = game && Object.hasOwn(GAMES, game) ? GAMES[game] : Hub;
  return <Game />;
}

/* ---- shared pieces ---- */
const Top = ({ title, children, s }: { title: string; children?: ReactNode; s?: play.Session | null }) => <>
  <Link to="/fan" className="back" aria-label="Back to Fan Zone. Your progress is kept"><span aria-hidden="true">←</span> Back to Fan Zone</Link>
  <div className="row w sb" style={{ marginTop: 14, alignItems: 'flex-end', gap: '12px 30px' }}><div><h1>{title}</h1><p className="lede">{children}</p></div>
    {s ? <div className="gscore"><b className="num">{s.score}</b><span>points this game</span></div> : null}</div></>;
const Dots = ({ at, results }: { at: number; results: (boolean | null)[] }) =>
  <div className="dots" role="img" aria-label={`${results.filter(x => x != null).length} of ${results.length} rounds played`}>{results.map((x, i) => <i key={i} className={`${x === true ? 'y' : x === false ? 'n' : ''} ${i === at ? 'at' : ''}`}>{x === true ? '✓' : x === false ? '✕' : i + 1}</i>)}</div>;
const Again = ({ game }: { game: play.GameId }) => <div className="row w" style={{ marginTop: 16 }}><button className="btn pri" onClick={() => play.restart(game)}>Play again</button><Link className="btn" to="/fan">Choose another game</Link></div>;
const Finished = ({ s, right, of }: { s: play.Session; right: number; of: number }) => s.done ? <div className="panel" style={{ marginTop: 22, maxWidth: 760 }}><h2>Game complete: {right} of {of} right</h2><p className="muted" style={{ marginTop: 8 }}>{s.score} points were added to your total. The result stays in your history.</p><Again game={s.game} /></div> : null;
const Small = ({ children }: { children: ReactNode }) => <small className="muted" style={{ display: 'block', fontWeight: 400 }}>{children}</small>;
const TooFew = ({ title }: { title: string }) => <><Top title={title} /><Un>This dataset has too few ranked players for this game.</Un></>;
const mark = (done: boolean, id: string, right: string, pick?: string | null) => `opt ${done ? id === right ? 'ok' : id === pick ? 'no' : '' : ''}`;

/* ---- hub ---- */
const CARDS: [play.GameId, text: string, prize: string][] = [
  ['higher-lower', 'Two players, one number. Three levels of five rounds.', '5 points a round'], ['guess', 'Five players. Fewer clues, more points.', 'Up to 25 points a player'],
  ['quiz', `${QUIZ.length} short questions that punish lazy thinking.`, '10 points a question'], ['predict', 'Pick the standout player of a past match, then see how it went.', '50 points a match'],
  ['xi', 'Eleven players on a reputation budget. Stars cost more.', 'Up to 70 points']];
const BOTS: [string, number][] = [['Corner-flag Karim (practice bot)', 420], ['Back-post Nour (practice bot)', 210], ['Halfway Hany (practice bot)', 80]];

function Card({ id, text, prize }: { id: play.GameId; text: string; prize: string }) {
  const s = play.peek(id), q = s && play.progress(s), on = !!s && play.began(s) && !s.done;
  return <Link to={`/fan/${id}`} className={on ? 'on' : ''}><b>{play.GAMES[id]}</b><span className="muted" style={{ fontSize: 14 }}>{text}</span>
    {on && q ? <><span style={{ marginTop: 'auto' }}><Bar v={100 * q.at / q.of} c="var(--accent)" /></span><span className="row sb"><span className="small num">{s.game === 'higher-lower' ? `Level ${Math.floor(s.i / 5) + 1}, round ${s.i % 5 + 1}` : `${q.at} of ${q.of} ${q.word}`}</span><span className="resume">Resume game →</span></span></>
      : s?.done ? <span className="b">Completed, {s.score} points. Play again</span> : <span className="b">{prize}</span>}</Link>;
}
function Hub() {
  const L = Progress.level(), p = Progress.points, streak = Progress.streak(), all = S.histAll, H = Progress.s.hist, R = Progress.s.results;
  const board = [...BOTS.map(([n, v]) => ({ n, v, me: false })), { n: Progress.s.name, v: p, me: true }].sort((a, b) => b.v - a.v);
  return <><div className="fhead"><div><h1>Fan Zone</h1><p className="lede">Play with the same numbers the analysts use. Fan points never affect a player’s impact score.</p></div>
    <div className="lvl"><div className="row sb"><b style={{ font: '600 20px var(--disp)' }}>{L.name}</b><span className="num">{p} points</span></div><div style={{ margin: '8px 0 6px' }}><Bar v={L.to ? 100 * (p - L.from) / (L.to - L.from) : 100} c="var(--accent)" /></div>
      <span className="small muted">{L.to ? `${L.to - p} points to ${LEVELS[L.i + 1][1]}` : 'Top level reached'}{streak ? ` · ${streak}-day streak` : ''}</span></div></div>
    {Progress.saved ? null : <Un>This browser is blocking storage, so progress will last only until the page is closed.</Un>}
    <div className="games" style={{ marginTop: 26 }}><Link className="lead" to="/fan/daily"><span className="small">Today’s challenge</span><b style={{ fontSize: 27 }}>Spot the hidden gem</b><span>Four players. One does far more for their club than the headline numbers admit.</span><span className="b" style={{ marginTop: 8 }}>{Progress.s.daily[today()]?.pick ? 'Played today. Come back tomorrow.' : '25 points'}</span></Link>
      {CARDS.map(([id, text, prize]) => <Card key={id} id={id} text={text} prize={prize} />)}</div>
    <div className="grid g3" style={{ marginTop: 34 }}><div className="panel"><h3>Achievements</h3><div className="body">{play.achievements().map(a => <div key={a.n} className={`badge ${a.ok ? '' : 'off'}`}>
      <svg width="34" height="34" viewBox="0 0 40 40" role="img" aria-label={a.ok ? 'Earned' : 'Not earned yet'}><path d="M20 1l5.5 5.6 7.9-.1-.1 7.9L39 20l-5.7 5.6.1 7.9-7.9-.1L20 39l-5.5-5.6-7.9.1.1-7.9L1 20l5.7-5.6-.1-7.9 7.9.1Z" fill={a.ok ? 'var(--accent)' : 'none'} stroke="var(--ink3)" />{a.ok ? <path d="M12 20l6 6 11-12" fill="none" stroke="var(--on-accent)" strokeWidth="3.5" /> : null}</svg>
      <span><b>{a.n}</b><br /><span className="small muted">{a.d}</span></span></div>)}</div></div>
      <div className="panel"><h3>This device’s table</h3><p>Practice bots with fixed scores. There are no other real users in this prototype.</p><div className="body">{board.map((b, i) => <div key={b.me ? 'me' : b.n} className="badge"><b style={{ width: 20 }}>{i + 1}</b><span style={{ flex: 1, fontWeight: b.me ? 700 : undefined }}>{b.n}</span><span className="num">{b.v}</span></div>)}<NameField /></div></div>
      <div className="panel"><h3>Points history</h3><p>Adds up to {p} points</p><div className="body">{H.length ? H.slice(0, all ? H.length : 8).map((h, i) => <div key={i} className="badge"><span style={{ flex: 1 }}>{h.label}</span><span className={`num ${h.pts ? 'up' : 'dim'}`}>{h.pts ? `+${h.pts}` : 0}</span></div>) : <p className="muted">Nothing yet. Today’s challenge is a good start.</p>}
        {H.length > 8 ? <button className="link small" style={{ marginTop: 12 }} onClick={() => update(() => { S.histAll = !all; })}>{all ? 'Show recent only' : `Show all ${H.length} entries`}</button> : null}
        {R.length ? <><h3 style={{ marginTop: 20, fontSize: 16 }}>Completed games</h3>{R.slice(0, all ? 99 : 4).map(r => <div key={r.id} className="badge"><span style={{ flex: 1 }}>{play.GAMES[r.game]}{r.of ? <><br /><span className="small muted">{r.right} of {r.of} right</span></> : null}</span><span className="num">{r.score}</span></div>)}</> : null}
        <p className="note">Saved in this browser only.</p></div></div></div></>;
}
function NameField() {
  const [name, setName] = useState(Progress.s.name);
  const save = () => { const n = name.trim().slice(0, 20) || 'You'; setName(n); if (n !== Progress.s.name) update(() => { Progress.s.name = n; Progress.save(); }); };
  return <label className="small muted" style={{ display: 'grid', gap: 4, marginTop: 14 }}>Your name<input type="text" maxLength={20} value={name} onChange={e => setName(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === 'Enter') save(); }} /></label>;
}

/* ---- daily ---- */
function Daily() {
  const q = play.daily(), title = 'Spot the hidden gem';
  if (!q) return <TooFew title={title} />;
  const ans = G(q.ans)!, done = !!q.pick;
  return <><Top title={title}>Four {POS[ans.pos].name.toLowerCase()}. Headline numbers are shown. Whose estimated team impact is much better than these suggest?</Top>
    <div className="opts" style={{ maxWidth: 760, marginTop: 24 }}>{q.opts.map(id => G(id)!).map(r => <button key={r.id} className={mark(done, r.id, ans.id, q.pick)} disabled={done} onClick={() => play.answerDaily(q, r.id)}><Avatar r={r} size={44} /><span>{r.p.name}<Small>{r.t.name}{done && r.id === q.pick ? ', your answer' : ''}</Small></span>
      <span className="m">{done ? <>{ord(r.rankTrad)} conventional, <b>{ord(r.rank)}</b> impact</> : POS[r.pos].trad.map(m => `${METRICS[m].label} ${METRICS[m].kind === 'rate' ? mval(m, r.metrics[m].v) : fmt(r.p.stats[METRICS[m].f!])}`).join(' · ')}</span></button>)}</div>
    {done ? <div className="panel" style={{ maxWidth: 760, marginTop: 18 }}><h3>{q.pick === ans.id ? 'Right.' : 'Not this time.'} It was {ans.p.name}.</h3><div className="why body"><EvList points={explain(ans).points.slice(0, 3)} /></div><div className="row w" style={{ marginTop: 16 }}><Link className="btn" to={`/player/${ans.id}`}>See their profile</Link><Link className="btn" to="/fan">More games</Link></div></div> : null}</>;
}

/* ---- guess the player ---- */
function Guess() {
  const s = play.session('guess'), title = play.GAMES.guess;
  if (!s) return <TooFew title={title} />;
  const g = s.rounds[s.i], ans = G(g.ans)!, done = !!g.out, results = s.rounds.map(r => r.out == null ? null : r.out === r.ans);
  return <><Top title={title} s={s}>Player {s.i + 1} of {s.rounds.length}. {g.opts.length} candidates in the same role, one guess. Each new clue lowers the prize by five points.</Top><Dots at={s.i} results={results} />
    <div className="grid g2" style={{ marginTop: 20 }}><div className="panel">{g.clues.slice(0, done ? 5 : g.n).map((c, i) => <div key={i} className="clue"><span className="q">{i + 1}</span><span>{c}</span></div>)}
      {done ? null : <div className="row w" style={{ marginTop: 16 }}>{g.n < 5 ? <button className="btn" onClick={() => play.clue(s)}>Show another clue</button> : null}<span className="muted small">Worth {play.GUESS_POINTS[g.n - 1]} points now{Progress.done('guess:' + g.ans) ? ', already earned for this player' : ''}</span></div>}</div>
      <div className="opts">{g.opts.map(id => { const r = G(id)!; return <button key={id} className={mark(done, id, g.ans, g.out)} disabled={done} onClick={() => play.guess(s, id)}><Avatar r={r} size={38} nobadge={!done} /><span>{r.p.name}{g.out === id ? <Small>Your answer</Small> : null}</span>{done ? <span className="m muted">{r.t.name}</span> : null}</button>; })}
        {done ? <div className="row w" style={{ marginTop: 8 }}><b>{g.out === g.ans ? `Correct with ${g.n} clue${g.n > 1 ? 's' : ''}: +${g.paid} points.` : `It was ${ans.p.name}.`}</b>{s.i < s.rounds.length - 1 ? <button className="btn pri" onClick={() => play.nextRound(s)}>Next player</button> : null}<Link className="btn" to={`/player/${g.ans}`}>Profile</Link></div> : null}</div></div>
    <Finished s={s} right={results.filter(Boolean).length} of={s.rounds.length} /></>;
}

/* ---- higher or lower ---- */
function HigherLower() {
  const s = play.session('higher-lower'), title = play.GAMES['higher-lower'];
  if (!s) return <TooFew title={title} />;
  const h = s.rounds[s.i], m = play.COMPARED[h.m], a = G(h.a)!, b = G(h.b)!, most = Math.max(Math.abs(h.va), Math.abs(h.vb)) || 1, level = Math.floor(s.i / 5), round = s.i % 5, results = s.rounds.map(r => r.out), here = results.slice(level * 5, level * 5 + 5), last = s.i === s.rounds.length - 1, done = h.out != null;
  const card = (r: Row, v: number, show: boolean) => <div className="card"><Avatar r={r} size={112} /><b style={{ font: '600 22px/1.15 var(--disp)' }}>{r.p.name}</b><span className="muted small">{r.t.name}, {POS[r.pos].one}</span><span className="big" style={{ minHeight: 50 }}>{show ? m.show(v) : '?'}</span><div style={{ width: '80%' }}>{show ? <Bar v={100 * Math.abs(v) / most} c={v === Math.max(h.va, h.vb) ? 'var(--accent)' : 'var(--p0)'} /> : null}</div></div>;
  return <><Top title={title} s={s}><b style={{ color: 'var(--ink)' }}>{m.label}.</b> Is {b.p.name} ({b.t.name}) higher or lower than {a.p.name} ({a.t.name})?</Top>
    <div className="row w sb" style={{ marginTop: 18 }}><span><b>Level {level + 1} of 3: {play.PAIR_LEVELS[level].n}</b> <span className="muted">Round {round + 1} of 5</span></span><Dots at={round} results={here} /></div>
    <div className="vs" style={{ marginTop: 16 }}>{card(a, h.va, true)}<div className="stack" style={{ justifyItems: 'center', alignContent: 'center' }}>
      {done ? <><b className={h.out ? 'up' : 'down'} style={{ font: '600 22px var(--disp)' }}>{h.out ? 'Correct' : 'Wrong'}</b><span className="small muted">You said {h.pick}{h.out ? `, +${h.paid} points` : ''}</span>{last ? null : <button className="btn pri" onClick={() => play.nextRound(s)}>{round === 4 ? `Start level ${level + 2}` : 'Next round'}</button>}</>
        : <><button className="btn pri" style={{ minWidth: 120 }} onClick={() => play.call(s, 'higher')}>▲ Higher</button><button className="btn" style={{ minWidth: 120 }} onClick={() => play.call(s, 'lower')}>▼ Lower</button></>}
      <span className="small muted">Run {Progress.s.run} · best {Progress.s.best}</span></div>{card(b, h.vb, done)}</div>
    {done && round === 4 && !last ? <p style={{ marginTop: 16 }}><b>Level {level + 1} complete: {here.filter(Boolean).length} of 5 right.</b> <span className="muted">{2 - level} level{level ? '' : 's'} left.</span></p> : null}
    <Finished s={s} right={results.filter(Boolean).length} of={s.rounds.length} /></>;
}

/* ---- quiz ---- */
function Quiz() {
  const s = play.session('quiz')!, n = QUIZ.length, i = s.i, q = QUIZ[i], pick = s.answers[i], done = pick != null, right = play.quizRight(s);
  return <><Top title={play.GAMES.quiz} s={s}>Question {i + 1} of {n}. {right} right so far. The first answer counts.</Top><Dots at={i} results={QUIZ.map((x, k) => s.answers[k] == null ? null : s.answers[k] === x.a)} />
    <div style={{ maxWidth: 760, marginTop: 20 }}><p style={{ font: '600 24px/1.3 var(--disp)' }}>{q.q}</p>
      <div className="opts" style={{ marginTop: 18 }}>{q.o.map((o, j) => <button key={o} className={`opt ${done ? j === q.a ? 'ok' : j === pick ? 'no' : '' : ''}`} disabled={done} onClick={() => play.answer(s, j)}>{o}{done && j === q.a ? <span className="m up">✓ {j === pick ? 'Your answer, correct' : 'Correct answer'}</span> : done && j === pick ? <span className="m down">✕ Your answer</span> : null}</button>)}</div>
      {done ? <div className="panel" style={{ marginTop: 18 }}><p>{q.e}</p><p className="small muted" style={{ marginTop: 8 }}>{q.s}{pick === q.a ? `. ${s.paid[i] ? `+${s.paid[i]} points` : 'Points for this question were earned earlier'}` : ''}</p></div> : null}
      <div className="row sb" style={{ marginTop: 18 }}><button className="btn" onClick={() => play.goTo(s, (i + n - 1) % n)}>Previous</button><button className={`btn ${done && !s.done ? 'pri' : ''}`} onClick={() => play.goTo(s, (i + 1) % n)}>{done ? 'Next question' : 'Skip'}</button></div></div>
    <Finished s={s} right={right} of={n} /></>;
}

/* ---- match replay ---- */
function Forecast() {
  const f = Progress.s.preds.forecast;
  return <div className="panel" style={{ marginTop: 26 }}><h3>Open forecast: the official data</h3><p>Which role will have the least certain leader once the official dataset is loaded? (Lowest share of weight mixes won by its top player.)</p>
    <div className="body seg">{play.forecastRoles.map(k => <button key={k} aria-pressed={f?.pick === k} disabled={!!f} onClick={() => play.forecast(k)}>{POS[k].name}</button>)}</div>
    <p className="note">{!f ? 'One pick, 50 points. It stays open until there is a real result to settle it.' : f.settled && f.ans ? `Settled: it was ${POS[f.ans].name.toLowerCase()}. ${f.ans === f.pick ? 'You called it.' : 'Not this time.'}` : `Locked in: ${POS[f.pick].name}. Waiting for official data. It cannot be settled on demo data.`}</p></div>;
}
function Replay() {
  const s = play.session('predict'), top = <Top title={play.GAMES.predict} s={s}>These {isDemo() ? 'simulated ' : ''}matches are over. The result stays hidden until you lock a pick, and points are settled from the recorded match index.</Top>;
  if (!s) return <>{top}<div style={{ marginTop: 24 }}><Un>Match replays need player-match records, which this dataset does not include.</Un></div><Forecast /></>;
  const g = s.rounds[s.i], m = gameView().matches[g.mi], h = teamOf(m.home)!, a = teamOf(m.away)!, done = g.out != null, win = g.opts.find(o => o.id === g.win)!, left = s.rounds.findIndex((r, i) => r.out == null && i !== s.i);
  return <>{top}<div className="row w" style={{ marginTop: 22, gap: 8 }}>{s.rounds.map((r, n) => <button key={r.mi} className="ic" aria-pressed={n === s.i} onClick={() => play.goTo(s, n)}>Match {n + 1}{r.out == null ? '' : r.out ? ' ✓' : ' ✕'}</button>)}</div>
    <div className="panel" style={{ marginTop: 16 }}><div className="row" style={{ justifyContent: 'center', gap: 24, textAlign: 'center' }}><span className="row"><Crest t={h} size={38} /><b>{h.name}</b></span><span className="mid">{done ? `${m.hg}–${m.ag}` : 'v'}</span><span className="row"><b>{a.name}</b><Crest t={a} size={38} /></span></div>
      <p className="small muted" style={{ textAlign: 'center', marginTop: 8 }}>{isDemo() ? 'Simulated match, not a real result' : 'Historical replay'}, round {m.md}{done ? `. xG ${fmt(m.hxg, 1)}–${fmt(m.axg, 1)}` : ''}</p></div>
    <p style={{ margin: '18px 0 10px', fontWeight: 600 }}>Who had the highest match index for their role?</p>
    <div className="grid g3">{g.opts.map(o => { const r = G(o.id)!; return <button key={o.id} className={done ? mark(true, o.id, g.win, g.pick) : `opt ${g.tent === o.id ? 'ok' : ''}`} disabled={done} aria-pressed={(done ? g.pick : g.tent) === o.id} onClick={() => play.tentative(s, o.id)}><Avatar r={r} size={46} /><span>{r.p.name}<Small>{r.t.name}, {POS[r.pos].one}{done && o.id === g.pick ? '. Your pick' : ''}</Small></span>{done ? <span className="m"><b>{o.ix}</b></span> : null}</button>; })}</div>
    <div className="row w" style={{ marginTop: 16 }}>{done ? <><b>{g.out ? `You called it: +${g.paid} points.` : `It was ${G(g.win)!.p.name}, index ${win.ix}.`}</b>{left >= 0 ? <button className="btn pri" onClick={() => play.goTo(s, left)}>Next match</button> : null}</> : <><button className="btn pri" disabled={!g.tent} onClick={() => play.lock(s)}>Lock my pick</button><span className="small muted">One pick per match. 50 points if right.</span></>}</div>
    <Finished s={s} right={s.rounds.filter(r => r.out).length} of={s.rounds.length} /><Forecast /></>;
}

/* ---- Impact XI ---- */
function ImpactXI() {
  const s = play.session('xi'), title = play.GAMES.xi, { XI, XI_BUDGET, xiCost } = play;
  if (!s) return <TooFew title={title} />;
  const L = play.xiPicks(s), f = L.filter((r): r is Row => !!r), cost = f.reduce((x, r) => x + xiCost(r), 0), sel = s.slot, here = L[sel], pos = XI[sel][0], X = s.result;
  const clubs: Record<string, number> = {}; f.forEach(r => { clubs[r.p.teamId] = (clubs[r.p.teamId] || 0) + 1; });
  const best = [...f].sort((a, b) => (b.cpis! - xiCost(b)) - (a.cpis! - xiCost(a)))[0], list = gameModel().ranks[pos].filter(r => !f.includes(r) || here === r);
  return <><Top title={title} s={s}>Cost is reputation: the player’s conventional ranking score. Spend at most {XI_BUDGET} points, two players per club, and find impact others miss.</Top>
    <div className="hero xih" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)' }}><div><div className="pitch xi" style={{ aspectRatio: '100/94' }}><svg viewBox="0 0 70 70" preserveAspectRatio="none" aria-hidden="true"><rect x="2" y="2" width="66" height="66" /><path d="M2 35H68M18 68V56H52V68M18 2V14H52V2" /><circle cx="35" cy="35" r="8" /></svg>
      {XI.map(([p, x, y], i) => { const r = L[i]; return <button key={i} className="slot" style={{ left: `${x}%`, top: `${y}%` }} aria-pressed={i === sel} aria-label={`${POS[p].one} slot${r ? `: ${r.p.name}` : ''}`} onClick={() => play.xiSlot(s, i)}>{r ? <Avatar r={r} size={50} /> : <em>{p}</em>}<b>{r ? sur(r.p) : ''}</b>{r ? <span className="muted">{fmt(r.cpis)} for {xiCost(r)}</span> : null}</button>; })}</div>
      <div className="kp" style={{ marginTop: 16 }}><div><b className={cost > XI_BUDGET ? 'down' : ''}>{cost}</b><span>of {XI_BUDGET} reputation points</span></div><div><b>{f.length ? fmt(mean(f.map(r => r.cpis!)), 1) : '–'}</b><span>average impact, {f.length} of 11 picked</span></div>{best ? <div><b style={{ fontSize: 20, lineHeight: 1.5 }}>{sur(best.p)}</b><span>best value so far</span></div> : null}</div>
      {s.done && X ? <div className="panel" style={{ marginTop: 16 }}><h3>You {fmt(X.av, 1)}, model {fmt(X.v, 1)}</h3><p className="muted" style={{ marginTop: 6 }}>You reached {fmt(X.pct)}% of the model’s budget XI (cost {X.c}): {X.names.join(', ')}. {s.score} points were added to your total.</p><Again game="xi" /></div>
        : <div className="row w" style={{ marginTop: 14 }}><button className="btn pri" disabled={f.length < 11 || cost > XI_BUDGET} onClick={() => play.xiSubmit(s)}>Submit and compare with the model’s XI</button><span className="small muted">Select a chosen player again in the list to remove them.</span></div>}
      <p className="note">This averages individual scores. Partnerships and tactical fit are not modelled, so it does not predict how this team would perform.</p></div>
      <div className="panel"><h3>{s.done ? 'Options at' : 'Choose a'} {POS[pos].one}</h3><p>Sorted by impact{s.done ? '. This XI is submitted and locked.' : ''}</p>
        <div className="opts pk body">{list.map(r => { const mine = here === r, club = (clubs[r.p.teamId] || 0) - (here?.p.teamId === r.p.teamId ? 1 : 0) >= 2, over = cost - (here ? xiCost(here) : 0) + xiCost(r) > XI_BUDGET, bad = !mine && (club || over);
          return <button key={r.id} className={`opt ${mine ? 'ok' : ''}`} style={{ padding: '8px 12px', opacity: bad ? .45 : undefined }} disabled={bad || s.done} onClick={() => play.xiPick(s, r.id)}><Avatar r={r} size={36} /><span>{r.p.name}<Small>{r.t.name}{bad ? club ? ': two already picked' : ': over budget' : ''}</Small></span><span className="m num">{fmt(r.cpis)} <span className="muted">for {xiCost(r)}</span></span></button>; })}</div></div></div></>;
}
