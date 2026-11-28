import { useEffect, useRef, useState } from 'react'
import { Combine, CopyMinus, GitMerge, ArrowRight } from 'lucide-react'
import type { Dataset, Operation } from '../core/types'
import { runJob } from '../lib/run-job'
import { Modal } from './Modal'
import { CellView } from './DataTable'

export function OperationsPanel({datasets,activeId,onClose,onCreate,zone}: {datasets:Dataset[];activeId:string;onClose:()=>void;onCreate:(data:Dataset)=>void;zone:string}) {
  const [type,setType]=useState<Operation['type']>('append')
  const [ids,setIds]=useState(datasets.map(d=>d.id))
  const [left,setLeft]=useState(activeId), [right,setRight]=useState(datasets.find(d=>d.id!==activeId)?.id ?? activeId)
  const [keys,setKeys]=useState<number[]>([]), [keep,setKeep]=useState<'first'|'last'|'latest'>('first'), [timeColumn,setTimeColumn]=useState(0), [groupEmpty,setGroupEmpty]=useState(false)
  const [leftKey,setLeftKey]=useState(0), [rightKey,setRightKey]=useState(0), [mode,setMode]=useState<'left'|'inner'>('left')
  const [preview,setPreview]=useState<Dataset|null>(null), [busy,setBusy]=useState(false), [error,setError]=useState('')
  const controller=useRef<AbortController|null>(null)
  useEffect(()=>()=>controller.current?.abort(),[])
  const a=datasets.find(d=>d.id===left)!, b=datasets.find(d=>d.id===right)!
  const change=(fn:()=>void)=>{setPreview(null);setError('');fn()}
  const calculate=async()=>{
    setError('');setBusy(true);setPreview(null)
    const ctrl=new AbortController();controller.current=ctrl
    const operation:Operation=type==='append'?{type,ids}:type==='dedupe'?{type,id:left,keys,keep,timeColumn,groupEmpty}:{type,left,right,leftKey,rightKey,mode}
    try{setPreview(await runJob<Dataset>({type:'operate',datasets,operation},ctrl.signal))}
    catch(e){if(!ctrl.signal.aborted)setError(e instanceof Error?e.message:'计算失败')}
    finally{setBusy(false)}
  }
  return <Modal title="整理数据" onClose={onClose} wide><div className="modal-body">
    <p className="muted">先预览，再生成一份新结果。原始文件始终保留。</p>
    <fieldset disabled={busy} className="operation-fields">
      <div className="operation-tabs">{([{id:'append',label:'追加合并',icon:Combine},{id:'dedupe',label:'按字段去重',icon:CopyMinus},{id:'join',label:'关联补字段',icon:GitMerge}] as const).map(t=><button key={t.id} className={type===t.id?'active':''} onClick={()=>change(()=>setType(t.id))}><t.icon size={18}/>{t.label}</button>)}</div>
      {type==='append'?<div><h3>选择需要上下拼接的文件</h3><div className="file-checks">{datasets.map(d=><label key={d.id}><input type="checkbox" checked={ids.includes(d.id)} onChange={()=>change(()=>setIds(old=>old.includes(d.id)?old.filter(id=>id!==d.id):[...old,d.id]))}/><span>{d.name}</span><small>{d.rows.length} 行 · {d.columns.length} 列</small></label>)}</div><p className="form-hint">按原始列名对齐，列顺序可以不同。缺少的列补为空；重复表头按出现次序对齐。</p></div>:<>
        <div className="form-grid"><label>来源文件<select aria-label="来源文件" value={left} onChange={e=>change(()=>{setLeft(e.target.value);setKeys([]);setLeftKey(0);setTimeColumn(0)})}>{datasets.map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label>
        {type==='join'&&<label>补充文件<select aria-label="补充文件" value={right} onChange={e=>change(()=>{setRight(e.target.value);setRightKey(0)})}>{datasets.map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label>}</div>
        {type==='dedupe'?<><h3>判断重复的字段 <small>不选则比较整行</small></h3><div className="key-choices">{a.columns.map((c,i)=><label key={c.id}><input type="checkbox" checked={keys.includes(i)} onChange={()=>change(()=>setKeys(old=>old.includes(i)?old.filter(x=>x!==i):[...old,i]))}/>{c.label}</label>)}</div><div className="form-grid"><label>保留策略<select aria-label="保留策略" value={keep} onChange={e=>change(()=>setKeep(e.target.value as typeof keep))}><option value="first">保留第一条</option><option value="last">保留最后一条</option><option value="latest">保留时间最新</option></select></label>{keep==='latest'&&<label>时间字段<select aria-label="时间字段" value={timeColumn} onChange={e=>change(()=>setTimeColumn(Number(e.target.value)))}>{a.columns.map((c,i)=><option key={c.id} value={i}>{c.label}</option>)}</select></label>}</div><label className="check-row"><input type="checkbox" checked={groupEmpty} onChange={e=>change(()=>setGroupEmpty(e.target.checked))}/>将空键也作为相同值去重</label><p className="form-hint">指定字段时默认保留含空键的每条记录；整行去重会比较空值；不自动修剪空格或转换 ID。最新策略只接受秒/毫秒时间戳，相同时间保留第一条。</p></>:<><div className="join-keys"><label>来源关联键<select aria-label="来源关联键" value={leftKey} onChange={e=>change(()=>setLeftKey(Number(e.target.value)))}>{a.columns.map((c,i)=><option key={c.id} value={i}>{c.label}</option>)}</select></label><ArrowRight size={20}/><label>补充关联键<select aria-label="补充关联键" value={rightKey} onChange={e=>change(()=>setRightKey(Number(e.target.value)))}>{b.columns.map((c,i)=><option key={c.id} value={i}>{c.label}</option>)}</select></label></div><label>匹配方式<select aria-label="匹配方式" value={mode} onChange={e=>change(()=>setMode(e.target.value as typeof mode))}><option value="left">保留来源文件全部记录（左关联）</option><option value="inner">只保留匹配上的记录（内关联）</option></select></label><p className="form-hint">按原始文本精确匹配，空键不匹配。右表重复键会一对多展开；重名列增加 right. 前缀。</p></>}
      </>}
    </fieldset>
    {error&&<div role="alert" className="error-banner">{error}</div>}
    {preview&&<section className="operation-preview"><h3>结果预览 <span className="tag">前 8 行</span></h3><p>{preview.summary}</p><div className="preview-scroll"><table><thead><tr>{preview.columns.map(c=><th key={c.id}>{c.label}</th>)}</tr></thead><tbody>{preview.rows.slice(0,8).map(r=><tr key={r.id}>{r.cells.map((v,i)=><td key={i}><CellView raw={v} column={preview.columns[i]} zone={zone}/></td>)}</tr>)}</tbody></table></div></section>}
    <div className="modal-actions">{busy?<><span className="muted">正在计算预览…</span><button onClick={()=>controller.current?.abort()}>取消计算</button></>:<><button onClick={onClose}>返回浏览</button><button className={preview?'':'primary'} onClick={calculate}>预览结果</button>{preview&&<button className="primary" onClick={()=>onCreate(preview)}>生成新结果</button>}</>}</div>
  </div></Modal>
}
