import { memo, type ReactElement } from 'react';

/**
 * Illustrated backdrops for the player stage, drawn in flat SVG so they stay sharp at any size
 * and cost nothing to download. The picture is anchored to the bottom (`xMidYMax slice`), so the
 * floor or lawn always sits under the presenter's feet and the top is cropped on wide screens.
 * The middle third is kept plain so the presenter stands out.
 */

export type SceneName = 'office' | 'garden';

const SCENES: readonly SceneName[] = ['office', 'garden'];

/** Modules take turns: 1 office, 2 garden, 3 office, ... */
export function sceneForModule(order: number): SceneName {
  const i = Math.max(0, Math.floor(order) - 1) % SCENES.length;
  return SCENES[i] ?? 'office';
}

/** Small seeded random so the drawing is identical on every render and every visit. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const StageScene = memo(function StageScene({ scene }: { scene: SceneName }): ReactElement {
  return (
    <svg
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMax slice"
      className="absolute inset-0 h-full w-full"
      aria-hidden
    >
      {scene === 'garden' ? <Garden /> : <Office />}
    </svg>
  );
});

/* ------------------------------------------------------------------ */
/* Office                                                              */
/* ------------------------------------------------------------------ */

const BOOK_COLOURS = ['#e76f51', '#2a9d8f', '#264653', '#e9c46a', '#f4a261', '#6d597a', '#457b9d'];

