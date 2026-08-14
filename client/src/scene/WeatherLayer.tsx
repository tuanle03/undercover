import { useMemo } from 'react'
import type { WeatherTheme } from '../../../shared/types'

export const WEATHER_LABEL: Record<WeatherTheme | 'random', string> = {
  random: '🎲 Ngẫu nhiên',
  sunny: '☀️ Nắng',
  rain: '🌧 Mưa',
  snow: '❄️ Tuyết',
  night: '🌙 Đêm',
  fog: '🌫 Sương mù',
}

const PARTICLE_COUNT = 50

export default function WeatherLayer({ theme }: { theme?: WeatherTheme }) {
  const reduced =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  const particles = useMemo(
    () =>
      Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
        left: (i * 37) % 100,
        delay: ((i * 13) % 40) / 10,
        duration: 2 + ((i * 7) % 25) / 10,
      })),
    [],
  )

  if (!theme) return null
  const drops = theme === 'rain' || theme === 'snow'

  return (
    <div className={`weather weather-${theme}`}>
      {drops &&
        !reduced &&
        particles.map((p, i) => (
          <span
            key={i}
            className={theme === 'rain' ? 'drop' : 'flake'}
            style={{
              left: `${p.left}%`,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
            }}
          />
        ))}
    </div>
  )
}
