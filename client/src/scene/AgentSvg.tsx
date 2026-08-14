import type { CSSProperties } from 'react'

/**
 * The animal-agent rig: one shared trench-coat body, 12 animal heads (same
 * order as the old emoji AVATARS: fox panda frog tiger bunny octopus unicorn
 * pig koala lion penguin turtle), a tilted fedora, and a player-color scarf
 * driven by the --bc custom property.
 *
 * <AgentDefs/> mounts the <defs> once (App); <Agent/> is a full body,
 * <AgentFace/> a circle-cropped head for lists, chips and pickers.
 */

export const AGENT_COLORS = [
  '#FF9A56', // fox
  '#4DD6FF', // panda
  '#3DDC97', // frog
  '#FFAB4D', // tiger
  '#FF8FA0', // bunny
  '#B48CFF', // octopus
  '#F5D76E', // unicorn
  '#FF9FB2', // pig
  '#9BB4FF', // koala
  '#FFC94D', // lion
  '#7FE8D8', // penguin
  '#8FD06F', // turtle
]

export const agentColor = (idx: number) => AGENT_COLORS[idx % AGENT_COLORS.length]

const eyes = (fill = '#2A1A10') => (
  <>
    <circle cx="25.5" cy="20" r="2.5" fill={fill} />
    <circle cx="38.5" cy="20" r="2.5" fill={fill} />
    <circle cx="26.3" cy="19.2" r="0.9" fill="#fff" />
    <circle cx="39.3" cy="19.2" r="0.9" fill="#fff" />
  </>
)
const smile = (stroke = '#3A2A20', y = 31.5) => (
  <path d={`M29 ${y} Q32 ${y + 2.1} 35 ${y}`} stroke={stroke} strokeWidth="1.4" fill="none" strokeLinecap="round" />
)
const blush = (y = 26) => (
  <>
    <circle cx="20.5" cy={y} r="2.5" fill="#FF8FA0" opacity="0.5" />
    <circle cx="43.5" cy={y} r="2.5" fill="#FF8FA0" opacity="0.5" />
  </>
)

