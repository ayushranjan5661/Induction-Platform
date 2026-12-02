import type { ReactElement } from 'react';

/** "INDUCTION" drawn in the wordmark's own geometry (same height, 9.2-unit strokes, rounded corners). */
const INDUCTION_FILLS = [
  'M562,81.3h9.2v53h-9.2z',
  'M577.9,81.3h9.2v53h-9.2z',
  'M612.7,81.3h9.2v53h-9.2z',
  'M577.9,81.3h11.4L621.9,134.3h-11.4z',
  'M778.7,81.3h49.4v9.2h-49.4z',
  'M798.8,90.5h9.2v43.8h-9.2z',
  'M834.8,81.3h9.2v53h-9.2z',
  'M901.4,81.3h9.2v53h-9.2z',
  'M936.2,81.3h9.2v53h-9.2z',
  'M901.4,81.3h11.4L945.4,134.3h-11.4z',
];
const INDUCTION_STROKES = [
  'M633.2,85.9H656.5A11.5,11.5 0 0 1 668,97.4V118.2A11.5,11.5 0 0 1 656.5,129.7H633.2Z',
  'M683.9,81.3V118.2A11.5,11.5 0 0 0 695.4,129.7H707.2A11.5,11.5 0 0 0 718.7,118.2V81.3',
  'M772,85.9H746.1A11.5,11.5 0 0 0 734.6,97.4V118.2A11.5,11.5 0 0 0 746.1,129.7H772',
  'M866.8,85.9H878.6A11.5,11.5 0 0 1 890.1,97.4V118.2A11.5,11.5 0 0 1 878.6,129.7H866.8A11.5,11.5 0 0 1 855.3,118.2V97.4A11.5,11.5 0 0 1 866.8,85.9Z',
];
/** Right edge of the wordmark with INDUCTION after it. */
const WIDE = 966;
/** Extra space between LEVELSHIFT and INDUCTION (logo units). */
const WORD_GAP = 18;

/**
 * The LevelShift wordmark from public/logo.svg, inlined so "LEVEL" can be drawn in white on a
 * dark background (or near-black on a light one, `onLight`) while the mark and "SHIFT" keep
 * the brand cyan. With `induction`, the word INDUCTION follows in the same lettering.
 */
export function Logo({
  className = 'h-6 w-auto',
  onLight = false,
  induction = false,
}: {
  className?: string;
  onLight?: boolean;
  induction?: boolean;
}): ReactElement {
  const level = onLight ? '#0F172A' : '#ffffff';
  return (
    <svg
      viewBox={`0 78 ${induction ? WIDE : 541} 60`}
      role="img"
      aria-label={induction ? 'LevelShift Induction' : 'LevelShift'}
      className={className}
    >
      <g fill={level}>
        <path d="M2.6,134.3V81.3h9.2V125h35.6v9.2H2.6z" />
        <path d="M54.1,134.3V81.3h47.2v9.2H63.3V125h38.1v9.2H54.1z M70.1,111.3v-7.8h29.3v7.8H70.1z" />
        <path d="M186.9,134.3V81.3h47.2v9.2h-38.1V125h38.1v9.2H186.9z M202.9,111.3v-7.8h29.3v7.8H202.9z" />
        <path d="M242.2,134.3V81.3h9.2V125H287v9.2H242.2z" />
      </g>
      <g fill="#1BADE8">
        <path d="M293.7,134.3V125h39.7c5,0,7.7-2.8,7.7-6.9c0-4.5-2.8-6.8-7.7-6.8H309c-10,0-16.2-6.3-16.2-15.1c0-8.5,5.8-14.9,16.3-14.9h38v9.2h-38c-4.2,0-6.7,2.5-6.7,6.5s2.5,6.4,6.6,6.4h24.2c10.7,0,16.5,5,16.5,15.3c0,8.9-5.4,15.5-16.5,15.5H293.7z" />
        <path d="M357.7,134.5V81.3h9.2v53.1H357.7z M400.3,134.5v-23h-26.6v-8.2h26.6V81.3h9.2v53.1H400.3z" />
        <path d="M419.3,134.3V81.3h9.2v52.9H419.3z" />
        <path d="M438.2,134.3V81.3h44.9v9.2h-35.7v43.7H438.2z M454.1,112.3v-8.1h26.8v8.1H454.1z" />
        <path d="M509.5,134.3V90.6h-20.1v-9.2h49.4v9.2h-20.1v43.7H509.5z" />
        <polygon points="119.1,97.5 124.9,107 164.4,107 170.2,97.5" />
        <polygon points="137.2,127.4 152.1,127.4 155.6,121.7 133.8,121.7" />
        <polygon points="179.6,81.9 109.7,81.9 117.2,94.3 172.1,94.3" />
        <polygon points="131.8,118.5 157.5,118.5 162.5,110.2 126.8,110.2" />
        <path d="M140.7,133.1c1.8,3,6.2,3,8,0l1.5-2.5h-11L140.7,133.1z" />
      </g>
      {induction && (
        <g fill={level} stroke={level} transform={`translate(${WORD_GAP} 0)`}>
          {INDUCTION_FILLS.map((d) => (
            <path key={d} d={d} stroke="none" />
          ))}
          {INDUCTION_STROKES.map((d) => (
            <path key={d} d={d} fill="none" strokeWidth={9.2} strokeLinejoin="miter" />
          ))}
        </g>
      )}
    </svg>
  );
}