function Office(): ReactElement {
  const rnd = seeded(7);
  // Floor boards converge toward a vanishing point above the stage.
  const vx = 800;
  const vy = 420;
  const boards = Array.from({ length: 25 }, (_, k) => {
    const i = k - 12;
    const x2 = vx + i * 140;
    const t = (600 - vy) / (900 - vy);
    return { x1: vx + (x2 - vx) * t, x2 };
  });
  const shelves = [130, 240, 350, 460];
  const books = shelves.flatMap((top, s) => {
    const out: { x: number; y: number; w: number; h: number; c: string; tilt: number }[] = [];
    let x = 1140;
    const end = s % 2 === 0 ? 1400 : 1480;
    while (x < end) {
      const w = 14 + Math.floor(rnd() * 14);
      const h = 62 + Math.floor(rnd() * 34);
      out.push({
        x,
        y: top + 104 - h,
        w,
        h,
        c: BOOK_COLOURS[Math.floor(rnd() * BOOK_COLOURS.length)] ?? '#457b9d',
        tilt: rnd() < 0.08 ? 8 : 0,
      });
      x += w + 3;
    }
    return out;
  });
  const city = Array.from({ length: 11 }, (_, i) => ({
    x: 92 + i * 38 + Math.floor(rnd() * 8),
    w: 30 + Math.floor(rnd() * 16),
    h: 90 + Math.floor(rnd() * 190),
    c: rnd() < 0.5 ? '#8fb3cf' : '#a9c6dc',
  }));

  return (
    <>
      <defs>
        <linearGradient id="of-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f7f1e6" />
          <stop offset="1" stopColor="#eadcc4" />
        </linearGradient>
        <linearGradient id="of-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c99868" />
          <stop offset="1" stopColor="#9a6538" />
        </linearGradient>
        <linearGradient id="of-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fcdf0" />
          <stop offset="1" stopColor="#e6f5fc" />
        </linearGradient>
        <linearGradient id="of-panel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8a6443" />
          <stop offset="1" stopColor="#6e4c30" />
        </linearGradient>
        <radialGradient id="of-lamp" cx="0.5" cy="0" r="1">
          <stop offset="0" stopColor="#fff3c4" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff3c4" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="of-sun" cx="0.85" cy="0.1" r="0.9">
          <stop offset="0" stopColor="#fffbe8" stopOpacity="0.8" />
          <stop offset="1" stopColor="#fffbe8" stopOpacity="0" />
        </radialGradient>
        <clipPath id="of-window">
          <rect x="80" y="90" width="420" height="380" rx="6" />
        </clipPath>
      </defs>

      {/* Wall and floor */}
      <rect width="1600" height="600" fill="url(#of-wall)" />
      <rect y="600" width="1600" height="300" fill="url(#of-floor)" />
      {boards.map((b, i) => (
        <line
          key={i}
          x1={b.x1}
          y1="600"
          x2={b.x2}
          y2="900"
          stroke="#7d4f2a"
          strokeOpacity="0.28"
          strokeWidth="2"
        />
      ))}
      {[630, 680, 760, 870].map((y) => (
        <line key={y} x1="0" y1={y} x2="1600" y2={y} stroke="#7d4f2a" strokeOpacity="0.12" />
      ))}
      <rect y="586" width="1600" height="16" fill="#dccbb0" />
      <rect y="600" width="1600" height="3" fill="#000" opacity="0.08" />

      {/* Window with a city view */}
      <g clipPath="url(#of-window)">
        <rect x="80" y="90" width="420" height="380" fill="url(#of-sky)" />
        <g className="stage-cloud">
          <ellipse cx="180" cy="160" rx="46" ry="16" fill="#fff" opacity="0.9" />
          <ellipse cx="210" cy="150" rx="30" ry="18" fill="#fff" opacity="0.9" />
          <ellipse cx="390" cy="200" rx="40" ry="13" fill="#fff" opacity="0.8" />
        </g>
        {city.map((b, i) => (
          <g key={i}>
            <rect x={b.x} y={470 - b.h} width={b.w} height={b.h} fill={b.c} />
            {Array.from({ length: Math.floor(b.h / 22) }, (_, r) => (
              <rect
                key={r}
                x={b.x + 6}
                y={470 - b.h + 10 + r * 22}
                width={b.w - 12}
                height="6"
                fill="#e8f3fb"
                opacity="0.7"
              />
            ))}
          </g>
        ))}
        <rect x="80" y="420" width="420" height="50" fill="#7fa98a" opacity="0.6" />
      </g>
      <rect
        x="80"
        y="90"
        width="420"
        height="380"
        rx="6"
        fill="none"
        stroke="#fff"
        strokeWidth="12"
      />
      <line x1="220" y1="90" x2="220" y2="470" stroke="#fff" strokeWidth="8" />
      <line x1="360" y1="90" x2="360" y2="470" stroke="#fff" strokeWidth="8" />
      <line x1="80" y1="290" x2="500" y2="290" stroke="#fff" strokeWidth="8" />
      <rect x="64" y="468" width="452" height="14" rx="3" fill="#fff" />
      <rect x="64" y="480" width="452" height="4" fill="#000" opacity="0.06" />

      {/* Low cabinet under the window */}
      <rect x="100" y="490" width="380" height="100" rx="6" fill="#fdfaf4" />
      <rect
        x="100"
        y="490"
        width="380"
        height="100"
        rx="6"
        fill="none"
        stroke="#d9ccb5"
        strokeWidth="2"
      />
      <line x1="290" y1="496" x2="290" y2="584" stroke="#d9ccb5" strokeWidth="2" />
      <rect x="270" y="530" width="6" height="22" rx="3" fill="#b8a688" />
      <rect x="304" y="530" width="6" height="22" rx="3" fill="#b8a688" />
      {/* Desk plant and a mug on the cabinet */}
      <path d="M150 490 l8 -34 h34 l8 34z" fill="#e07a5f" />
      <path d="M175 458 C150 420 130 412 128 392 C152 400 168 420 175 452 Z" fill="#4f9a55" />
      <path d="M175 458 C190 410 212 396 226 384 C222 412 200 436 178 458 Z" fill="#62b36a" />
      <path d="M175 458 C172 420 176 400 182 376 C190 404 186 430 178 458 Z" fill="#3f8a48" />
      <rect x="420" y="462" width="26" height="28" rx="4" fill="#2a9d8f" />
      <path d="M446 470 a8 8 0 0 1 0 14" fill="none" stroke="#2a9d8f" strokeWidth="4" />

      {/* Wood slat feature wall behind the presenter */}
      <rect x="570" y="40" width="460" height="548" rx="4" fill="url(#of-panel)" />
      {Array.from({ length: 19 }, (_, i) => (
        <rect
          key={i}
          x={582 + i * 24}
          y="48"
          width="12"
          height="532"
          rx="2"
          fill="#9b7350"
          opacity="0.55"
        />
      ))}
      <rect x="570" y="40" width="460" height="548" rx="4" fill="url(#of-lamp)" />

      {/* Pendant lamps */}
      {[700, 900].map((x) => (
        <g key={x}>
          <line x1={x} y1="0" x2={x} y2="70" stroke="#3d3d3d" strokeWidth="2" />
          <path d={`M${x - 34} 108 a34 34 0 0 1 68 0 z`} fill="#2f3e46" />
          <ellipse cx={x} cy="108" rx="34" ry="5" fill="#fff4c9" />
          <ellipse cx={x} cy="170" rx="90" ry="70" fill="url(#of-lamp)" />
        </g>
      ))}

      {/* Bookshelf */}
      <rect x="1120" y="120" width="380" height="470" rx="4" fill="#8a5a35" />
      <rect x="1132" y="130" width="356" height="452" fill="#6f4628" />
      {shelves.map((y) => (
        <rect key={y} x="1132" y={y + 104} width="356" height="10" fill="#9c6a42" />
      ))}
      {books.map((b, i) => (
        <rect
          key={i}
          x={b.x}
          y={b.y}
          width={b.w}
          height={b.h}
          rx="2"
          fill={b.c}
          transform={b.tilt ? `rotate(${b.tilt} ${b.x} ${b.y + b.h})` : undefined}
        />
      ))}
      {/* Small plant and a box on the shelves */}
      <path d="M1420 234 l6 -26 h28 l6 26z" fill="#f4f1de" />
      <circle cx="1440" cy="194" r="18" fill="#57a05e" />
      <circle cx="1426" cy="202" r="12" fill="#4a9152" />
      <circle cx="1455" cy="204" r="12" fill="#66b46c" />
      <rect x="1410" y="410" width="66" height="44" rx="3" fill="#e9c46a" />
      <rect x="1410" y="410" width="66" height="10" fill="#d4ad4f" />

      {/* Wall clock */}
      <circle cx="1310" cy="70" r="34" fill="#fff" stroke="#2f3e46" strokeWidth="5" />
      <line
        x1="1310"
        y1="70"
        x2="1310"
        y2="48"
        stroke="#2f3e46"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <line
        x1="1310"
        y1="70"
        x2="1326"
        y2="78"
        stroke="#2f3e46"
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* Tall floor plants at the edges */}
      <FloorPlant x={1560} y={640} scale={1.15} />
      <FloorPlant x={40} y={660} scale={1.25} flip />

      {/* Rug under the presenter */}
      <ellipse cx="800" cy="712" rx="410" ry="84" fill="#000" opacity="0.08" />
      <ellipse cx="800" cy="705" rx="400" ry="80" fill="#4a6fa5" />
      <ellipse
        cx="800"
        cy="705"
        rx="360"
        ry="66"
        fill="none"
        stroke="#f1e3c8"
        strokeOpacity="0.8"
        strokeWidth="5"
      />
      <ellipse cx="800" cy="705" rx="300" ry="50" fill="#5b82b8" />

      {/* Sunlight falling in from the window */}
      <polygon points="80,470 500,470 760,900 220,900" fill="#fff8dc" opacity="0.12" />
      <rect width="1600" height="900" fill="url(#of-sun)" />
    </>
  );
}

