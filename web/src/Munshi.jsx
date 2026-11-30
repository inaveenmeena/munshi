// Munshi — the brand character, drawn after the user's reference image:
// square ink frame, flat-top block hair with sideburn ticks, round ears with
// curls, short bar brows, big square spectacles, tall triangular nose with
// freckles, wide curled handlebar moustache, small smile, neck, pointed
// collar, buttoned placket and a dash-patterned shirt. Monochrome.
//
// One drawing; expressions only move brows, eyes and mouth.
//   <Munshi expression="listening" size={96} />          head + shirt, no frame
//   <Munshi expression="default" size={48} framed />     square framed avatar / icon
// expressions: default | listening | thinking | speaking | happy | concerned

const BROWS = {
  default: ['', ''],
  listening: ['translate(0 -2.6)', 'translate(0 -2.6)'],
  thinking: ['translate(0 -2.8) rotate(-8 52.5 38.5)', 'translate(0 0.6)'],
  speaking: ['translate(0 -1.2)', 'translate(0 -1.2)'],
  happy: ['translate(0 -1.8) rotate(-5 52.5 38.5)', 'translate(0 -1.8) rotate(5 82 37)'],
  concerned: ['translate(0 -0.8) rotate(10 52.5 38.5)', 'translate(0 -0.8) rotate(-10 82 37)'],
};
const EYES = {
  default: '', listening: 'translate(0 -0.4)', thinking: 'translate(1.8 -1.8)',
  speaking: '', happy: 'translate(0 0.4)', concerned: 'translate(0 0.8)',
};

function Mouth({ ex }) {
  switch (ex) {
    case 'listening': return <ellipse className="m-mouth" cx="70" cy="82.6" rx="1.7" ry="2" fill="none" />;
    case 'thinking': return <path className="m-mouth" d="M67.4 82.4 Q70.6 81.4 73.4 82.9" fill="none" />;
    case 'speaking': return <ellipse className="m-mouth m-talk" cx="70" cy="82.8" rx="2.6" ry="2.2" fill="currentColor" />;
    case 'happy': return <path className="m-mouth" d="M65.6 81 Q70 87.6 74.4 81 Q70 82.6 65.6 81 Z" fill="currentColor" />;
    case 'concerned': return <path className="m-mouth" d="M66.8 83.8 Q70 81 73.2 83.8" fill="none" />;
    default: return <path className="m-mouth" d="M66.6 81.2 Q70 84.4 73.4 81.2" fill="none" />;
  }
}

// moustache, left half; the right half is its mirror around x = 68
const STACHE = 'M68 68.6 C62.6 65.4 55.4 66.4 51.2 70.4 C49.2 72.4 47.2 73.6 45.8 72.2 C44.6 71 45.4 69.2 47.2 69.6 C45.6 67.4 42 68.4 42 72 C42 77.6 48.6 80.8 55.4 80.2 C60.6 79.8 65.2 78.2 68 76.6 Z';

