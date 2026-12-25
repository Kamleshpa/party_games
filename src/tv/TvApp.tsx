import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { freshRoom, Room, SAVE_KEY, type RoomState } from '../host/room';
import { createHostTransport, detectNetKind, type NetKind } from '../net/transport';
import { GAME_ORDER } from '../games/registry';
import { load, params, remove } from '../lib/storage';
import { roomCode } from '../lib/rand';
import { audioGraph, sfx, unlockAudio } from '../lib/sfx';
import { isMuted, loadVoices, playVoice, setMuted, voiceMs } from '../lib/voice';
import { duckMusic, setMusic, type Track } from '../lib/music';
import { Emo, setEmojiImages } from '../lib/Emo';
import { Confetti, JoinChip, TopStripe, Stage, type ConfettiHandle } from './common';
import { Lobby } from './Lobby';
import { TambolaTv } from '../games/tambola/Tv';
import { QuizTv } from '../games/common/QuizTv';
import { BustTv } from '../games/bust/Tv';
import { BlurTv } from '../games/blur/Tv';
import { LudoTv } from '../games/ludo/Tv';
import { STEPS, worthOf } from '../games/blur/engine';
import { bustChance } from '../games/bust/engine';

const RESUME_MS = 6 * 3600 * 1000;

let tvLock: any = null;
function keepTvAwake() {
  const req = () => {
    try {
      const nav: any = navigator;
      if (nav.wakeLock && (!tvLock || tvLock.released)) nav.wakeLock.request('screen').then((l: any) => (tvLock = l)).catch(() => {});
    } catch {
      /* unsupported */
    }
  };
  req();
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && req());
}

export function TvApp() {
  const [saved] = useState(() => {
    const s = load<RoomState | null>(SAVE_KEY, null);
    return s && s.v === 1 && Date.now() - s.savedAt < RESUME_MS ? s : null;
  });
  const [room, setRoom] = useState<Room | null>(null);
  const [net, setNet] = useState<NetKind>('p2p');
  const [status, setStatus] = useState<'splash' | 'starting' | 'error'>('splash');
  const [err, setErr] = useState('');

  async function begin(resume: boolean) {
    unlockAudio();
    loadVoices();
    setEmojiImages(true);
    try {
      const el: any = document.documentElement;
      const fs = el.requestFullscreen || el.webkitRequestFullscreen;
      if (fs) {
        const r = fs.call(el);
        if (r && r.catch) r.catch(() => {});
      }
    } catch {
      /* not allowed */
    }
    keepTvAwake();
    setStatus('starting');
    try {
      const kind = await detectNetKind();
      setNet(kind);
      let state = resume && saved ? saved : freshRoom(roomCode());
      if (!resume) remove(SAVE_KEY);
      let transport = await createHostTransport(kind);
      try {
        await transport.start(state.code);
      } catch (e) {
        if (resume) throw e;
        transport.stop();
        state = freshRoom(roomCode());
        transport = await createHostTransport(kind);
        await transport.start(state.code);
      }
      const r = new Room(transport, state, { voiceMs });
      r.start();
      const bots = Number(params().get('bots') || 0);
      if (bots > 0 && !state.players.some((p) => p.bot)) r.addBots(Math.min(12, bots));
      if (import.meta.env.DEV) (window as any).__room = r;
      setRoom(r);
    } catch (e: any) {
      setErr(String((e && e.message) || e));
      setStatus('error');
    }
  }

  if (room) return <TvRoom room={room} net={net} />;

  return (
    <Stage>
      <div className="tv splash">
        <TopStripe />
        <div className="splash-inner">
          <div className="splash-icons">
            <Emo e="🎲" size={110} />
            <Emo e="🎉" size={110} />
            <Emo e="🎤" size={110} />
          </div>
          <h1 className="splash-title">Party Night</h1>
          <p className="splash-sub">Tambola · Emoji Movie · Filmy Dialogues · Picture Abhi Baaki Hai · 90s Kids Quiz · Bank or Bust · Ludo</p>
          {status === 'splash' && (
            <div className="splash-buttons">
              <button className="big-btn" autoFocus onClick={() => begin(false)}>
                ▶ Start the Party!
              </button>
              {saved && (
                <button className="big-btn alt" onClick={() => begin(true)}>
                  ↩ Continue last party ({saved.code})
                </button>
              )}
              <p className="splash-tip">Press OK on your remote · turn the TV volume up 🔊</p>
            </div>
          )}
          {status === 'starting' && <p className="splash-tip">Setting up the room… ⏳</p>}
          {status === 'error' && (
            <div className="splash-buttons">
              <p className="splash-err">Couldn't connect ({err}). Please check the internet.</p>
              <button className="big-btn" autoFocus onClick={() => begin(false)}>
                🔁 Try again
              </button>
            </div>
          )}
        </div>
      </div>
    </Stage>
  );
}