function FloorPlant({
  x,
  y,
  scale,
  flip = false,
}: {
  x: number;
  y: number;
  scale: number;
  flip?: boolean;
}): ReactElement {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`}>
      <g className="stage-sway">
        <path d="M0 -60 C-60 -150 -110 -170 -130 -250 C-70 -220 -30 -160 -4 -70 Z" fill="#3f8a48" />
        <path d="M0 -60 C20 -170 60 -230 110 -280 C100 -200 60 -130 6 -62 Z" fill="#57a05e" />
        <path d="M0 -60 C-10 -180 -2 -260 18 -330 C34 -250 24 -160 6 -60 Z" fill="#4a9152" />
        <path d="M0 -60 C-40 -120 -90 -140 -150 -150 C-100 -110 -50 -90 -2 -58 Z" fill="#66b46c" />
        <path d="M0 -60 C40 -110 90 -130 140 -140 C100 -96 50 -80 4 -58 Z" fill="#3f8a48" />
      </g>
      <path d="M-44 -64 h88 l-12 78 h-64z" fill="#f4f1de" />
      <rect x="-48" y="-70" width="96" height="12" rx="4" fill="#e9e4cf" />
      <ellipse cx="0" cy="16" rx="46" ry="8" fill="#000" opacity="0.15" />
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Garden                                                              */
/* ------------------------------------------------------------------ */

function Garden(): ReactElement {
  const rnd = seeded(21);
  const planks = Array.from({ length: 36 }, (_, i) => ({
    x: i * 45,
    shade: rnd() < 0.5 ? '#c99263' : '#bf8657',
  }));
  const farTrees = Array.from({ length: 14 }, (_, i) => ({
    x: i * 120 + Math.floor(rnd() * 50),
    r: 50 + Math.floor(rnd() * 40),
  }));
  const bushes = Array.from({ length: 22 }, (_, i) => ({
    x: i * 76 + Math.floor(rnd() * 30),
    r: 34 + Math.floor(rnd() * 22),
    c: rnd() < 0.5 ? '#4f9e3f' : '#5cae48',
  }));
  const blades = Array.from({ length: 90 }, () => ({
    x: Math.floor(rnd() * 1600),
    h: 18 + Math.floor(rnd() * 30),
    lean: Math.floor(rnd() * 16) - 8,
  }));

  return (
    <>
      <defs>
        <linearGradient id="gd-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7cc8ef" />
          <stop offset="1" stopColor="#d9f1fb" />
        </linearGradient>
        <linearGradient id="gd-lawn" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a5dd63" />
          <stop offset="1" stopColor="#6cbb3c" />
        </linearGradient>
        <linearGradient id="gd-fence-shade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.18" />
          <stop offset="0.35" stopColor="#000" stopOpacity="0" />
          <stop offset="0.65" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.18" />
        </linearGradient>
        <radialGradient id="gd-sun" cx="0.5" cy="0" r="0.8">
          <stop offset="0" stopColor="#fffbe0" stopOpacity="0.9" />
          <stop offset="1" stopColor="#fffbe0" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Sky, sun and clouds */}
      <rect width="1600" height="600" fill="url(#gd-sky)" />
      <rect width="1600" height="600" fill="url(#gd-sun)" />
      <g className="stage-cloud">
        <Cloud x={560} y={90} s={1.2} />
        <Cloud x={980} y={60} s={0.9} />
        <Cloud x={1250} y={150} s={0.7} />
      </g>

      {/* Distant trees */}
      {farTrees.map((t, i) => (
        <g key={i} opacity="0.75">
          <circle cx={t.x} cy={330} r={t.r} fill="#9fd07f" />
          <circle cx={t.x + t.r * 0.6} cy={345} r={t.r * 0.7} fill="#8cc46c" />
        </g>
      ))}

      {/* Wooden fence */}
      {planks.map((p, i) => (
        <g key={i}>
          <path d={`M${p.x + 2} 570 V318 q20 -16 40 0 V570z`} fill={p.shade} />
          <line
            x1={p.x + 22}
            y1="330"
            x2={p.x + 22}
            y2="560"
            stroke="#a8724a"
            strokeOpacity="0.25"
          />
        </g>
      ))}
      <rect y="372" width="1600" height="14" fill="#a8724a" />
      <rect y="506" width="1600" height="14" fill="#a8724a" />
      <rect y="300" width="1600" height="270" fill="url(#gd-fence-shade)" />

      {/* Lawn */}
      <rect y="560" width="1600" height="340" fill="url(#gd-lawn)" />
      <ellipse cx="800" cy="700" rx="520" ry="110" fill="#c3ec83" opacity="0.45" />
      <ellipse cx="1180" cy="620" rx="260" ry="40" fill="#5ea838" opacity="0.25" />
      <ellipse cx="420" cy="640" rx="240" ry="36" fill="#5ea838" opacity="0.22" />

      {/* Bushes along the fence */}
      {bushes.map((b, i) => (
        <circle key={i} cx={b.x} cy={566} r={b.r} fill={b.c} />
      ))}
      {/* Toned down and kept to the edges: the busiest part of the scene, behind the presenter. */}
      <g opacity={0.55}>
        <FlowerBed x={250} y={560} rnd={rnd} colour="#f28fb3" spire />
        <FlowerBed x={1330} y={560} rnd={rnd} colour="#ffffff" />
      </g>

      {/* Big trees framing the scene */}
      <Tree x={110} flip={false} />
      <Tree x={1490} flip />

      {/* Foreground tulips */}
      <Tulips x={60} y={900} rnd={rnd} />
      <Tulips x={1540} y={900} rnd={rnd} flip />

      {/* Grass blades along the bottom */}
      {blades.map((b, i) => (
        <path
          key={i}
          d={`M${b.x - 4} 900 Q${b.x + b.lean / 2} ${900 - b.h / 2} ${b.x + b.lean} ${900 - b.h} Q${b.x + 2} ${900 - b.h / 2} ${b.x + 4} 900z`}
          fill="#4f9e3f"
          opacity="0.8"
        />
      ))}
    </>
  );
}

function Cloud({ x, y, s }: { x: number; y: number; s: number }): ReactElement {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill="#fff" opacity="0.92">
      <ellipse cx="0" cy="20" rx="90" ry="26" />
      <circle cx="-30" cy="8" r="32" />
      <circle cx="18" cy="-4" r="40" />
      <circle cx="58" cy="12" r="26" />
    </g>
  );
}

function Tree({ x, flip }: { x: number; flip: boolean }): ReactElement {
  return (
    <g transform={`translate(${x} 0) scale(${flip ? -1 : 1} 1)`}>
      <path d="M-40 650 C-30 520 -20 360 -14 160 H26 C30 360 34 520 46 650 Z" fill="#7a4e2d" />
      <path d="M-6 300 C40 240 110 200 190 180 L196 196 C120 220 60 260 14 320 Z" fill="#7a4e2d" />
      <path
        d="M-10 380 C-60 330 -110 310 -170 300 L-172 316 C-110 330 -64 352 -16 400 Z"
        fill="#7a4e2d"
      />
      <path
        d="M-30 650 C-20 520 -12 380 -8 200"
        stroke="#5f3b20"
        strokeWidth="6"
        fill="none"
        opacity="0.5"
      />
      <ellipse cx="4" cy="652" rx="90" ry="14" fill="#000" opacity="0.15" />
      <g className="stage-sway">
        <circle cx="-60" cy="90" r="130" fill="#3f8f3a" />
        <circle cx="90" cy="60" r="120" fill="#4ca244" />
        <circle cx="200" cy="140" r="90" fill="#3f8f3a" />
        <circle cx="-150" cy="200" r="90" fill="#4ca244" />
        <circle cx="40" cy="200" r="110" fill="#56b04c" />
        <circle cx="150" cy="230" r="70" fill="#4ca244" />
        <circle cx="-20" cy="20" r="80" fill="#5cba52" />
        <circle cx="120" cy="120" r="40" fill="#6cc860" opacity="0.8" />
        <circle cx="-80" cy="140" r="36" fill="#6cc860" opacity="0.7" />
      </g>
    </g>
  );
}

function FlowerBed({
  x,
  y,
  rnd,
  colour,
  spire = false,
  small = false,
}: {
  x: number;
  y: number;
  rnd: () => number;
  colour: string;
  spire?: boolean;
  small?: boolean;
}): ReactElement {
  const n = small ? 6 : 10;
  const flowers = Array.from({ length: n }, (_, i) => ({
    dx: (i - n / 2) * (small ? 16 : 20) + Math.floor(rnd() * 10),
    h: (small ? 30 : 60) + Math.floor(rnd() * (small ? 20 : 50)),
  }));
  return (
    <g transform={`translate(${x} ${y})`}>
      {flowers.map((f, i) =>
        spire ? (
          <g key={i}>
            <line x1={f.dx} y1="0" x2={f.dx} y2={-f.h} stroke="#3f8f3a" strokeWidth="3" />
            {Array.from({ length: 6 }, (_, k) => (
              <ellipse key={k} cx={f.dx} cy={-f.h + k * 9} rx={5 + k * 0.6} ry="5" fill={colour} />
            ))}
          </g>
        ) : (
          <g key={i}>
            <line x1={f.dx} y1="0" x2={f.dx} y2={-f.h} stroke="#3f8f3a" strokeWidth="2" />
            <circle cx={f.dx} cy={-f.h} r={small ? 6 : 8} fill={colour} />
            <circle cx={f.dx} cy={-f.h} r={small ? 2 : 3} fill="#f6bd60" />
          </g>
        ),
      )}
    </g>
  );
}

function Tulips({
  x,
  y,
  rnd,
  flip = false,
}: {
  x: number;
  y: number;
  rnd: () => number;
  flip?: boolean;
}): ReactElement {
  const stems = Array.from({ length: 9 }, (_, i) => ({
    dx: i * 34 + Math.floor(rnd() * 12),
    h: 120 + Math.floor(rnd() * 140),
    c: ['#ef476f', '#f78fb3', '#ff6b6b', '#ffd166'][Math.floor(rnd() * 4)] ?? '#ef476f',
  }));
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
      {stems.map((s, i) => (
        <g key={i}>
          <path
            d={`M${s.dx - 6} 0 C${s.dx - 40} ${-s.h * 0.4} ${s.dx - 30} ${-s.h * 0.7} ${s.dx - 14} ${-s.h * 0.75} C${s.dx - 14} ${-s.h * 0.4} ${s.dx} ${-s.h * 0.2} ${s.dx + 2} 0z`}
            fill="#3f8f3a"
          />
          <line x1={s.dx} y1="0" x2={s.dx} y2={-s.h} stroke="#3f8f3a" strokeWidth="4" />
          <path d={`M${s.dx - 14} ${-s.h} q0 -30 14 -34 q14 4 14 34 q-14 12 -28 0z`} fill={s.c} />
          <path
            d={`M${s.dx - 4} ${-s.h - 30} q4 14 4 30`}
            stroke="#fff"
            strokeOpacity="0.4"
            strokeWidth="3"
            fill="none"
          />
        </g>
      ))}
    </g>
  );
}
