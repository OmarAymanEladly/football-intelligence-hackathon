import { Component, useEffect, useState, type ReactNode } from 'react';
import { Link, Route, Routes, useLocation, useParams } from 'react-router';
import { POS, type Pos } from './engine/index.ts';
import { Footer, Header, Strip, Toast, Tooltip } from './components/chrome.tsx';
import { Un } from './components/ui.tsx';
import { settleForecast } from './fan/progress.ts';
import { loadDataset } from './model/source.ts';
import { BRAND, dataVersion, S, stateKey, useStore } from './model/store.ts';
import { Clubs } from './pages/Clubs.tsx';
import { Compare } from './pages/Compare.tsx';
import { Discover } from './pages/Discover.tsx';
import { Fan } from './pages/Fan.tsx';
import { Home } from './pages/Home.tsx';
import { Lab } from './pages/Lab.tsx';
import { Method } from './pages/Method.tsx';
import { Player } from './pages/Player.tsx';
import { Rankings } from './pages/Rankings.tsx';

/** One broken page must not take the rest of the site down. Tries again when the settings (`retry`) change. */
class PageBoundary extends Component<{ children: ReactNode; retry: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(before: { retry: string }) { if (this.state.error && before.retry !== this.props.retry) this.setState({ error: null }); }
  render() {
    return this.state.error ? <Un>This page could not be drawn from the current dataset. The other pages still work. <span className="dim">{this.state.error.message}</span></Un> : this.props.children;
  }
}

const RankingsPage = () => { const { pos } = useParams(); return <Rankings pos={pos && Object.hasOwn(POS, pos) ? pos as Pos : 'DM'} />; };
const PlayerPage = () => <Player id={useParams().id!} />;
const ComparePage = () => { const { ids } = useParams(); return <Compare ids={ids ? ids.split(',') : S.cmp} />; };
const ClubsPage = () => <Clubs id={useParams().id} />;
const FanPage = () => <Fan game={useParams().game} />;

export function App() {
  useStore();
  const here = useLocation(), [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const load = () => { setStatus('loading'); loadDataset().then(() => { settleForecast(); setStatus('ready'); }, (e: unknown) => { console.error(e); setStatus('failed'); }); };
  useEffect(load, []);
  useEffect(() => { document.documentElement.dataset.theme = S.theme; document.body.classList.toggle('analyst', S.analyst); });
  useEffect(() => { if (!new URLSearchParams(location.hash.split('?')[1]).get('at')) scrollTo(0, 0); }, [here.pathname]);
  useEffect(() => { const h = document.querySelector('main h1')?.textContent; document.title = (h ? `${h} | ` : '') + BRAND; });

  if (status !== 'ready') return <main><div className="wrap splash" role="status">{status === 'loading' ? <><i aria-hidden="true" /><p>Loading the league…</p></> : <><h1>The data could not be loaded</h1><p className="muted">Neither the server nor the backup copy answered. Check your connection and try again.</p><p><button className="btn pri" onClick={load}>Try again</button></p></>}</div></main>;
  return <><div className="stick"><Strip /><Header /></div>
    <main><div className="wrap" id="app"><PageBoundary key={here.pathname + dataVersion()} retry={stateKey()}><Routes>
      <Route path="/" element={<Home />} />
      <Route path="/rankings/:pos?" element={<RankingsPage />} />
      <Route path="/player/:id" element={<PlayerPage />} />
      <Route path="/compare/:ids?" element={<ComparePage />} />
      <Route path="/discover" element={<Discover />} />
      <Route path="/clubs/:id?" element={<ClubsPage />} />
      <Route path="/lab" element={<Lab />} />
      <Route path="/method" element={<Method />} />
      <Route path="/fan/:game?" element={<FanPage />} />
      <Route path="*" element={<Un>Page not found. <Link to="/">Go to the Final Six</Link></Un>} />
    </Routes></PageBoundary></div></main><Footer /><Tooltip /><Toast /></>;
}
