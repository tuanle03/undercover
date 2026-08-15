import type { Place } from '../../../shared/types'

/**
 * The things hanging on the room's wall. Each place brings its own set, so the
 * room reads as somewhere specific rather than a recoloured background.
 * Geometry and artwork follow the approved mockup exactly.
 */
export default function WallProps({ place }: { place: Place }) {
  if (place === 'beach') return <BeachProps />
  if (place === 'cabin') return <CabinProps />
  return <OfficeProps />
}

function OfficeProps() {
  return (
    <>
      <div className="scene-clock">
        <i className="h" />
        <i className="m" />
      </div>
      <div className="scene-poster">
        <b>WANTED</b>
        <span className="mugsil" />
      </div>
      <div className="scene-shelf">
        <svg className="prop plant" viewBox="0 0 40 50">
          <path d="M20 50 L20 26" stroke="#3B7A4E" strokeWidth="3" />
          <path d="M20 32 C10 28 6 18 8 10 C16 14 20 22 20 32 M20 28 C28 24 34 16 33 8 C25 12 21 20 20 28" fill="#4E9E63" />
          <path d="M12 50 h16 l-2 -10 h-12 z" fill="#B0563A" />
        </svg>
        <svg className="prop radio" viewBox="0 0 60 40">
          <rect x="2" y="8" width="56" height="30" rx="6" fill="#6B4A32" />
          <circle cx="16" cy="23" r="8" fill="#2A1F18" />
          <circle cx="16" cy="23" r="5" fill="#D9B96E" />
          <rect x="30" y="14" width="22" height="6" rx="3" fill="#2A1F18" />
          <rect x="30" y="24" width="22" height="6" rx="3" fill="#2A1F18" />
          <path d="M8 8 L20 0" stroke="#2A1F18" strokeWidth="2" />
        </svg>
        <svg className="prop files" viewBox="0 0 44 40">
          <rect x="2" y="6" width="10" height="34" rx="2" fill="#C4A055" />
          <rect x="14" y="2" width="10" height="38" rx="2" fill="#B2904A" />
          <rect x="26" y="8" width="10" height="32" rx="2" fill="#D9B96E" />
        </svg>
      </div>
    </>
  )
}

function BeachProps() {
  return (
    <>
      <svg className="wprop" style={{ left: '33%', top: '9%', width: '5.5%' }} viewBox="0 0 40 120">
        <rect x="10" y="0" width="20" height="112" rx="10" fill="#F2E7C9" />
        <rect x="17.5" y="6" width="5" height="100" rx="3" fill="#FF8A5B" />
        <ellipse cx="20" cy="116" rx="9" ry="4" fill="rgba(0,0,0,.25)" />
      </svg>
      <svg className="wprop" style={{ left: '19%', top: '5%', width: '13%' }} viewBox="0 0 200 46">
        <path d="M0 6 Q50 30 100 12 T200 8" stroke="#8A6642" strokeWidth="2" fill="none" />
        <g fill="#F7E3C0">
          <path d="M28 14c6 0 10 5 9 11l-18 1c-1-7 3-12 9-12z" />
          <path d="M74 22c6 0 10 5 9 11l-18 1c-1-7 3-12 9-12z" fill="#FFD1B0" />
          <path d="M120 16c6 0 10 5 9 11l-18 1c-1-7 3-12 9-12z" fill="#F2E7C9" />
          <path d="M166 14c6 0 10 5 9 11l-18 1c-1-7 3-12 9-12z" fill="#FFE0C2" />
        </g>
      </svg>
      <svg className="wprop" style={{ right: '6%', top: '12%', width: '9%' }} viewBox="0 0 70 90">
        <ellipse cx="35" cy="30" rx="30" ry="17" fill="#E8D2A2" />
        <ellipse cx="35" cy="26" rx="18" ry="12" fill="#D9BE86" />
        <path d="M8 30 h54" stroke="#C77A4A" strokeWidth="4" />
        <ellipse cx="35" cy="86" rx="16" ry="4" fill="rgba(0,0,0,.2)" />
      </svg>
    </>
  )
}

function CabinProps() {
  return (
    <>
      <svg className="wprop" style={{ left: '34%', top: '7%', width: '11%' }} viewBox="0 0 120 80">
        <path d="M60 74 L60 40" stroke="#6B4A32" strokeWidth="6" />
        <path
          d="M60 44 C40 40 22 24 14 6 C36 10 54 24 60 44 M60 40 C80 36 98 20 106 4 C84 8 66 22 60 40"
          fill="none"
          stroke="#D9C9A8"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <ellipse cx="60" cy="76" rx="14" ry="4" fill="rgba(0,0,0,.3)" />
      </svg>
      <div className="wprop cabin-frame" style={{ left: '46.5%', top: '10%', width: '5%' }}>
        <svg viewBox="0 0 40 40" style={{ width: '100%' }}>
          <path d="M0 40 L12 16 L24 40Z" fill="#2E4A3C" />
          <path d="M16 40 L28 10 L40 40Z" fill="#3B5E4A" />
          <circle cx="31" cy="9" r="4" fill="#F4EBD0" />
        </svg>
      </div>
      <svg className="wprop" style={{ right: '7%', top: '16%', width: '10%' }} viewBox="0 0 90 70">
        <g stroke="#8A6642" strokeWidth="4" fill="none">
          <ellipse cx="30" cy="30" rx="15" ry="24" transform="rotate(-20 30 30)" />
          <ellipse cx="60" cy="30" rx="15" ry="24" transform="rotate(20 60 30)" />
        </g>
        <path d="M22 54 L68 54" stroke="#6B4A32" strokeWidth="5" />
      </svg>
    </>
  )
}
