import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Modal({ title, children, onClose, wide = false }: {title:string; children:ReactNode; onClose:()=>void; wide?:boolean}) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key !== 'Tab') return
      const nodes = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea,[tabindex="0"]') ?? [])].filter(el => !el.hidden)
      const first = nodes[0], last = nodes.at(-1)
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last?.focus() }
      else if (!e.shiftKey && (document.activeElement === last || document.activeElement === ref.current)) { e.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown',key)
    return () => { document.removeEventListener('keydown',key); previous?.focus() }
  },[onClose])
  return <div className="modal-backdrop" onMouseDown={e => { if(e.target === e.currentTarget) onClose() }}>
    <section ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`modal ${wide ? 'wide' : ''}`}>
      <header className="panel-heading"><h2>{title}</h2><button className="icon-button" aria-label={`关闭${title}`} onClick={onClose}><X size={18}/></button></header>
      {children}
    </section>
  </div>
}
