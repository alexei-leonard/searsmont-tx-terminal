import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import { Shield, Lock, Unlock } from 'lucide-react';

const VERTICALS = [
  'All Verticals',
  'Elevator Contractor',
  'Water Well Driller/Pump Installer',
  'Used Auto Parts Recycler',
  'Electrical Sign Contractor',
];

export default function App() {
  const [session, setSession] = useState(null);
  const [rows, setRows] = useState([]);
  const [counties, setCounties] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);

  // Filters
  const [vertical, setVertical] = useState('All Verticals');
  const [county, setCounty] = useState('All Counties');
  const [only90d, setOnly90d] = useState(false);

  // Broker login
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => listener.subscription.unsubscribe();
  }, []);

  // Load distinct TX counties once for the dropdown
  useEffect(() => {
    supabase
      .from('tx_counties')
      .select('business_county')
      .then(({ data, error }) => {
        if (!error && data) {
          setCounties(data.map((c) => c.business_county));
        }
      });
  }, []);

  useEffect(() => {
    fetchData();
  }, [session, vertical, county, only90d]);

  async function fetchData() {
    setLoading(true);
    const table = session ? 'tx_tdlr_licenses' : 'tx_public_teaser';
    const today = new Date().toISOString().split('T')[0];
    let query = supabase.from(table).select('*', { count: 'exact' });

    if (vertical !== 'All Verticals') {
      query = query.eq('license_type', vertical);
    }
    if (county !== 'All Counties') {
      query = query.eq('business_county', county);
    }
    if (only90d) {
      if (session) {
        const plus90 = new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0];
        query = query.gte('expiration_date', today).lte('expiration_date', plus90);
      } else {
        query = query.eq('expiring_90d', true);
      }
    } else {
      query = query.gte('expiration_date', today);
    }

    const { data, count, error } = await query
      .order('expiration_date', { ascending: true })
      .limit(200);

    if (!error) {
      setRows(data || []);
      setTotalCount(count || 0);
    }
    setLoading(false);
  }

  async function handleLogin(e) {
    e.preventDefault();
    setAuthMsg('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setAuthMsg(error.message);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
  }

  return (
    <div className="container">
      <div className="header">
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shield size={20} color="#34d399" />
            Searsmont Risk — TX Specialty E&amp;S Ledger
          </h1>
          <div className="subtitle">
            {session ? (
              <span style={{ color: '#34d399' }}>
                <Unlock size={13} style={{ verticalAlign: 'middle' }} /> Broker Mode: Full PII &amp; Contact Data Unlocked
              </span>
            ) : (
              <span>
                <Lock size={13} style={{ verticalAlign: 'middle' }} /> Public Teaser Mode: Names &amp; Contacts Masked
              </span>
            )}
          </div>
        </div>

        {session ? (
          <button className="secondary" onClick={handleLogout}>Sign Out</button>
        ) : (
          <form className="login-bar" onSubmit={handleLogin}>
            <input type="email" placeholder="Broker email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="submit">Unlock</button>
          </form>
        )}
      </div>

      {authMsg && <div style={{ color: '#f59e0b', marginBottom: 12, fontSize: '0.85rem' }}>{authMsg}</div>}

      <div className="kpis">
        <div className="card">
          <div className="card-label">Matching Accounts</div>
          <div className="card-val">{totalCount.toLocaleString()}</div>
        </div>
        <div className="card">
          <div className="card-label">Showing (Sorted by Soonest Exp.)</div>
          <div className="card-val">{rows.length}</div>
        </div>
        <div className="card">
          <div className="card-label">Data Source</div>
          <div className="card-val" style={{ fontSize: '1.1rem', marginTop: 10 }}>
            {session ? 'tx_tdlr_licenses' : 'tx_public_teaser'}
          </div>
        </div>
      </div>

      <div className="controls">
        <select value={vertical} onChange={(e) => setVertical(e.target.value)}>
          {VERTICALS.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>

        <select value={county} onChange={(e) => setCounty(e.target.value)}>
          <option value="All Counties">All TX Counties ({counties.length})</option>
          {counties.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>

        <label className="toggle">
          <input type="checkbox" checked={only90d} onChange={(e) => setOnly90d(e.target.checked)} />
          Expiring in 90 Days
        </label>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Business Name</th>
              <th>License #</th>
              <th>Vertical</th>
              <th>County</th>
              <th>Expiration</th>
              {session && <th>Phone</th>}
              {session && <th>Address</th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={session ? 7 : 5}>Loading Texas TDLR records...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={session ? 7 : 5}>No matching records found.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td><strong>{session ? r.business_name : r.masked_business_name}</strong></td>
                  <td style={{ fontFamily: 'monospace' }}>
                    {session ? (
                      <a
                        href="https://www.tdlr.texas.gov/LicenseSearch/"
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: '#34d399', textDecoration: 'none' }}
                        title="Verify on TDLR"
                      >
                        {r.license_number}
                      </a>
                    ) : (
                      r.masked_license_number || '—'
                    )}
                  </td>
                  <td>{r.license_type}</td>
                  <td>{r.business_county || '—'}</td>
                  <td>
                    <span className={`badge ${r.expiring_90d ? 'warn' : ''}`}>
                      {r.expiration_date || 'N/A'}
                    </span>
                  </td>
                  {session && <td>{r.business_phone || r.owner_phone || '—'}</td>}
                  {session && <td>{r.business_address ? `${r.business_address}, ${r.business_city_state_zip || ''}` : '—'}</td>}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
