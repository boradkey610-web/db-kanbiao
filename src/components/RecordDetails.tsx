import { useState } from 'react'
import { isLosslessNumber, stringify } from 'lossless-json'
import { Copy, X, Braces, Clock3, Eye, EyeOff } from 'lucide-react'
import type { Dataset, Row } from '../core/types'
import { compareRows, formatTime, jsonValue, prettyJson } from '../core/read'
import { isSensitive } from '../core/parse'
import { Modal } from './Modal'

function JsonTree({value, name = '', depth = 0}: {value: unknown; name?:string; depth?:number}) {
  const [show, setShow] = useState(false)
  const [limit, setLimit] = useState(50)
  if (isSensitive(name) && !show) return <div className="json-line"><span>{name}: </span><button className="text-button" onClick={()=>setShow(true)}>•••••• 点击显示</button></div>
  if (value !== null && typeof value === 'object' && !isLosslessNumber(value)) {
    const entries = Object.entries(value)
    return <details className="json-branch" open={depth < 1}>
      <summary>{name && <span className="json-key">{name} </span>}<span className="muted">{Array.isArray(value) ? `[ ${entries.length} 项 ]` : `{ ${entries.length} 个字段 }`}</span></summary>
      <div>{entries.slice(0,limit).map(([k,v])=><JsonTree key={k} name={k} value={v} depth={depth+1}/>)}{entries.length > limit && <button className="text-button" onClick={()=>setLimit(n=>n+100)}>再展开 100 项（剩余 {entries.length-limit}）</button>}</div>
    </details>
  }
  return <div className="json-line"><span className="json-key">{name && `${name}: `}</span><span className={typeof value === 'string' ? 'json-string' : 'json-number'}>{isLosslessNumber(value) ? value.value : stringify(value)}</span></div>
}

export function RecordDetails({data,row,rowNumber,zone,onClose,notify,formatDates=true}: {data:Dataset;row:Row;rowNumber?:number;zone:string;onClose:()=>void;notify:(s:string)=>void;formatDates?:boolean}) {
  const [revealed, setRevealed] = useState<Set<number>>(new Set())
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); notify('已复制原始内容') }
    catch { notify('浏览器不允许复制，请展开原始值后手动选择。') }
  }
  return <aside className="details-panel" aria-label="记录详情">
    <header className="panel-heading"><div><div className="eyebrow">记录详情</div><h2>{rowNumber?`当前表格第 ${rowNumber} 行`:'未在当前结果中'}</h2></div><button className="icon-button" aria-label="关闭记录详情" onClick={onClose}><X size={18}/></button></header>
    <p className="source-line">来源 · {row.source}</p>
    <div className="detail-fields">{data.columns.map((col,i)=>{
      const raw = row.cells[i], hidden = col.sensitive && !revealed.has(i)
      const value = hidden ? undefined : jsonValue(raw)
      const object = value !== null && typeof value === 'object' && !isLosslessNumber(value)
      return <section className="detail-field" key={col.id}>
        <div className="field-heading"><strong>{col.label}</strong><div className="inline-actions">
          {col.sensitive && <button className="icon-button" aria-label={`${hidden?'显示':'隐藏'} ${col.label}`} onClick={()=>setRevealed(old=>{const s=new Set(old); if(s.has(i))s.delete(i);else s.add(i);return s})}>{hidden?<Eye size={15}/>:<EyeOff size={15}/>}</button>}
          <button className="icon-button" aria-label={`复制 ${col.label} 原始值`} disabled={hidden} onClick={()=>copy(raw)}><Copy size={14}/></button>
        </div></div>
        {hidden ? <p className="masked">•••••• <span>敏感字段已隐藏</span></p> : object ? <div className="json-box"><div className="field-type"><Braces size={13}/> JSON · 无损数字</div><JsonTree value={value}/></div> : col.kind === 'time' && formatDates ? <div className="time-value"><Clock3 size={15}/>{formatTime(raw,zone)}</div> : <p className={`field-value ${raw === ''?'muted':''}`}>{raw === ''?'空字符串':raw}</p>}
        {!hidden && (object || (col.kind==='time' && formatDates)) && <details className="raw-value"><summary>原始值</summary><pre>{raw || '""'}</pre></details>}
      </section>
    })}</div>
  </aside>
}

export function ComparePanel({data,rows,rowNumbers,onClose}: {data:Dataset;rows:Row[];rowNumbers?:Map<string,number>;onClose:()=>void}) {
  const [onlyDiff, setOnlyDiff] = useState(true)
  const [reveal, setReveal] = useState(false)
  const diff = compareRows(data,rows[0],rows[1])
  return <Modal title="记录对比" onClose={onClose} wide>
    <div className="modal-body"><div className="compare-summary"><strong>{diff.filter(c=>c.changed).length} 个字段不同</strong><label><input type="checkbox" checked={onlyDiff} onChange={e=>setOnlyDiff(e.target.checked)}/>只看不同</label><label><input type="checkbox" checked={reveal} onChange={e=>setReveal(e.target.checked)}/>显示敏感字段</label></div>
      <div className="comparison-scroll"><table className="comparison-table"><thead><tr><th>字段</th>{rows.map(row=><th key={row.id}>{rowNumbers?.has(row.id)?`当前表格第 ${rowNumbers.get(row.id)} 行`:'未在当前结果中'}<small className="comparison-source">来源 · {row.source}</small></th>)}</tr></thead><tbody>{diff.map((item,i)=>(!onlyDiff || item.changed) && <tr key={i} className={item.changed?'changed':''}><th>{item.column}</th><td><pre>{data.columns[i].sensitive && !reveal?'••••••':prettyJson(item.a,!reveal) || '（空字符串）'}</pre></td><td><pre>{data.columns[i].sensitive && !reveal?'••••••':prettyJson(item.b,!reveal) || '（空字符串）'}</pre></td></tr>)}</tbody></table></div>
      {!diff.some(c=>c.changed) && <p className="empty-inline">两条记录的所有字段完全相同。</p>}
    </div>
  </Modal>
}