const HEADS: JSX.Element[] = [
  // 0 fox
  <g key="fox">
    <path d="M17 17 L20.5 2 L29 11.5 Z" fill="#FF9A56" />
    <path d="M20.5 12.5 L22 6 L26 10.5 Z" fill="#FFD9BE" />
    <path d="M47 17 L43.5 2 L35 11.5 Z" fill="#FF9A56" />
    <path d="M43.5 12.5 L42 6 L38 10.5 Z" fill="#FFD9BE" />
    <circle cx="32" cy="22" r="15" fill="#FF9A56" />
    <ellipse cx="32" cy="29" rx="9" ry="6" fill="#FFF3E6" />
    <circle cx="32" cy="26.5" r="2.5" fill="#3A2A20" />
    {eyes()}
    {smile()}
  </g>,
  // 1 panda
  <g key="panda">
    <circle cx="20" cy="10" r="6" fill="#20242F" />
    <circle cx="44" cy="10" r="6" fill="#20242F" />
    <circle cx="32" cy="22" r="15" fill="#F6F7FB" />
    <ellipse cx="25" cy="20" rx="4.6" ry="5.6" fill="#20242F" transform="rotate(-14 25 20)" />
    <ellipse cx="39" cy="20" rx="4.6" ry="5.6" fill="#20242F" transform="rotate(14 39 20)" />
    <circle cx="25.5" cy="19.5" r="1.9" fill="#fff" />
    <circle cx="38.5" cy="19.5" r="1.9" fill="#fff" />
    <circle cx="25.9" cy="19.2" r="0.7" fill="#20242F" />
    <circle cx="38.9" cy="19.2" r="0.7" fill="#20242F" />
    <ellipse cx="32" cy="28.5" rx="3" ry="2.2" fill="#20242F" />
    {smile('#20242F', 32)}
  </g>,
  // 2 frog
  <g key="frog">
    <circle cx="23" cy="9" r="6" fill="#6FCF6F" />
    <circle cx="41" cy="9" r="6" fill="#6FCF6F" />
    <circle cx="23" cy="9" r="3.4" fill="#fff" />
    <circle cx="41" cy="9" r="3.4" fill="#fff" />
    <circle cx="23.7" cy="9.3" r="1.6" fill="#173317" />
    <circle cx="41.7" cy="9.3" r="1.6" fill="#173317" />
    <circle cx="32" cy="23" r="15" fill="#6FCF6F" />
    <path d="M24 27 Q32 33 40 27" stroke="#173317" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    {blush(25.5)}
  </g>,
  // 3 tiger
  <g key="tiger">
    <circle cx="20" cy="10" r="5.5" fill="#FFAB4D" />
    <circle cx="44" cy="10" r="5.5" fill="#FFAB4D" />
    <circle cx="20" cy="10" r="2.6" fill="#FFE1BE" />
    <circle cx="44" cy="10" r="2.6" fill="#FFE1BE" />
    <circle cx="32" cy="22" r="15" fill="#FFAB4D" />
    <path d="M19.5 15 Q22.5 16 24.5 19" stroke="#B96A1F" strokeWidth="2" strokeLinecap="round" fill="none" />
    <path d="M44.5 15 Q41.5 16 39.5 19" stroke="#B96A1F" strokeWidth="2" strokeLinecap="round" fill="none" />
    <path d="M32 7.4 L32 12" stroke="#B96A1F" strokeWidth="2" strokeLinecap="round" />
    <ellipse cx="32" cy="29" rx="8.5" ry="5.5" fill="#FFE9D2" />
    <ellipse cx="32" cy="26.6" rx="2.5" ry="2" fill="#3A2A20" />
    {eyes()}
    {smile('#3A2A20', 31.6)}
  </g>,
  // 4 bunny
  <g key="bunny">
    <ellipse cx="24" cy="6" rx="4.6" ry="10" fill="#EAE6F2" transform="rotate(-8 24 6)" />
    <ellipse cx="24" cy="7" rx="2.2" ry="6.5" fill="#FFC9D6" transform="rotate(-8 24 7)" />
    <ellipse cx="40" cy="6" rx="4.6" ry="10" fill="#EAE6F2" transform="rotate(8 40 6)" />
    <ellipse cx="40" cy="7" rx="2.2" ry="6.5" fill="#FFC9D6" transform="rotate(8 40 7)" />
    <circle cx="32" cy="22" r="15" fill="#EAE6F2" />
    {eyes('#2A2030')}
    <ellipse cx="32" cy="26.5" rx="2.2" ry="1.8" fill="#FF8FA0" />
    {smile('#4A3A50', 30.5)}
    {blush()}
  </g>,
  // 5 octopus
  <g key="octopus">
    <circle cx="32" cy="20" r="15" fill="#B48CFF" />
    <path d="M19 30 Q17 36 21 36 Q24 36 23 31 Z" fill="#B48CFF" />
    <path d="M29 33 Q28 38 32 38 Q36 38 35 33 Z" fill="#B48CFF" />
    <path d="M41 31 Q42 36 45 35 Q48 34 45 30 Z" fill="#B48CFF" />
    <circle cx="25.5" cy="19" r="3" fill="#2A1A40" />
    <circle cx="38.5" cy="19" r="3" fill="#2A1A40" />
    <circle cx="26.4" cy="18" r="1" fill="#fff" />
    <circle cx="39.4" cy="18" r="1" fill="#fff" />
    {smile('#2A1A40', 27)}
    {blush(24)}
  </g>,
  // 6 unicorn
  <g key="unicorn">
    <path d="M30 9 L32 -2 L36 8 Z" fill="#F5C96B" />
    <path d="M20 13 Q17 5 24 7 Q28 8 26 14 Z" fill="#FFB9D9" />
    <path d="M44 13 Q47 5 40 7 Q36 8 38 14 Z" fill="#FFB9D9" />
    <path d="M17 16 L21 5 L28 12 Z" fill="#FDF7FF" />
    <path d="M47 16 L43 5 L36 12 Z" fill="#FDF7FF" />
    <circle cx="32" cy="22" r="15" fill="#FDF7FF" />
    {eyes('#4A3A60')}
    <ellipse cx="32" cy="27.5" rx="2.2" ry="1.8" fill="#FFB9D9" />
    {smile('#4A3A60', 31)}
    {blush()}
  </g>,
  // 7 pig
  <g key="pig">
    <path d="M18 15 L20 5 L27 11 Z" fill="#FF9FB2" />
    <path d="M46 15 L44 5 L37 11 Z" fill="#FF9FB2" />
    <circle cx="32" cy="22" r="15" fill="#FFB7C5" />
    {eyes('#5A2A38')}
    <ellipse cx="32" cy="28" rx="6.5" ry="4.6" fill="#FF9FB2" />
    <circle cx="29.6" cy="28" r="1.2" fill="#5A2A38" />
    <circle cx="34.4" cy="28" r="1.2" fill="#5A2A38" />
  </g>,
  // 8 koala
  <g key="koala">
    <circle cx="17" cy="13" r="7.5" fill="#9AA3B8" />
    <circle cx="17" cy="13" r="4" fill="#E8B7C4" />
    <circle cx="47" cy="13" r="7.5" fill="#9AA3B8" />
    <circle cx="47" cy="13" r="4" fill="#E8B7C4" />
    <circle cx="32" cy="22" r="15" fill="#B7BfD2" />
    {eyes('#2A2A38')}
    <ellipse cx="32" cy="27" rx="3.4" ry="4.4" fill="#2A2A38" />
    {smile('#2A2A38', 33)}
  </g>,
  // 9 lion
  <g key="lion">
    <circle cx="32" cy="22" r="19" fill="#C9761F" />
    <circle cx="20" cy="11" r="4.5" fill="#FFC94D" />
    <circle cx="44" cy="11" r="4.5" fill="#FFC94D" />
    <circle cx="32" cy="22" r="14" fill="#FFC94D" />
    {eyes()}
    <ellipse cx="32" cy="28.5" rx="7.5" ry="5" fill="#FFE9C2" />
    <ellipse cx="32" cy="26.6" rx="2.4" ry="2" fill="#3A2A20" />
    {smile('#3A2A20', 31)}
  </g>,
  // 10 penguin
  <g key="penguin">
    <circle cx="32" cy="22" r="15" fill="#252B3F" />
    <ellipse cx="32" cy="25" rx="10.5" ry="9" fill="#F6F7FB" />
    <circle cx="26" cy="19.5" r="2.5" fill="#10141F" />
    <circle cx="38" cy="19.5" r="2.5" fill="#10141F" />
    <circle cx="26.8" cy="18.7" r="0.9" fill="#fff" />
    <circle cx="38.8" cy="18.7" r="0.9" fill="#fff" />
    <path d="M29 25 L32 29 L35 25 Q32 23.4 29 25 Z" fill="#FF9A3E" />
  </g>,
  // 11 turtle
  <g key="turtle">
    <circle cx="32" cy="22" r="15" fill="#8FD06F" />
    <ellipse cx="32" cy="27" rx="9" ry="6" fill="#D8F0C0" />
    {eyes('#2A4A20')}
    {smile('#2A4A20', 29.5)}
    {blush()}
  </g>,
]

