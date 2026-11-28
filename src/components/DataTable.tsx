import { useMemo } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronsLeft, ChevronsRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { columnWidths } from '../core/column-widths'
import { formatTime, prettyJson } from '../core/read'
import type { Column, Dataset, Row } from '../core/types'

export function CellView({raw,column,zone,formatDates = true}: {raw:string;column:Column;zone:string;formatDates?:boolean}) {
  if (column.sensitive) return <span className="masked">••••••</span>
  if (raw === '') return <span className="empty-value" aria-label="空字符串">—</span>
  if (column.kind === 'time') return <span className="mono time-cell">{formatDates?formatTime(raw,zone):raw}</span>
  if (column.kind === 'json') return <span className="cell-excerpt mono">{prettyJson(raw,true,0)}</span>
  return <span className={`cell-excerpt ${column.kind==='number'?'mono':''}`}>{raw}</span>
}

export function DataTable({data,rows,zone,density,hidden,widths,pinned,selected,active,sortColumn,descending,onSort,onWidth,onSelect,onOpen,page,setPage,formatDates,activeCell,onCellSelect,showRowControls}: {
  data:Dataset; rows:Row[]; zone:string; density:string; hidden:number[]; widths:Record<number,number>; pinned:number[]; selected:string[]; active?:string;
  sortColumn?:number; descending?:boolean; onSort:(i:number)=>void; onWidth:(i:number,width:number)=>void; onSelect:(id:string)=>void; onOpen:(row:Row)=>void; page:number;setPage:(n:number)=>void
  showRowControls:boolean; formatDates?:boolean; activeCell?:{rowId:string;column:number}; onCellSelect?:(row:Row,column:number,anchor:HTMLTableCellElement)=>void
}) {
  const visiblePinned = pinned.filter(i=>!hidden.includes(i))
  const indexes = [...visiblePinned,...data.columns.map((_,i)=>i).filter(i=>!hidden.includes(i)&&!pinned.includes(i))]
  const pageSize = 100, pages = Math.max(1,Math.ceil(rows.length/pageSize)), safePage = Math.min(page,pages-1)
  const shown = rows.slice(safePage*pageSize,(safePage+1)*pageSize)
  const estimated=useMemo(()=>columnWidths(data),[data])
  const width = (i:number) => widths[i] ?? estimated[i]
  const rowControlWidth = showRowControls ? 80 : 0
  const hasColumns = indexes.length>0 || showRowControls
  const left = (i:number) => rowControlWidth + visiblePinned.slice(0,visiblePinned.indexOf(i)).reduce((n,j)=>n+width(j),0)
  return <div className="table-section">
    <div className="table-scroll" tabIndex={0} aria-label="数据表格滚动区域">
      {hasColumns?<table className={`data-table ${density}`} style={{width:rowControlWidth+indexes.reduce((n,i)=>n+width(i),0)}}>
        <colgroup>{showRowControls&&<col style={{width:rowControlWidth}}/>}{indexes.map(i=><col key={i} style={{width:width(i)}}/>)}</colgroup>
        <thead><tr>{showRowControls&&<th className="row-control sticky-col" style={{left:0}}>记录</th>}{indexes.map(i=>{
          const col=data.columns[i]
          return <th key={col.id} className={pinned.includes(i)?'sticky-col':undefined} style={pinned.includes(i)?{left:left(i)}:undefined} aria-sort={sortColumn===i?descending?'descending':'ascending':'none'}>
            <button className="column-sort" onClick={()=>onSort(i)} title={col.label}><span>{col.label}</span>{sortColumn===i?descending?<ArrowDown size={13}/>:<ArrowUp size={13}/>:<ArrowUpDown size={12}/>}</button>
            {col.sensitive&&<span className="column-kind">敏感字段</span>}
            <span role="separator" tabIndex={0} aria-label={`调整 ${col.label} 列宽`} aria-orientation="vertical" className="column-resizer" onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();onWidth(i,Math.max(80,Math.min(800,width(i)+(e.key==='ArrowRight'?20:-20))))}}} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.dataset.start=String(e.clientX);e.currentTarget.dataset.width=String(width(i))}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))onWidth(i,Math.max(80,Math.min(800,Number(e.currentTarget.dataset.width)+e.clientX-Number(e.currentTarget.dataset.start))))}}/>
          </th>
        })}</tr></thead>
        <tbody>{shown.map((row,index)=><tr key={row.id} className={`${active===row.id?'active-row':''} ${selected.includes(row.id)?'selected-row':''}`}>
          {showRowControls&&<td className="row-control sticky-col" style={{left:0}}><input aria-label={`选择记录 ${safePage*pageSize+index+1}`} type="checkbox" checked={selected.includes(row.id)} onClick={e=>e.stopPropagation()} onChange={()=>onSelect(row.id)}/><button className="row-number" aria-label={`查看记录 ${safePage*pageSize+index+1}`} onClick={e=>{e.stopPropagation();onOpen(row)}}>{safePage*pageSize+index+1}</button></td>}
          {indexes.map((i,columnIndex)=><td key={i} tabIndex={activeCell ? activeCell.rowId===row.id&&activeCell.column===i?0:-1 : index===0&&columnIndex===0?0:-1}
            className={`${pinned.includes(i)?'sticky-col':''} ${activeCell?.rowId===row.id&&activeCell.column===i?'active-cell':''}`}
            style={pinned.includes(i)?{left:left(i)}:undefined}
            onFocus={e=>onCellSelect?.(row,i,e.currentTarget)} onClick={e=>{e.currentTarget.focus({preventScroll:true});onCellSelect?.(row,i,e.currentTarget)}}
            onKeyDown={e=>{
              if(e.key==='Enter'||e.key===' '){e.preventDefault();onCellSelect?.(row,i,e.currentTarget);return}
              const dr=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0
              const dc=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0
              if(!dr&&!dc)return
              e.preventDefault()
              const nextRow=Math.max(0,Math.min(shown.length-1,index+dr)), nextColumn=Math.max(0,Math.min(indexes.length-1,columnIndex+dc))
              const body=e.currentTarget.closest('tbody')
              const target=body?.rows[nextRow]?.cells[nextColumn+(showRowControls?1:0)]
              target?.focus({preventScroll:true});target?.scrollIntoView?.({block:'nearest',inline:'nearest'})
            }}><CellView raw={row.cells[i]} column={data.columns[i]} zone={zone} formatDates={formatDates}/></td>)}
        </tr>)}</tbody>
      </table>:<div className="table-empty"><h3>还没有选择字段</h3><p>点击「筛选」选择要显示的字段。</p></div>}
      {hasColumns&&!rows.length && <div className="table-empty"><h3>没有符合条件的记录</h3><p>试试调整关键词，或移除筛选条件。</p></div>}
    </div>
    <footer className="table-footer"><span>{rows.length ? `${safePage*pageSize+1}–${Math.min((safePage+1)*pageSize,rows.length)}`:'0'} / {rows.length.toLocaleString()} 条记录{selected.length>0 && ` · 已选择 ${selected.length} 条`}</span><div className="pagination"><span>每页 100 条</span><button className="icon-button" disabled={safePage===0} aria-label="第一页" onClick={()=>setPage(0)}><ChevronsLeft size={15}/></button><button className="icon-button" disabled={safePage===0} aria-label="上一页" onClick={()=>setPage(safePage-1)}><ChevronLeft size={15}/></button><span>{safePage+1} / {pages}</span><button className="icon-button" disabled={safePage>=pages-1} aria-label="下一页" onClick={()=>setPage(safePage+1)}><ChevronRight size={15}/></button><button className="icon-button" disabled={safePage>=pages-1} aria-label="最后一页" onClick={()=>setPage(pages-1)}><ChevronsRight size={15}/></button></div></footer>
  </div>
}