interface Floater {
  id: number;
  emoji: string;
  name: string;
  color: string;
  x: number;
}
interface Toast {
  id: number;
  text: string;
  avatar?: string;
  color?: string;
}

let fxId = 0;

function TvRoom({ room, net }: { room: Room; net: NetKind }) {
  useSyncExternalStore(
    (cb) => room.subscribe(cb),
    () => room.version,
  );
  const s = room.s;
  const confetti = useRef<ConfettiHandle>(null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [muted, setMutedState] = useState(isMuted());

  useEffect(
    () =>
      room.onFx((f) => {
        if (f.t === 'sfx') sfx(f.name);
        else if (f.t === 'voice') playVoice(f.key);
        else if (f.t === 'confetti') confetti.current && confetti.current.fire(f.big);
        else if (f.t === 'react') {
          const p = room.ctx.player(f.pid);
          if (!p) return;
          const item: Floater = { id: ++fxId, emoji: f.emoji, name: p.name, color: p.color, x: 80 + Math.random() * 1700 };
          setFloaters((l) => l.slice(-24).concat(item));
          setTimeout(() => setFloaters((l) => l.filter((x) => x.id !== item.id)), 3400);
        } else if (f.t === 'toast') {
          const item: Toast = { id: ++fxId, text: f.text, avatar: f.avatar, color: f.color };
          setToasts((l) => l.slice(-3).concat(item));
          setTimeout(() => setToasts((l) => l.filter((x) => x.id !== item.id)), 3500);
        }
      }),
    [room],
  );

  // Corner buttons (music / sound) reachable with the remote: Down arrow focuses them.
  const [corner, setCorner] = useState<null | 'music' | 'sound'>(null);
  const cornerRef = useRef(corner);
  cornerRef.current = corner;
  const toggleMusic = () => room.captain({ cmd: 'music', on: room.s.music === false });
  const toggleSound = () => {
    const m = !isMuted();
    setMuted(m);
    setMutedState(m);
  };

  // Browsers block sound until someone presses a button; tell people if that's the case.
  const [sound, setSound] = useState<'ok' | 'blocked' | 'unsupported'>('ok');
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock);
    const id = setInterval(() => {
      const g = audioGraph();
      const supported = !!((window as any).AudioContext || (window as any).webkitAudioContext);
      setSound(!supported ? 'unsupported' : !g || g.ac.state !== 'running' ? 'blocked' : 'ok');
    }, 1000);
    return () => {
      clearInterval(id);
      window.removeEventListener('pointerdown', unlock);
    };
  }, []);

  // TV remote / keyboard controls (fallback when no captain phone)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      unlockAudio(); // any remote press counts as permission to play sound
      const st = room.s;
      const k = e.key;
      const code = e.keyCode;
      const focus = cornerRef.current;
      if (focus) {
        if (k === 'ArrowLeft' || k === 'ArrowRight') setCorner(focus === 'music' ? 'sound' : 'music');
        else if (k === 'Enter') focus === 'music' ? toggleMusic() : toggleSound();
        else if (k === 'ArrowUp' || k === 'Escape' || k === 'Backspace') setCorner(null);
        else return;
        e.preventDefault();
        return;
      }
      if (k === 'm' || code === 403) {
        toggleMusic(); // 'm' on a keyboard, red button on most TV remotes
        e.preventDefault();
        return;
      }
      if (k === 'ArrowDown') {
        setCorner('music');
        e.preventDefault();
        return;
      }
      if (st.phase === 'lobby') {
        const i = GAME_ORDER.indexOf(st.selected);
        if (k === 'ArrowRight') room.captain({ cmd: 'select', gameId: GAME_ORDER[(i + 1) % GAME_ORDER.length] });
        else if (k === 'ArrowLeft') room.captain({ cmd: 'select', gameId: GAME_ORDER[(i + GAME_ORDER.length - 1) % GAME_ORDER.length] });
        else if (k === 'Enter' && st.players.length > 0) room.captain({ cmd: 'start' });
        else return;
        e.preventDefault();
        return;
      }
      // Remote keys: Play/Pause (LG/Samsung send keyCode 415 / 19), 'n' = next (keyboard only).
      const paused = !!(st.gameId && st.game && st.game.paused);
      // Picture Abhi Baaki Hai without a phone: OK = reveal more (or the answer once it's clear) / next picture,
      // left = the team on turn got it right, right = wrong answer (the other team's turn).
      if (st.gameId === 'blur' && st.game && !st.ended && !paused) {
        const g = st.game;
        const ph = g.phase;
        if (ph === 'show' && k === 'ArrowLeft') room.tvAct({ k: 'right' });
        else if (ph === 'show' && k === 'ArrowRight') room.tvAct({ k: 'wrong' });
        else if (ph === 'show' && k === 'Enter') room.tvAct({ k: g.step < STEPS ? 'more' : 'nobody' });
        else if (k === 'Enter' && (ph === 'teams' || ph === 'reveal')) room.tvAct({ k: 'next' });
        if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'Enter') {
          e.preventDefault();
          return;
        }
      }
      // Ludo with the remote: OK = start / roll / move the chosen token, left/right = choose a token.
      if (st.gameId === 'ludo' && st.game && !st.ended && !paused) {
        const ph = st.game.phase;
        if (k === 'Enter') {
          if (ph === 'teams') room.tvAct({ k: 'start' });
          else if (ph === 'roll') room.tvAct({ k: 'roll' });
          else if (ph === 'pick') room.tvAct({ k: 'move' });
          e.preventDefault();
          return;
        }
        if ((k === 'ArrowLeft' || k === 'ArrowRight') && ph === 'pick') {
          room.tvAct({ k: 'cursor', d: k === 'ArrowLeft' ? -1 : 1 });
          e.preventDefault();
          return;
        }
      }
      if (st.ended && k === 'Enter') room.captain({ cmd: 'lobby' });
      else if (k === ' ' || k === 'p' || k === 'MediaPlayPause' || code === 10252) room.captain({ cmd: paused ? 'resume' : 'pause' });
      else if (k === 'MediaPlay' || code === 415) room.captain({ cmd: 'resume' });
      else if (k === 'MediaPause' || code === 19) room.captain({ cmd: 'pause' });
      else if (k === 'n' || k === 'MediaTrackNext') room.captain({ cmd: 'skip' });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [room]);

  // Background music follows the game: lobby groove, Tambola bhangra, quiz "thinking" tick.
  useEffect(() => {
    const st = room.s;
    const g = st.phase === 'game' ? st.game : null;
    let track: Track = 'lobby';
    let lvl = 1;
    if (g) {
      if (st.gameId === 'tambola') {
        track = g.phase === 'final' ? 'lobby' : 'tambola';
        lvl = g.nearFull ? 2 : 1;
      } else if (st.gameId === 'bust') {
        track = g.phase === 'final' ? 'lobby' : 'quiz';
        const fr = g.focus && g.rows ? g.rows[g.focus] : null;
        lvl = g.phase === 'standings' || g.phase === 'intro' || g.phase === 'deal' || g.phase === 'roundend' ? 0 : g.dare || (fr && fr.status === 'in' && bustChance(fr, g.pile) >= 0.4) ? 2 : 1;
      } else if (st.gameId === 'ludo') {
        track = g.phase === 'final' ? 'lobby' : 'tambola';
        const close = g.teams && g.teams.some((t: any) => t.tokens.filter((p: number) => p > 50).length === t.tokens.length);
        lvl = g.phase === 'teams' ? 0 : close ? 2 : 1;
      } else if (st.gameId === 'blur') {
        track = g.phase === 'final' ? 'lobby' : 'quiz';
        const w = g.phase === 'show' ? worthOf(g.step) : 10;
        lvl = g.phase === 'show' ? (w <= 4 ? 2 : 1) : 0;
      } else {
        track = g.phase === 'final' ? 'lobby' : 'quiz';
        lvl = g.phase === 'board' ? 2 : g.phase === 'reveal' ? 0 : 1;
      }
      if (g.paused) track = 'off';
    }
    duckMusic('show', !!(g && st.gameId === 'tambola' && g.show));
    setMusic(st.music === false ? 'off' : track, lvl);
  });
  useEffect(() => () => setMusic('off'), []);

  let body;
  if (s.phase === 'lobby' || !s.gameId) body = <Lobby room={room} net={net} />;
  else if (s.gameId === 'tambola') body = <TambolaTv room={room} s={s.game} />;
  else if (s.gameId === 'bust') body = <BustTv room={room} s={s.game} />;
  else if (s.gameId === 'blur') body = <BlurTv room={room} s={s.game} />;
  else if (s.gameId === 'ludo') body = <LudoTv room={room} s={s.game} />;
  else body = <QuizTv room={room} s={s.game} />;

  return (
    <Stage>
      <div className={'tv phase-' + s.phase + (s.gameId ? ' game-' + s.gameId : '')}>
        <TopStripe />
        {body}
        {s.phase === 'game' && <JoinChip code={s.code} />}
        <div className="floaters">
          {floaters.map((f) => (
            <div key={f.id} className="floater" style={{ left: f.x }}>
              <Emo e={f.emoji} size={110} />
              <span style={{ background: f.color }}>{f.name}</span>
            </div>
          ))}
        </div>
        <div className="toasts">
          {toasts.map((t) => (
            <div key={t.id} className="toast" style={{ borderColor: t.color }}>
              {t.avatar && <Emo e={t.avatar} size={56} />} <span>{t.text}</span>
            </div>
          ))}
        </div>
        <Confetti ref={confetti} />
        <button className={'mute-btn music-btn' + (corner === 'music' ? ' focused' : '')} onClick={toggleMusic}>
          <Emo e="🎵" size={40} className={s.music === false ? 'off' : ''} />
        </button>
        <button className={'mute-btn' + (corner === 'sound' ? ' focused' : '')} onClick={toggleSound}>
          <Emo e={muted ? '🔇' : '🔊'} size={40} />
        </button>
        {corner && (
          <div className="corner-tip">
            {corner === 'music' ? `Music: ${s.music === false ? 'OFF' : 'ON'}` : `Announcer & sounds: ${muted ? 'OFF' : 'ON'}`} · OK to switch · left/right to move · up to go back
          </div>
        )}
        {sound !== 'ok' && (
          <div className="sound-banner">
            {sound === 'blocked'
              ? '🔈 Sound is off — press OK on the remote (or click anywhere) to turn it on'
              : "🔈 This TV's browser can't play game sounds — try a laptop or streaming stick"}
          </div>
        )}
        {net === 'local' && <div className="net-badge">local test mode</div>}
      </div>
    </Stage>
  );
}
