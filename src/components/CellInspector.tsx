import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { isLosslessNumber } from 'lossless-json'
import { ChevronDown, ChevronUp, Copy, Eye, EyeOff, X } from 'lucide-react'
import type { Column } from '../core/types'
import { formatTime, jsonValue, prettyJson } from '../core/read'

function StructuredValue({value, nested=false}: {value:unknown;nested?:boolean}) {
  const [limit,setLimit]=useState(50)
  const [open,setOpen]=useState(false)
  if(value===null || typeof value!=='object' || isLosslessNumber(value)) {
    return <span className="readable-scalar">{isLosslessNumber(value)?value.value:value===null?'null':String(value)}</span>
  }
  const entries=Object.entries(value), array=Array.isArray(value)
  const content=<>
    {array?<ol className="readable-array">{entries.slice(0,limit).map(([key,item])=><li key={key}><StructuredValue value={item} nested/></li>)}</ol>:
      <dl className="readable-object">{entries.slice(0,limit).map(([key,item])=><div key={key}><dt>{key}</dt><dd><StructuredValue value={item} nested/></dd></div>)}</dl>}
    {entries.length>limit&&<button className="text-button" onClick={()=>setLimit(n=>n+100)}>继续显示（剩余 {entries.length-limit} 项）</button>}
    {!entries.length&&<span className="muted">{array?'空数组':'空对象'}</span>}
  </>
  return nested?<details className="readable-branch" onToggle={e=>setOpen(e.currentTarget.open)}><summary>{array?'数组':'对象'} · {entries.length} {array?'项':'个字段'}</summary>{open&&content}</details>:content
}

type Props={anchor?:HTMLTableCellElement;column?:Column;raw?:string;rowNumber?:number;zone:string;cellKey?:string;notify:(message:string)=>void;onClose:()=>void}

export function CellInspector(props:Props) {
  const [expanded,setExpanded]=useState(false)
  const ref=useRef<HTMLElement>(null)
  const {anchor,column}=props

  useLayoutEffect(()=>{
    const popup=ref.current
    const workspace=popup?.parentElement
    if(!anchor||!column||!popup||!workspace)return

    const scroller=anchor.closest('.table-scroll')
    const place=()=>{
      const bounds=workspace.getBoundingClientRect()
      const cell=anchor.getBoundingClientRect()
      const {width,height}=popup.getBoundingClientRect()
      const gap=8
      let left=cell.left
      let top=cell.bottom+gap
      if(top+height>bounds.bottom-gap){
        const above=cell.top-gap-height
        const right=cell.right+gap
        const leftOfCell=cell.left-gap-width
        if(above>=bounds.top+gap)top=above
        else if(right+width<=bounds.right-gap){left=right;top=cell.top}
        else if(leftOfCell>=bounds.left+gap){left=leftOfCell;top=cell.top}
        else if(cell.top-bounds.top>bounds.bottom-cell.bottom)top=above
      }
      popup.style.left=Math.min(Math.max(left,bounds.left+gap),bounds.right-width-gap)-bounds.left+'px'
      popup.style.top=Math.min(Math.max(top,bounds.top+gap),bounds.bottom-height-gap)-bounds.top+'px'
    }
    place()
    const observer=new ResizeObserver(place)
    observer.observe(popup)
    observer.observe(workspace)
    observer.observe(anchor)
    scroller?.addEventListener('scroll',place,{passive:true})
    return ()=>{
      observer.disconnect()
      scroller?.removeEventListener('scroll',place)
    }
  },[anchor,column])

  if(!props.column&&expanded)setExpanded(false)
  if(!props.column)return null
  return <section ref={ref} className={`cell-inspector ${expanded?'is-expanded':''}`} aria-label="单元格原值">
    <SelectedValue key={props.cellKey??`${props.column.id}:${props.raw}`} {...props} column={props.column} expanded={expanded} toggle={()=>setExpanded(old=>!old)}/>
  </section>
}