export function AgentDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden focusable="false">
      <defs>
        <g id="agent-coat">
          <ellipse cx="32" cy="78" rx="20" ry="4.5" fill="#000" opacity="0.32" />
          <path d="M16 48 Q16 38 32 38 Q48 38 48 48 L48 70 Q48 77 41 77 L23 77 Q16 77 16 70 Z" fill="#3A4260" />
          <path d="M23 39 L32 50 L41 39 L41 45 L32 57 L23 45 Z" fill="#2C3350" />
          <rect x="16" y="58" width="32" height="5" fill="#2C3350" />
          <rect x="28.5" y="57.2" width="7" height="6.4" rx="1.5" fill="#F5C96B" />
          <rect x="20" y="35.5" width="24" height="6.5" rx="3.2" fill="var(--bc, #4DD6FF)" />
        </g>
        <g id="agent-hat">
          <g transform="translate(41 8) rotate(12)">
            <ellipse cx="0" cy="3" rx="11" ry="3" fill="#1A2030" />
            <path d="M-6.5 2.5 Q-6.5 -4.5 0 -4.5 Q6.5 -4.5 6.5 2.5 Z" fill="#1A2030" />
            <rect x="-6.5" y="-1" width="13" height="2.3" rx="1.1" fill="var(--bc, #FFB454)" />
          </g>
        </g>
        {HEADS.map((head, i) => (
          <g id={`agent-head-${i}`} key={i}>
            {head}
          </g>
        ))}
        {HEADS.map((_, i) => (
          <g id={`agent-${i}`} key={`full-${i}`}>
            <use href="#agent-coat" />
            <use href={`#agent-head-${i}`} />
            <use href="#agent-hat" />
          </g>
        ))}
      </defs>
    </svg>
  )
}

/** Full-body agent, `width` px wide (height keeps the 64:84 rig ratio). */
export function Agent({ idx, width = 44, style }: { idx: number; width?: number; style?: CSSProperties }) {
  const i = ((idx % HEADS.length) + HEADS.length) % HEADS.length
  return (
    <svg
      width={width}
      height={(width * 84) / 64}
      viewBox="0 0 64 84"
      style={{ overflow: 'visible', display: 'block', ['--bc' as string]: agentColor(i), ...style }}
      aria-hidden
    >
      <use href={`#agent-${i}`} />
    </svg>
  )
}

/** Circle-cropped head for lists, pickers and chips. */
export function AgentFace({ idx, size = 28, style }: { idx: number; size?: number; style?: CSSProperties }) {
  const i = ((idx % HEADS.length) + HEADS.length) % HEADS.length
  return (
    <span className="agent-face" style={{ width: size, height: size, ...style }}>
      <svg width={size * 0.86} height={size * 0.86} viewBox="9 -1 46 40" aria-hidden>
        <use href={`#agent-head-${i}`} />
      </svg>
    </span>
  )
}
