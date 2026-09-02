import { agentSVG } from './rig'

/** Circle-cropped mockup head (the .cface/.tface crop: 152% width, 21.9% drop). */
export function Face({ idx, size = 34, className = '' }: { idx: number; size?: number; className?: string }) {
  return (
    <span
      className={className}
      style={{ position: 'relative', width: size, height: size, borderRadius: '50%', overflow: 'hidden', display: 'inline-block', background: '#242C48', flex: '0 0 auto' }}
      dangerouslySetInnerHTML={{
        __html: `<div style="position:absolute;left:50%;top:50%;width:152%;transform:translate(-50%,-50%) translateY(21.9%)">${agentSVG(idx, { coat: false })}</div>`,
      }}
    />
  )
}

/** Full-body agent for pickers. */
export function FullAgent({ idx, width = 44 }: { idx: number; width?: number }) {
  return (
    <span
      style={{ display: 'inline-block', width, lineHeight: 0 }}
      dangerouslySetInnerHTML={{ __html: agentSVG(idx) }}
    />
  )
}
