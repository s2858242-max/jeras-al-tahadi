import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import { BellRing, Globe2, Bluetooth, Plus, LogIn, RotateCcw, Crown, Copy, ArrowRight, Wifi, Users, ShieldCheck } from 'lucide-react';
import './style.css';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && key ? createClient(url, key) : null;

function App() {
  const [mode, setMode] = useState('');
  const [page, setPage] = useState('home');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [room, setRoom] = useState(null);
  const [players, setPlayers] = useState([]);
  const [me, setMe] = useState(null);
  const [hostToken, setHostToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const isHost = Boolean(hostToken);
  const ready = Boolean(supabase);

  const winner = useMemo(() => players.find(p => p.id === room?.winner_player_id), [players, room]);

  async function refreshRoom(roomId) {
    if (!supabase) return;
    const [{ data: r }, { data: p }] = await Promise.all([
      supabase.from('rooms').select('id,code,winner_player_id,round_no').eq('id', roomId).single(),
      supabase.from('players').select('id,name,joined_at').eq('room_id', roomId).order('joined_at')
    ]);
    if (r) setRoom(r);
    if (p) setPlayers(p);
  }

  useEffect(() => {
    if (!room?.id || !supabase) return;
    refreshRoom(room.id);
    const channel = supabase.channel(`room-${room.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${room.id}` }, payload => {
        if (payload.new) setRoom(old => ({ ...old, ...payload.new }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${room.id}` }, () => refreshRoom(room.id))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [room?.id]);

  async function createRoom() {
    setError(''); setBusy(true);
    try {
      const { data, error } = await supabase.rpc('create_buzzer_room', { p_name: name.trim() || 'المتحكم' });
      if (error) throw error;
      setRoom({ id: data.room_id, code: data.code, winner_player_id: null, round_no: 1 });
      setPlayers([{ id: data.player_id, name: name.trim() || 'المتحكم' }]);
      setMe(data.player_id); setHostToken(data.host_token); setPage('room');
    } catch (e) { setError(e.message || 'تعذر إنشاء الغرفة.'); }
    finally { setBusy(false); }
  }

  async function joinRoom() {
    setError(''); setBusy(true);
    try {
      const { data, error } = await supabase.rpc('join_buzzer_room', { p_code: code.trim(), p_name: name.trim() || 'المتسابق' });
      if (error) throw error;
      setRoom({ id: data.room_id, code: code.trim(), winner_player_id: data.winner_player_id, round_no: data.round_no });
      setMe(data.player_id); setHostToken(''); setPage('room');
    } catch (e) { setError(e.message || 'تعذر الانضمام للغرفة.'); }
    finally { setBusy(false); }
  }

  async function pressBuzzer() {
    if (!me || !room || room.winner_player_id) return;
    setError('');
    try {
      const { data, error } = await supabase.rpc('press_buzzer', { p_room_id: room.id, p_player_id: me });
      if (error) throw error;
      if (data?.winner_player_id) setRoom(r => ({ ...r, winner_player_id: data.winner_player_id }));
      await refreshRoom(room.id);
    } catch (e) { setError(e.message || 'تعذر تسجيل الضغطة.'); }
  }

  async function resetRound() {
    setError('');
    try {
      const { error } = await supabase.rpc('reset_buzzer_round', { p_room_id: room.id, p_host_token: hostToken });
      if (error) throw error;
      await refreshRoom(room.id);
    } catch (e) { setError(e.message || 'تعذرت إعادة الجولة.'); }
  }

  function copyCode() {
    navigator.clipboard?.writeText(room.code).then(() => setNotice('تم نسخ رمز الغرفة')).catch(() => setNotice(`رمز الغرفة: ${room.code}`));
    setTimeout(() => setNotice(''), 2200);
  }

  function chooseMode(next) {
    setMode(next);
    if (next === 'bluetooth') setNotice('وضع البلوتوث المباشر بين هاتفين غير مدعوم بشكل موثوق من متصفحات الجوال. استخدم وضع الإنترنت حالياً.');
    else setNotice('');
  }

  if (!ready) return <main className="shell"><section className="hero"><div className="logo"><BellRing size={30}/></div><h1>جرس التحدي</h1><p>خلّ السرعة تحسم المنافسة!</p></section><div className="panel setup"><h2>باقي إعداد واحد قبل التشغيل</h2><p>اربط المشروع بقاعدة بيانات Supabase لتعمل الغرف بين أجهزة مختلفة.</p><ol><li>أنشئ مشروعاً مجانياً في Supabase.</li><li>نفّذ ملف <b>supabase.sql</b> المرفق في SQL Editor.</li><li>انسخ بيانات المشروع إلى ملف <b>.env</b> حسب <b>.env.example</b>.</li><li>ارفع المجلد إلى Vercel.</li></ol><p className="muted">واجهة الموقع جاهزة، لكن إنشاء الغرف يحتاج مفاتيح مشروعك الخاصة.</p></div></main>;

  return <main className="shell">
    <header className="top"><div className="brand"><div className="brand-icon"><BellRing size={22}/></div><span>جرس التحدي</span></div><span className="live"><i/> مباشر</span></header>
    {page === 'home' && <>
      <section className="hero"><div className="hero-bell"><BellRing size={42}/></div><p className="eyebrow">تحدّ من الأسرع</p><h1>مستعد تضغط<br/><span>قبل الكل؟</span></h1><p className="sub">أنشئ غرفة، شارك الرمز، وخَلّ الجرس يحدد الفائز.</p></section>
      <section className="panel"><h2>اختر طريقة الاتصال</h2>
        <button className={`mode ${mode === 'internet' ? 'selected' : ''}`} onClick={() => chooseMode('internet')}><span className="mode-icon"><Globe2/></span><span className="mode-copy"><b>الإنترنت</b><small>كل لاعب من أي شبكة أو مكان</small></span><span className="radio"/></button>
        <button className={`mode ${mode === 'bluetooth' ? 'selected' : ''}`} onClick={() => chooseMode('bluetooth')}><span className="mode-icon"><Bluetooth/></span><span className="mode-copy"><b>البلوتوث</b><small>للأجهزة القريبة والمتوافقة</small></span><span className="radio"/></button>
        {mode === 'bluetooth' && <div className="warning">حالياً لا يمكن ضمان اتصال هاتفين مباشرة عبر البلوتوث من موقع ويب، خصوصاً على iPhone. وضع الإنترنت هو الخيار العامل بين جميع الأجهزة.</div>}
        <label>اسمك</label><input value={name} onChange={e => setName(e.target.value)} placeholder="اكتب اسمك" maxLength={24}/>
        <div className="actions"><button className="primary" disabled={!mode || mode === 'bluetooth' || busy} onClick={createRoom}><Plus size={18}/> إنشاء غرفة</button><button className="secondary" disabled={!mode || mode === 'bluetooth'} onClick={() => setPage('join')}><LogIn size={18}/> دخول برمز</button></div>
        {error && <p className="error">{error}</p>}{notice && <p className="notice">{notice}</p>}
      </section>
      <p className="foot"><ShieldCheck size={15}/> متسابقان فقط في كل غرفة · أول ضغطة تفوز</p>
    </>}
    {page === 'join' && <section className="panel form-panel"><button className="back" onClick={() => setPage('home')}><ArrowRight size={17}/> رجوع</button><h2>الانضمام إلى غرفة</h2><p className="muted">أدخل الرمز الذي أعطاك إياه المتحكم.</p><label>رمز الغرفة</label><input className="code-input" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="مثال: A7K29P" maxLength={6}/><button className="primary full" disabled={code.trim().length < 4 || busy} onClick={joinRoom}><LogIn size={18}/> انضمام</button>{error && <p className="error">{error}</p>}</section>}
    {page === 'room' && <section className="panel room-panel">
      <div className="room-head"><div><span className="muted small">رمز الغرفة</span><div className="room-code">{room.code}</div></div><button className="copy" onClick={copyCode}><Copy size={17}/> نسخ</button></div>
      <div className="players"><div className="section-title"><Users size={17}/> المتسابقون <span>{players.length}/2</span></div><div className="player-list">{players.map((p, i) => <div className={`player ${p.id === me ? 'mine' : ''}`} key={p.id}><span className="avatar">{i + 1}</span><b>{p.name}{p.id === me ? ' (أنت)' : ''}</b>{p.id === room.winner_player_id && <Crown className="crown" size={19}/>}</div>)}{players.length < 2 && <div className="waiting">بانتظار المتسابق الثاني…</div>}</div></div>
      {winner ? <div className="winner"><Crown size={35}/><span>الفائز هو</span><strong>{winner.name}</strong><small>أحسنت! سبقت الجميع 🎉</small></div> : <div className="buzzer-area"><p>{players.length < 2 ? 'بانتظار انضمام المتسابق الثاني' : 'استعد… أول ضغطة تفوز!'}</p><button className="buzzer" disabled={players.length < 2} onClick={pressBuzzer}><BellRing size={44}/><b>اضغط!</b></button><small>لا تضغط إلا بعد بدء السؤال</small></div>}
      {isHost && <button className="reset" onClick={resetRound}><RotateCcw size={17}/> إعادة الجولة</button>}
      {notice && <p className="notice">{notice}</p>}{error && <p className="error">{error}</p>}
      <button className="leave" onClick={() => { setPage('home'); setRoom(null); setPlayers([]); setMe(null); setHostToken(''); setMode(''); setNotice(''); }}>الخروج من الغرفة</button>
    </section>}
    <footer>جرس التحدي <span>•</span> منافسة عادلة وفورية</footer>
  </main>;
}

createRoot(document.getElementById('root')).render(<App/>);
