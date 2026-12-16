import { useEffect, useState } from 'react';

const POKES = [
  '戳我也不会多出一笔收入。',
  '先记下来，回头再看花到哪了。',
  '我在呢，这本账我帮你看着。',
  '今天的小吃，记上了吗？',
];

export function Pet({ mood = 'happy', say, size = 112 }) {
  const [line, setLine] = useState(say || '');
  const [boop, setBoop] = useState(false);

  useEffect(() => {
    setLine(say || '');
  }, [say]);

  function poke() {
    setBoop(true);
    setLine(POKES[Math.floor(Math.random() * POKES.length)]);
    window.setTimeout(() => setBoop(false), 360);
  }

  const eyes = mood === 'happy'
    ? <path d="M58 74c4 6 8 6 12 0M90 74c4 6 8 6 12 0" />
    : (
      <>
        <circle cx="64" cy="76" r="3.2" fill="#241C18" stroke="none" />
        <circle cx="96" cy="76" r="3.2" fill="#241C18" stroke="none" />
      </>
    );
  const mouth = mood === 'worry'
    ? <path d="M70 96c6-5 14-5 20 0" />
    : <path d="M70 94c6 7 14 7 20 0" />;

  return (
    <button type="button" className={`pet pet-${mood} ${boop ? 'boop' : ''}`} onClick={poke} aria-label="摸摸圆圆">
      <svg width={size} height={size} viewBox="0 0 160 160" aria-hidden="true">
        <ellipse cx="80" cy="146" rx="34" ry="7" fill="rgba(36,28,24,.08)" />
        <g className="pet-body">
          <circle cx="80" cy="86" r="46" fill="#FFE3C4" />
          <circle cx="80" cy="48" r="16" fill="#FFE3C4" />
          <circle cx="80" cy="40" r="6" fill="#C2411D" />
          <ellipse cx="62" cy="92" rx="8" ry="5" fill="#F4B5A0" />
          <ellipse cx="98" cy="92" rx="8" ry="5" fill="#F4B5A0" />
          {mood === 'worry' ? <path d="M54 66l14 6M106 66l-14 6" /> : null}
          {eyes}
          {mouth}
          <path d="M42 112c8 16 68 16 76 0v10c-10 14-66 14-76 0z" fill="#C2411D" stroke="none" />
        </g>
      </svg>
      {line ? <span className="pet-say">{line}</span> : null}
    </button>
  );
}
