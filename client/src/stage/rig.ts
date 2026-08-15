/* The mockup's animal-agent rig, ported verbatim from docs/design/proto-v2-table.html.
   Seven drawn heads; production's 12 avatar slots cycle through them with 12 scarf
   colors so every player stays distinguishable. */

export type HeadKind = 'cat' | 'fox' | 'owl' | 'bear' | 'rabbit' | 'frog' | 'panda'

const HEAD_ORDER: HeadKind[] = ['cat', 'fox', 'owl', 'bear', 'rabbit', 'frog', 'panda']

export const SKIN: Record<HeadKind, string> = {
  cat: '#E8A25C',
  fox: '#E8703A',
  owl: '#B08BD9',
  bear: '#9A6B42',
  rabbit: '#EDE3E8',
  frog: '#6BBF6E',
  panda: '#F0EBE0',
}

/* mockup player palette first, then five more from the same family */
export const AGENT_COLORS = [
  '#FFB454',
  '#FF4D5E',
  '#6EC1FF',
  '#3DDC97',
  '#FF9EC4',
  '#B48CFF',
  '#F2E7C9',
  '#FF9A56',
  '#4DD6FF',
  '#F5D76E',
  '#8FD06F',
  '#FF8A5B',
]

export const agentColor = (idx: number) => AGENT_COLORS[((idx % 12) + 12) % 12]
export const headOf = (idx: number): HeadKind => HEAD_ORDER[((idx % 7) + 7) % 7]

function headSVG(kind: HeadKind, skin: string) {
  const E = {
    cat: `<path d="M28 26 L34 8 L46 22 Z" fill="${skin}"/><path d="M72 26 L66 8 L54 22 Z" fill="${skin}"/><path d="M31 23 L35 12 L43 21 Z" fill="#F7C8CE" opacity=".7"/>`,
    fox: `<path d="M24 30 L30 4 L48 20 Z" fill="${skin}"/><path d="M76 30 L70 4 L52 20 Z" fill="${skin}"/><path d="M28 26 L32 10 L44 20 Z" fill="#3A2B22"/><path d="M72 26 L68 10 L56 20 Z" fill="#3A2B22"/>`,
    owl: `<path d="M30 16 L26 4 L40 12 Z" fill="${skin}"/><path d="M70 16 L74 4 L60 12 Z" fill="${skin}"/>`,
    bear: `<circle cx="31" cy="16" r="10" fill="${skin}"/><circle cx="69" cy="16" r="10" fill="${skin}"/><circle cx="31" cy="16" r="5" fill="rgba(0,0,0,.25)"/><circle cx="69" cy="16" r="5" fill="rgba(0,0,0,.25)"/>`,
    rabbit: `<ellipse cx="36" cy="2" rx="8" ry="22" fill="${skin}"/><ellipse cx="64" cy="2" rx="8" ry="22" fill="${skin}"/><ellipse cx="36" cy="4" rx="4" ry="15" fill="#F7C8CE" opacity=".7"/><ellipse cx="64" cy="4" rx="4" ry="15" fill="#F7C8CE" opacity=".7"/>`,
    frog: `<circle cx="34" cy="9" r="11" fill="${skin}"/><circle cx="66" cy="9" r="11" fill="${skin}"/><circle cx="34" cy="8" r="5" fill="#241C15"/><circle cx="66" cy="8" r="5" fill="#241C15"/>`,
    panda: `<circle cx="30" cy="14" r="10" fill="#241C15"/><circle cx="70" cy="14" r="10" fill="#241C15"/>`,
  }[kind]
  const patches =
    kind === 'panda'
      ? `<ellipse cx="38" cy="34" rx="9" ry="11" fill="#241C15" transform="rotate(-14 38 34)"/><ellipse cx="62" cy="34" rx="9" ry="11" fill="#241C15" transform="rotate(14 62 34)"/>`
      : ''
  const eyeColor = kind === 'panda' ? '#fff' : '#241C15'
  const eyeR = kind === 'owl' ? 6 : 4
  return `${E}<circle cx="50" cy="36" r="26" fill="${skin}"/>${patches}
  <g class="eyes"><circle cx="39" cy="34" r="${eyeR}" fill="${eyeColor}"/><circle cx="61" cy="34" r="${eyeR}" fill="${eyeColor}"/>
  <circle cx="40.5" cy="32.5" r="1.4" fill="#fff"/><circle cx="62.5" cy="32.5" r="1.4" fill="#fff"/></g>
  <ellipse cx="50" cy="46" rx="7" ry="5" fill="rgba(255,255,255,.55)"/><path d="M47 45 Q50 48 53 45" stroke="#241C15" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <circle cx="50" cy="43.5" r="2" fill="#241C15"/>`
}

/** Full agent SVG string, exactly the mockup drawing: trench coat + head + fedora. */
export function agentSVG(avatarIdx: number, { coat = true }: { coat?: boolean } = {}) {
  const head = headOf(avatarIdx)
  const color = agentColor(avatarIdx)
  return `<svg viewBox="0 0 100 128" style="overflow:visible">
  ${
    coat
      ? `<path d="M22 128 C20 92 30 74 50 74 C70 74 80 92 78 128 Z" fill="#2A3352"/>
  <path d="M50 76 L38 96 L50 122 L62 96 Z" fill="#1E2438"/>
  <circle cx="50" cy="102" r="2.4" fill="#C4A055"/><circle cx="50" cy="112" r="2.4" fill="#C4A055"/>
  <path d="M30 80 C36 72 44 70 50 74 L44 88 Z" fill="#333E63"/><path d="M70 80 C64 72 56 70 50 74 L56 88 Z" fill="#333E63"/>
  <path d="M32 78 C40 70 60 70 68 78 L68 88 C56 80 44 80 32 88 Z" fill="${color}"/>`
      : ''
  }
  <g class="head-g">${headSVG(head, SKIN[head])}
  <g class="hat"><path d="M18 18 C18 12 82 12 82 18 C82 22 18 22 18 18 Z" fill="#1E2438" transform="rotate(-6 50 16)"/>
  <path d="M32 16 C32 2 68 2 68 16 Z" fill="#252C45" transform="rotate(-6 50 12)"/>
  <rect x="32" y="10" width="36" height="4.5" rx="2" fill="${color}" transform="rotate(-6 50 12)"/></g></g>
 </svg>`
}