function SelectedValue({column,raw='',rowNumber,zone,notify,onClose,expanded,toggle}:Props&{column:Column;expanded:boolean;toggle:()=>void}) {
  const [mode,setMode]=useState<'formatted'|'preview'|'raw'>(column.kind==='json'?'formatted':'raw')
  const [revealed,setRevealed]=useState(false)
  const json=column.kind==='json'
  const pretty=useMemo(()=>json?prettyJson(raw):raw,[json,raw])
  const masked=useMemo(()=>json?prettyJson(raw,true):raw,[json,raw])
  const sensitive=column.sensitive||(json&&masked!==pretty)
  const hidden=sensitive&&!revealed
  const safeRaw=hidden?(column.sensitive?'••••••':masked):raw
  const displayed=mode==='formatted'&&!hidden?pretty:safeRaw
  const resolvedTime=column.kind==='time'&&!hidden?formatTime(raw,zone):raw
  const hasResolvedTime=resolvedTime!==raw
  const value=useMemo(()=>json?jsonValue(safeRaw):undefined,[json,safeRaw])
  const container=value!==null&&typeof value==='object'&&!isLosslessNumber(value)
  const total=container?Object.keys(value).length:0
  const kind=container?Array.isArray(value)?'数组':'对象':{text:'文本',number:'数值 / ID',json:'JSON',time:'时间戳'}[column.kind]
  const selectContent=(content:HTMLElement)=>{
    const selection=window.getSelection()
    if(!selection)return
    const range=document.createRange()
    range.selectNodeContents(content.querySelector('pre')??content)
    selection.removeAllRanges()
    selection.addRange(range)
  }
  const copy=async()=>{
    if(hidden)return
    try{await navigator.clipboard.writeText(raw);notify('已复制原始内容')}
    catch{notify('浏览器不允许复制，请在浮窗中手动选择复制。')}
  }
  return <>
    <header className="reader-heading">
      <div className="cell-location"><span>第 {rowNumber} 行</span><strong>{column.label}</strong><span className="cell-kind">{kind}</span>
        {container&&<span className="reader-count">{total} {Array.isArray(value)?'项':'个字段'}</span>}
      </div>
      <div className="cell-actions">
        {json&&!column.sensitive&&<div className="reader-modes" role="group" aria-label="内容显示方式"><button aria-pressed={mode==='formatted'} onClick={()=>setMode('formatted')}>格式化</button><button aria-pressed={mode==='preview'} onClick={()=>setMode('preview')}>预览</button><button aria-pressed={mode==='raw'} onClick={()=>setMode('raw')}>原文</button></div>}
        {sensitive&&<button className="icon-button" aria-label={hidden?'显示敏感内容':'隐藏敏感内容'} title={hidden?'显示敏感内容':'隐藏敏感内容'} onClick={()=>setRevealed(!revealed)}>{hidden?<Eye size={15}/>:<EyeOff size={15}/>}</button>}
        <button className="reader-copy" disabled={hidden} onClick={()=>void copy()}><Copy size={14}/>复制原值</button>
        <button className="reader-expand" aria-label={expanded?'收起内容':'展开内容'} aria-expanded={expanded} aria-controls="selected-cell-value" onClick={toggle}>{expanded?<ChevronUp size={14}/>:<ChevronDown size={14}/>}<span>{expanded?'收起':'展开'}</span></button>
        <button className="icon-button" aria-label="关闭单元格浮窗" title="关闭单元格浮窗" onClick={onClose}><X size={16}/></button>
      </div>
    </header>
    {hidden&&<span className="reader-warning">敏感内容已隐藏，显示后可复制原值</span>}
    <div id="selected-cell-value" className={`cell-content ${json&&mode!=='preview'?'json-content':''} ${hasResolvedTime?'has-time':''}`} aria-label="单元格内容" tabIndex={0}
      onClick={e=>{
        if(e.target instanceof Element&&e.target.closest('button,summary'))return
        const selection=window.getSelection()
        if(selection&&!selection.isCollapsed&&e.currentTarget.contains(selection.anchorNode))return
        e.currentTarget.focus({preventScroll:true})
        selectContent(e.currentTarget)
      }}
      onKeyDown={e=>{
        if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='a'){
          e.preventDefault()
          selectContent(e.currentTarget)
        }
      }}>
      {mode==='preview'&&container?<StructuredValue value={value}/>:<pre>{displayed===''?<span className="muted">（空字符串）</span>:displayed}</pre>}
      {hasResolvedTime&&<span className="cell-resolved-time" aria-label="换算时间">{resolvedTime}</span>}
    </div>
    {!expanded&&!container&&(raw.length>120||raw.includes('\n'))&&<span className="reader-more">长内容 · 可滚动查看</span>}
  </>
}
