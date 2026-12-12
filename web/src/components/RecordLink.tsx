import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { isInternalLink } from '@/lib'

/** Link record mengikuti navigasi aplikasi untuk path lokal dan tab baru untuk URL eksternal. */
export function RecordLink({ href, className, children }: {
  href: string
  className?: string
  children: ReactNode
}) {
  if (isInternalLink(href)) {
    return <Link to={href} className={className}>{children}</Link>
  }
  return <a href={href} target="_blank" rel="noreferrer" className={className}>{children}</a>
}
