import { useEffect, useRef, useState } from 'react'

/** Angka yang bergulir halus dari nilai sebelumnya (atau 0 saat pertama tampil) ke nilai baru. */
export function useCountUp(value: number, duration = 600) {
  const [shown, setShown] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = value
      setShown(value)
      return
    }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / duration)
      const eased = 1 - Math.pow(1 - k, 3) // ease-out cubic
      const v = a + (value - a) * eased
      from.current = v
      setShown(v)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])
  return shown
}

export function CountUp({ value, format = (n) => Math.round(n).toLocaleString('id-ID') }: { value: number; format?: (n: number) => string }) {
  return <>{format(useCountUp(value))}</>
}
