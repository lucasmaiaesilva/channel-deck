import { Bots } from './bots.ts'
import type { Act } from './bots.ts'

function layer(cells: ReturnType<typeof Bots.draw>['base']) {
  return cells.map(({ x, y, w, h, c }, index) =>
    <rect key={index} x={x} y={y} width={w} height={h} fill={c} />)
}

export function Sprite({ look, act, low = false, className = '' }: {
  look: number; act: Act; low?: boolean; className?: string
}) {
  const { base, eyes, one, two, marks, charge } = Bots.draw(look, act, low)
  return (
    <span className={`sprite ${className}`} data-act={act} aria-hidden="true">
      <svg viewBox="0 0 11 9" width="66" height="54" shapeRendering="crispEdges" focusable="false">
        <g className="robot">{layer(base)}<g className="eyes">{layer(eyes)}</g></g>
        <g className="one">{layer(one)}</g>
        <g className="two">{layer(two)}</g>
        <g>{layer(marks)}</g>
        <g className="charge">{layer(charge)}</g>
      </svg>
      {act === 'sleep' && <span className="zzz">z<span className="z2">z</span><span className="z3">z</span></span>}
    </span>
  )
}