export function Munshi({ expression = 'default', size = 64, framed = false, title = 'Munshi', className = '' }) {
  const ex = BROWS[expression] ? expression : 'default';
  const vb = framed ? '0 0 138 136' : '16 10 106 126';
  const ratio = framed ? 136 / 138 : 126 / 106;
  const fill = 'var(--mascot-fill, #fffdf8)';
  return (
    <svg className={`munshi m-${ex} ${className}`} viewBox={vb} width={size} height={size * ratio} role={title ? 'img' : undefined} aria-label={title || undefined} aria-hidden={title ? undefined : true}>
      {framed && <clipPath id="mframe"><rect x="4.5" y="4.5" width="129" height="127" rx="3" /></clipPath>}
      <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none">
        {framed && <rect x="3" y="3" width="132" height="130" rx="3.5" fill={fill} strokeWidth="3.6" />}
        <g clipPath={framed ? 'url(#mframe)' : undefined}>
          {/* shirt */}
          <path d="M22 140 C22 116 33 103.5 53.5 99.5 L84.5 99.5 C105 103.5 116 116 116 140" fill={fill} />
          <g strokeWidth="1.5">
            <path d="M33 114 l1.4 3.4" /><path d="M41 108.5 l-1.2 3.6" /><path d="M29 125 l2 2.8" /><path d="M38.5 121.5 l1.6 3.4" />
            <path d="M47 116 l-1 3.4" /><path d="M43.5 130 l1.4 2.8" /><path d="M55.5 125.5 l-1 3.4" /><path d="M56.5 112.5 l1 3" />
            <path d="M80.5 112.5 l-1 3" /><path d="M89.5 116 l1.2 3.4" /><path d="M97 108.5 l1.2 3.6" /><path d="M105 114 l-1.4 3.4" />
            <path d="M99 121.5 l-1.6 3.4" /><path d="M108.5 125 l-2 2.8" /><path d="M93.5 130 l-1.4 2.8" /><path d="M82.5 125.5 l1 3.4" />
          </g>
          {/* placket + buttons */}
          <path d="M66 105 L66 140 M72 105 L72 140" />
          <g fill="currentColor" stroke="none"><circle cx="69" cy="110" r="1.4" /><circle cx="69" cy="120" r="1.4" /><circle cx="69" cy="130" r="1.4" /></g>
          {/* neck + pointed collar */}
          <path d="M59 86 L59 96 M79 86 L79 96" />
          <path d="M53.5 99.5 L59 94.5 L69 104.5 L63 110.5 Z" fill={fill} />
          <path d="M84.5 99.5 L79 94.5 L69 104.5 L75 110.5 Z" fill={fill} />
          {/* ears */}
          <path d="M39.5 45 C27.5 39.5 24.5 64 40 62.5" fill={fill} />
          <path d="M96.5 45 C108.5 39.5 111.5 64 96 62.5" fill={fill} />
          <path d="M31.8 53.6 Q34 52 36.4 53.8 M104.2 53.6 Q102 52 99.6 53.8" strokeWidth="1.8" />
          {/* face */}
          <path d="M38.5 28 L97.5 28 L97.5 60 C97.5 77.5 85 88.5 68 88.5 C51 88.5 38.5 77.5 38.5 60 Z" fill={fill} />
          {/* flat-top hair with brush strokes, and sideburn ticks */}
          <path d="M36.5 31.5 L36.5 17.8 Q36.5 15 39.3 15 L95.7 15 Q98.5 15 98.5 17.8 L98.5 31.5 Z" fill="currentColor" />
          <g stroke={fill} strokeWidth="0.7" opacity="0.32">
            {[41, 44.5, 48, 52, 55.5, 59.5, 63, 67, 70.5, 74.5, 78, 82, 85.5, 89.5, 93].map((x, i) => <path key={x} d={`M${x} ${i % 2 ? 17.5 : 18.5} v${i % 3 ? 10 : 11.5}`} />)}
          </g>
          <g strokeWidth="1.1">
            <path d="M39.4 33 v4.6" /><path d="M41.2 33 v5.6" /><path d="M43 33 v3.8" />
            <path d="M93 33 v3.8" /><path d="M94.8 33 v5.6" /><path d="M96.6 33 v4.6" />
          </g>
          {/* brows */}
          <path className="m-brow" d="M47.6 38.8 L57.6 38.2" strokeWidth="3.4" transform={BROWS[ex][0]} />
          <path className="m-brow" d="M77.2 37.2 L86.8 37.8" strokeWidth="3.4" transform={BROWS[ex][1]} />
          {/* square spectacles */}
          <rect x="44.6" y="41.6" width="17.6" height="15.4" rx="1.2" fill={fill} strokeWidth="3" />
          <rect x="73.4" y="40.8" width="18.4" height="16.2" rx="1.2" fill={fill} strokeWidth="3" />
          <path d="M62.2 46.6 L73.4 46.4 M44.6 47.8 L38.6 47.6 M91.8 47.4 L97.6 47.2" strokeWidth="2.6" />
          {/* eyes */}
          <g className="m-eyes" transform={EYES[ex]}>
            {ex === 'happy' ? (
              <path d="M51.8 50 Q53.9 47.4 56 50 M80.4 49.6 Q82.5 47 84.6 49.6" strokeWidth="2" />
            ) : (
              <g className="m-blink" fill="currentColor" stroke="none">
                <circle cx="54" cy="49.2" r="1.7" /><circle cx="82.6" cy="48.8" r="1.7" />
              </g>
            )}
          </g>
          {/* tall triangular nose with freckles */}
          <path d="M68.4 48.6 L62.4 69.4 L75.6 69.4 Z" fill={fill} />
          <g fill="currentColor" stroke="none"><circle cx="66.6" cy="62.6" r="0.6" /><circle cx="69.6" cy="61.6" r="0.6" /><circle cx="71.4" cy="64.6" r="0.6" /><circle cx="67.8" cy="66" r="0.6" /><circle cx="70.2" cy="67" r="0.6" /></g>
          {/* curled handlebar moustache with hatching */}
          <g fill="currentColor" strokeWidth="1">
            <path d={STACHE} />
            <path d={STACHE} transform="translate(136 0) scale(-1 1)" />
          </g>
          <g stroke={fill} strokeWidth="0.6" opacity="0.4">
            <path d="M52 74 q6 -4 13 -4.6" /><path d="M50 77 q8 -3 16 -4" /><path d="M84 74 q-6 -4 -13 -4.6" /><path d="M86 77 q-8 -3 -16 -4" />
          </g>
          <Mouth ex={ex} />
        </g>
      </g>
    </svg>
  );
}

/** Exact Munshi logo image (borderless, unframed). */
// The hand-drawn source (assets/munshi-source.png) is cut out by scripts/make-mascot.py.
// Full bust is 648 x 876 (height drives the size); `head` is a square head-and-collar crop for small avatars.
export function ExactLogo({ size = 40, title = 'Munshi', className = '', head = false }) {
  if (head) return <img className={`logo-img ${className}`} src="/munshi-head.png" alt={title} width={size} height={size} decoding="async" />;
  const src = size > 120 ? '/munshi.png' : '/munshi-sm.png';
  return <img className={`logo-img ${className}`} src={src} alt={title} height={size} width={Math.round(size * 0.74)} decoding="async" />;
}

/** Hindi wordmark. */
export function Wordmark({ size = 28 }) {
  return <span className="wordmark" style={{ fontSize: size }} lang="hi">मुंशी</span>;
}

/** Framed mascot + wordmark lockup. */
export function Logo({ size = 36 }) {
  return (
    <span className="logo">
      <ExactLogo size={size} title="" />
      <Wordmark size={size * 0.74} />
    </span>
  );
}
