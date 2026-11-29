import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronLeft, ChevronRight, CircleHelp, Clock3, Columns3, Combine, Download, FileSpreadsheet, Files, Filter as FilterIcon, LayoutList, LockKeyhole, Pencil, Plus, Search, Settings2, ShieldCheck, Table2, Upload, X } from 'lucide-react'
import type { Dataset, Filter, Query } from '../core/types'
import { profile, queryRows } from '../core/read'
import { columnWidths } from '../core/column-widths'
import { demoDatasets } from '../core/demo'
import { runJob } from '../lib/run-job'
import { loadLocalWorkspace, removeLocalFile, saveLocalFileName, saveLocalFiles } from '../lib/local-workspace'
import { DataTable } from '../components/DataTable'
import { RecordDetails, ComparePanel } from '../components/RecordDetails'
import { OperationsPanel } from '../components/OperationsPanel'
import { Modal } from '../components/Modal'
import { CellInspector } from '../components/CellInspector'

interface View { search:string; filters:Filter[]; hidden:number[]; pinned:number[]; widths:Record<number,number>; selected:string[]; sortColumn?:number; descending:boolean; duplicatesOnly:boolean; page:number }
const emptyView:View={search:'',filters:[],hidden:[],pinned:[],widths:{},selected:[],descending:false,duplicatesOnly:false,page:0}
type WorkspaceDataset = Dataset & { localKey?: string }
const allQuery:Query={search:'',filters:[]}

export default function Workbench({ initialDataset }: { initialDataset?: Dataset }) {
  const previewKey=initialDataset ? `preview:${initialDataset.name}` : undefined
  const [datasets,setDatasets]=useState<WorkspaceDataset[]>(() => initialDataset ? [{...initialDataset,localKey:previewKey}] : []), [activeId,setActiveId]=useState(''), [views,setViews]=useState<Record<string,View>>({})
  const [rename,setRename]=useState<{file:WorkspaceDataset;value:string;pending?:boolean;error?:string}|null>(null)
  const [savingFiles,setSavingFiles]=useState(false)
  const [detailId,setDetailId]=useState(''), [zone,setZone]=useState('Asia/Shanghai'), [density,setDensity]=useState('compact')
  const [formatDates,setFormatDates]=useState(false)
  const [showRowControls,setShowRowControls]=useState(false)
  const [activeCell,setActiveCell]=useState<{datasetId:string;rowId:string;column:number;anchor:HTMLTableCellElement}|null>(null)
  const [encoding,setEncoding]=useState('utf-8'), [delimiter,setDelimiter]=useState(''), [mobileNav,setMobileNav]=useState(false)
  const [navCollapsed,setNavCollapsed]=useState(false)
  const [narrow,setNarrow]=useState(()=>window.matchMedia?.('(max-width: 768px)').matches??false)
  const mainRef=useRef<HTMLElement>(null)
  const navScroll=useRef<{top:number;left:number}|null>(null)
  const expandNavRef=useRef<HTMLButtonElement>(null)
  const collapseNavRef=useRef<HTMLButtonElement>(null)
  const navExpanded=narrow?mobileNav:!navCollapsed
  const setNavOpen=(open:boolean)=>{
    const scroll=mainRef.current?.querySelector('.table-scroll')
    if(scroll)navScroll.current={top:scroll.scrollTop,left:scroll.scrollLeft}
    if(narrow)setMobileNav(open);else setNavCollapsed(!open)
    requestAnimationFrame(()=>{(open?collapseNavRef:expandNavRef).current?.focus({preventScroll:true})})
  }
  useEffect(()=>{
    const media=window.matchMedia?.('(max-width: 768px)')
    if(!media)return
    const change=()=>{setNarrow(media.matches);setMobileNav(false)}
    media.addEventListener('change',change)
    return ()=>media.removeEventListener('change',change)
  },[])
  useLayoutEffect(()=>{
    const scroll=mainRef.current?.querySelector('.table-scroll')
    if(scroll&&navScroll.current){scroll.scrollTop=navScroll.current.top;scroll.scrollLeft=navScroll.current.left;navScroll.current=null}
  },[navExpanded])
  const [modal,setModal]=useState<'operations'|'compare'|'columns'|'field-filter'|'export'|'settings'|'help'|null>(null)
  const [busy,setBusy]=useState(''), [error,setError]=useState(''), [notice,setNotice]=useState<{text:string;autoDismiss:boolean}|null>(null), [dragging,setDragging]=useState(false)
  const [exportAll,setExportAll]=useState(false), [safeExport,setSafeExport]=useState(false), [includeSource,setIncludeSource]=useState(false), [confirmSensitive,setConfirmSensitive]=useState(false)
  const [asyncQuery,setAsyncQuery]=useState<{key:string;ids:string[]} | null>(null)
  const fileInput=useRef<HTMLInputElement>(null), controller=useRef<AbortController|null>(null), queryController=useRef<AbortController|null>(null)
  const data=datasets.find(d=>d.id===activeId) ?? datasets[0]
  const defaultView=useMemo(()=>{
    const idIndex=data?.columns.findIndex(column=>column.name.trim().toLowerCase()==='id')??-1
    return idIndex<0?emptyView:{...emptyView,pinned:[idIndex]}
  },[data])
  const view=views[data?.id ?? ''] ?? defaultView
  const updateView=useCallback((patch:Partial<View>)=>{
    if(['search','filters','sortColumn','descending','duplicatesOnly','page','hidden','pinned'].some(key=>key in patch))setActiveCell(null)
    if(data)setViews(old=>({...old,[data.id]:{...(old[data.id] ?? defaultView),...patch}}))
  },[data,defaultView])
  useEffect(()=>{
    if(!globalThis.indexedDB)return
    let mounted=true
    void loadLocalWorkspace(previewKey).then(({files,previewName})=>{
      if(!mounted)return
      setDatasets(current=>{
        const ids=new Set(current.map(file=>file.id))
        return [
          ...current.map(file=>previewKey && file.localKey===previewKey && previewName ? {...file,name:previewName} : file),
          ...files.filter(file=>!ids.has(file.id)).map(file=>({...file,localKey:file.id})),
        ]
      })
    }).catch(()=>{
      if(mounted)setError('无法恢复当前浏览器中的文件，请检查浏览器的站点存储设置。')
    })
    return ()=>{mounted=false}
  },[previewKey])
  const closeModal=useCallback(()=>setModal(null),[])
  const closeRename=useCallback(()=>setRename(current=>current?.pending?current:null),[])
  const notify=useCallback((text:string,autoDismiss=false)=>setNotice({text,autoDismiss}),[])
  useEffect(()=>{
    if(!notice?.autoDismiss)return
    const timeout=window.setTimeout(()=>setNotice(null),3000)
    return ()=>window.clearTimeout(timeout)
  },[notice])
  const query=useMemo<Query>(()=>({search:view.search,filters:view.filters,sortColumn:view.sortColumn,descending:view.descending,duplicatesOnly:view.duplicatesOnly}),[view.search,view.filters,view.sortColumn,view.descending,view.duplicatesOnly])
  const queryKey=`${data?.id}:${JSON.stringify(query)}`
  const hasQuery=Boolean(view.search || view.filters.length || view.sortColumn!==undefined || view.duplicatesOnly)
  const large=Boolean(data&&data.rows.length>20_000&&hasQuery)
  useEffect(()=>{
    if(!data || !large)return
    const ctrl=new AbortController();queryController.current=ctrl
    runJob<string[]>({type:'query',dataset:data,query},ctrl.signal).then(ids=>setAsyncQuery({key:queryKey,ids})).catch(e=>{if(!ctrl.signal.aborted)setError(e.message)})
    return ()=>ctrl.abort()
  },[data,large,query,queryKey])
  useEffect(()=>()=>{controller.current?.abort();queryController.current?.abort()},[])
  const rows=useMemo(()=>{
    if(!data)return []
    if(!hasQuery)return data.rows
    if(!large)return queryRows(data,query)
    if(asyncQuery?.key!==queryKey)return []
    const map=new Map(data.rows.map(r=>[r.id,r]))
    return asyncQuery.ids.map(id=>map.get(id)!).filter(Boolean)
  },[data,large,hasQuery,query,asyncQuery,queryKey])
  const stats=useMemo(()=>data?profile(data):null,[data])
  const detail=data?.rows.find(r=>r.id===detailId)
  const rowNumbers=useMemo(()=>new Map(rows.map((row,index)=>[row.id,index+1])),[rows])
  const selectedRows=(data?.rows.filter(r=>view.selected.includes(r.id))??[]).sort((a,b)=>(rowNumbers.get(a.id)??Infinity)-(rowNumbers.get(b.id)??Infinity))
  const defaultWidths=useMemo(()=>data?columnWidths(data):[],[data])
  const cellIndex=activeCell?.datasetId===data?.id&&activeCell ? rows.findIndex(r=>r.id===activeCell.rowId) : -1
  const cellRow=rows[cellIndex]
  const cellColumn=activeCell&&cellRow ? data?.columns[activeCell.column] : undefined
  const timeColumns=data?.columns.filter(c=>c.kind==='time').length ?? 0
  const zoneLabel=zone==='Asia/Shanghai'?'北京时间 UTC+8':zone==='UTC'?'UTC':'本机时区'
  const querying=large&&asyncQuery?.key!==queryKey
  const openFile=(id:string)=>{setActiveId(id);setDetailId('');setActiveCell(null);setMobileNav(false);setNotice(null)}
  const addData=(list:WorkspaceDataset[])=>{setDatasets(old=>[...old,...list]);if(list[0])openFile(list[0].id)}
  const renameFile=async()=>{
    if(!rename || rename.pending)return
    const {file}=rename
    const name=rename.value.trim()
    if(!name)return
    if(file.localKey && name!==file.name){
      setRename({...rename,pending:true,error:undefined})
      try{await saveLocalFileName(file.localKey,name)}
      catch{setRename({...rename,error:'无法保存名称，请重试。'});return}
    }
    setDatasets(current=>current.map(dataset=>dataset.id===file.id?{...dataset,name}:dataset))
    setRename(null)
  }
  const removeFile=async(file:WorkspaceDataset)=>{
    if(file.localKey){
      try{await removeLocalFile(file.localKey)}
      catch{setError('无法从浏览器移除文件，请重试。');return}
    }
    setActiveCell(null)
    setDatasets(current=>current.filter(dataset=>dataset.id!==file.id))
    setViews(current=>{const next={...current};delete next[file.id];return next})
    if(detail)setDetailId('')
  }
  const chooseFile=()=>fileInput.current?.click()
  const importFiles=async(files:File[])=>{
    if(!files.length || controller.current)return
    const ctrl=new AbortController();controller.current=ctrl;setError('');setBusy('准备读取文件')
    const added:Dataset[]=[], errors:string[]=[]
    let importedFiles=0
    try{
      for(const file of files){
        const isExcel=/\.xlsx?$/i.test(file.name)
        if(!isExcel&&!/\.(csv|tsv)$/i.test(file.name)){errors.push(`${file.name}：请选择 CSV、TSV 或 Excel 文件。`);continue}
        try{
          const onStage=(stage:string)=>setBusy(`${stage} · ${file.name}`)
          if(isExcel)added.push(...await runJob<Dataset[]>({type:'parse-workbook',file},ctrl.signal,onStage))
          else added.push(await runJob<Dataset>({type:'parse',file,encoding,delimiter},ctrl.signal,onStage))
          importedFiles++
        }
        catch(e){if(ctrl.signal.aborted)throw e;errors.push(`${file.name}：${e instanceof Error?e.message:'读取失败'}`)}
      }
      if(ctrl.signal.aborted)throw ctrl.signal.reason
      if(added.length){
        setSavingFiles(true)
        setBusy('正在保存到当前浏览器')
        try{
          await saveLocalFiles(added)
          addData(added.map(file=>({...file,localKey:file.id})))
        }catch{
          addData(added)
          errors.push('未能保存到浏览器，这批文件仅在当前页面可用。')
        }
        const sheetCount=added.length===importedFiles?'':`，共 ${added.length} 张表`
        notify(`已在本机导入 ${importedFiles} 个文件${sheetCount}`,true)
      }
      setError(errors.join('\n'))
    }catch{notify('已取消导入，本批文件未加入工作区')}
    finally{controller.current=null;setBusy('');setSavingFiles(false);if(fileInput.current)fileInput.current.value=''}
  }
  const toggleField=(index:number)=>updateView({
    hidden:view.hidden.includes(index)?view.hidden.filter(i=>i!==index):[...view.hidden,index],
  })
  const addValueFilter=()=>updateView({filters:[...view.filters,{column:0,path:'',op:'contains',value:''}],page:0})
  const clearFilters=()=>updateView({...allQuery,duplicatesOnly:false,sortColumn:undefined,page:0})
  const exportResult=async()=>{
    if(!data)return
    const ctrl=new AbortController();controller.current=ctrl;setBusy('正在生成本地 CSV');setError('')
    try{
      const csv=await runJob<string>({type:'export',dataset:data,rows:exportAll?data.rows:rows,safe:safeExport,source:includeSource},ctrl.signal)
      const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
      const a=document.createElement('a');a.href=url;a.download=data.name.replace(/\.(csv|tsv|xlsx?)$/i,'')+(safeExport?'_safe':'_result')+'.csv';a.click()
      setTimeout(()=>URL.revokeObjectURL(url),1000)
      notify('CSV 已生成，浏览器正在下载');setModal(null)
    }catch(e){if(!ctrl.signal.aborted)setError(e instanceof Error?e.message:'导出失败')}
    finally{controller.current=null;setBusy('')}
  }
  return <div className={`app-shell ${dragging?'dragging':''} ${navCollapsed?'nav-collapsed':''}`} onDragOver={e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))setDragging(true)}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDragging(false)}} onDrop={e=>{e.preventDefault();setDragging(false);void importFiles([...e.dataTransfer.files])}}>
    <input ref={fileInput} type="file" accept=".csv,.tsv,.xlsx,.xls" multiple className="sr-only" aria-label="选择 CSV、TSV 或 Excel 文件" onChange={e=>void importFiles([...e.target.files ?? []])}/>
    {dragging&&<div className="drop-overlay"><Upload size={32}/><h2>松开即可导入</h2><p>文件只在当前浏览器中读取</p></div>}
    {narrow&&mobileNav&&<button className="nav-scrim" aria-label="关闭文件导航" onClick={()=>setNavOpen(false)}/>}
    <aside id="file-navigation" className={`sidebar ${mobileNav?'is-open':''}`} aria-label="文件导航" hidden={!navExpanded} onKeyDown={e=>{if(e.key==='Escape')setNavOpen(false)}}>
      <div className="brand"><img className="brand-mark shrink-0" src={`${import.meta.env.BASE_URL}lens.svg?v=4`} alt=""/><div><strong>DB看表</strong><span>CSV / Excel 查看器</span></div><button ref={collapseNavRef} className="sidebar-toggle collapse-nav" aria-label="收起文件栏" title="向左收起文件栏" aria-controls="file-navigation" aria-expanded={navExpanded} onClick={()=>setNavOpen(false)}><ChevronLeft aria-hidden="true" size={18} strokeWidth={2.4}/></button></div>
      <div className="sidebar-section-label"><span>当前工作区</span><span>{datasets.length}</span></div>
      <nav className="file-list">{datasets.length?datasets.map(d=><div key={d.id} className={`file-item ${data?.id===d.id?'active':''}`}><button aria-label={`打开 ${d.name}`} onClick={()=>openFile(d.id)}><FileSpreadsheet size={17}/><span><strong>{d.name}</strong><small>{d.rows.length.toLocaleString()} 行{d.generated?' · 整理结果':''}</small></span></button><button className="rename-file" aria-label={`重命名 ${d.name}`} title="重命名" onClick={()=>setRename({file:d,value:d.name})}><Pencil size={13}/></button><button className="remove-file" aria-label={`移除 ${d.name}`} title={d.localKey && d.localKey!==previewKey?'从此浏览器移除':'移除'} onClick={()=>void removeFile(d)}><X size={13}/></button></div>):<div className="sidebar-empty"><Files size={22}/><span>导入的文件会显示在这里</span></div>}</nav>
      <div className="sidebar-tools"><button onClick={()=>setModal('settings')}><Settings2 size={16}/>阅读与导入设置</button><button onClick={()=>setModal('help')}><CircleHelp size={16}/>使用说明</button></div>
    </aside>
    <main ref={mainRef} className="main-area">
      <header className="topbar"><div className="breadcrumbs">{!navExpanded&&<button ref={expandNavRef} className="sidebar-toggle expand-nav" aria-label="展开文件栏" title="展开文件栏" aria-expanded={false} aria-controls="file-navigation" onClick={()=>setNavOpen(true)}><ChevronRight aria-hidden="true" size={18} strokeWidth={2.4}/><span>展开文件栏</span></button>}<strong>数据工作台</strong></div><div className="file-toolbar" role="toolbar" aria-label="文件操作"><button onClick={chooseFile} disabled={Boolean(busy)}><Plus size={15}/>导入文件</button><button disabled={!data||Boolean(busy)} onClick={()=>setModal('operations')} title="合并、去重、关联"><Combine size={15}/>整理数据</button></div><span className="local-badge"><LockKeyhole size={13}/>本地处理</span></header>
      {notice&&<div role="status" className="notice"><Check size={15}/><span>{notice.text}</span><button className="icon-button" aria-label="关闭提示" onClick={()=>setNotice(null)}><X size={13}/></button></div>}
      {error&&<div role="alert" className="error-banner">{error}<button className="text-button" onClick={()=>setError('')}>关闭提示</button></div>}
      {busy&&<div role="status" className="busy-banner"><span className="spinner"/>{busy}{!savingFiles&&<button onClick={()=>controller.current?.abort()}>取消处理</button>}</div>}
      {!data?<section className="welcome">
        <h1>打开文件，开始读表</h1><p className="welcome-copy">导入 CSV、TSV 或 Excel 文件。文件只在当前浏览器内处理。</p>
        <div className="drop-zone" onClick={chooseFile} role="button" tabIndex={0} aria-label="拖入或选择文件" onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();chooseFile()}}}><span className="upload-icon"><Upload size={26}/></span><h2>拖入 CSV、TSV 或 Excel 文件</h2><p>可一次拖入或选择多个文件，导入后在文件栏切换。</p><span className="import-limit">单文件 ≤ 50 MB / 20 万行 · 支持 .xlsx 和 .xls</span></div>
        <div className="demo-entry"><span>想先看看效果？</span><button className="text-button" onClick={()=>addData(demoDatasets())}>查看合成示例<ArrowRight size={15}/></button></div>
        <div className="welcome-hints"><span>点单元格，看完整值</span><span>时间戳一键转日期</span><span>多文件合并、去重、关联</span></div>
        <p className="welcome-footer"><ShieldCheck size={14}/>导入的文件保存在当前浏览器，无需上传。</p>
      </section>:<div className="workspace-body">
        <section className="dataset-workspace" onPointerDown={e=>{if(activeCell&&e.target instanceof Element&&!e.target.closest('.cell-inspector,.data-table td:not(.row-control)'))setActiveCell(null)}} onKeyDown={e=>{if(e.key==='Escape'&&activeCell)setActiveCell(null)}}>
          <div className="dataset-header"><h1>{data.name}</h1><div className="dataset-meta"><span>{data.rows.length.toLocaleString()} 条记录</span><i/><span>{data.columns.length} 个字段</span>{data.generated&&<span className="tag">整理结果</span>}</div></div>
          {data.summary&&<p className="result-summary">{data.summary}</p>}
          {data.issues.length>0&&<details className="issues"><summary>{data.issues.length} 项导入提示 · 数据已保留，请检查</summary>{data.issues.map((s,i)=><p key={i}>{s}</p>)}</details>}
          <div className="data-toolbar"><label className="search-input"><Search size={16}/><input type="search" aria-label="搜索全部字段" placeholder="搜索全部字段…" value={view.search} onChange={e=>updateView({search:e.target.value,page:0})}/></label><button aria-label="筛选" onClick={()=>setModal('field-filter')}><FilterIcon size={15}/>筛选{view.hidden.length>0&&<span className="count">{data.columns.length-view.hidden.length}/{data.columns.length}</span>}</button><div className="time-controls"><button className={`time-toggle ${formatDates&&timeColumns?'is-on':''}`} aria-pressed={Boolean(formatDates&&timeColumns)} disabled={!timeColumns} title={timeColumns?`仅切换 ${timeColumns} 个时间字段的显示，不修改原值`:'未识别到时间列，普通数字和 ID 不会转换'} onClick={()=>setFormatDates(!formatDates)}><Clock3 size={15}/>{formatDates&&timeColumns?'日期 → 时间戳':'时间戳 → 日期'}</button>{timeColumns>0&&<span className="time-zone">{zoneLabel}</span>}</div><div className="secondary-tools" role="toolbar" aria-label="次级操作"><button onClick={()=>setModal('columns')}><Columns3 size={15}/>列设置</button><button className="icon-button" aria-label="切换表格密度" title="切换表格密度" onClick={()=>setDensity(old=>old==='comfortable'?'compact':'comfortable')}><LayoutList size={17}/></button><button disabled={!data||Boolean(busy)} onClick={()=>{setExportAll(false);setConfirmSensitive(false);setModal('export')}}><Download size={15}/>导出 CSV</button></div></div>
          {view.filters.length>0&&<div className="filters">{view.filters.map((f,i)=><div className="filter-row" key={i}><span className="filter-prefix">{i===0?'当':'且'}</span><select aria-label={`筛选字段 ${i+1}`} value={f.column} onChange={e=>updateView({filters:view.filters.map((x,j)=>j===i?{...x,column:Number(e.target.value),path:''}:x),page:0})}>{data.columns.map((c,j)=><option key={c.id} value={j}>{c.label}</option>)}</select><input aria-label={`JSON 路径 ${i+1}`} placeholder="JSON 路径（可选）" value={f.path} onChange={e=>updateView({filters:view.filters.map((x,j)=>j===i?{...x,path:e.target.value}:x),page:0})}/><select aria-label={`筛选条件 ${i+1}`} value={f.op} onChange={e=>updateView({filters:view.filters.map((x,j)=>j===i?{...x,op:e.target.value as Filter['op']}:x),page:0})}><option value="contains">包含</option><option value="equals">等于</option><option value="not">不等于</option><option value="empty">为空字符串</option><option value="missing">路径不存在</option><option value="gt">大于</option><option value="lt">小于</option></select>{!['empty','missing'].includes(f.op)&&<input aria-label={`筛选值 ${i+1}`} placeholder="输入比较值" value={f.value} onChange={e=>updateView({filters:view.filters.map((x,j)=>j===i?{...x,value:e.target.value}:x),page:0})}/>}<button className="icon-button" aria-label={`移除筛选 ${i+1}`} onClick={()=>updateView({filters:view.filters.filter((_,j)=>j!==i),page:0})}><X size={15}/></button></div>)}<button className="text-button" onClick={addValueFilter}>添加条件</button></div>}
          <div className="table-context"><div><span className="table-view-label"><Table2 size={15}/>表格</span><span className="context-separator"/><span>{stats?.empty ?? 0} 个空值</span><button className={`stat-toggle ${view.duplicatesOnly?'active':''}`} onClick={()=>updateView({duplicatesOnly:!view.duplicatesOnly,page:0})}>{stats?.duplicate ?? 0} 条可去重记录</button>{(view.search||view.filters.length||view.duplicatesOnly)?<button className="text-button" onClick={clearFilters}>清除条件</button>:null}</div><div><button className={`stat-toggle ${showRowControls?'active':''}`} aria-pressed={showRowControls} title="显示行号、详情和对比选项" onClick={()=>setShowRowControls(open=>!open)}>行操作</button>{view.selected.length>0?<><button disabled={view.selected.length!==2} onClick={()=>setModal('compare')}>对比 {view.selected.length} 条记录</button><button className="text-button" onClick={()=>updateView({selected:[]})}>清除选择</button></>:showRowControls&&<span className="muted">勾选两条记录可对比</span>}</div></div>
          <CellInspector anchor={activeCell?.anchor} cellKey={cellRow&&activeCell?`${data.id}:${cellRow.id}:${activeCell.column}`:'empty'} column={cellColumn} raw={cellRow&&activeCell?cellRow.cells[activeCell.column]:undefined} rowNumber={cellIndex+1} zone={zone} notify={notify} onClose={()=>setActiveCell(null)}/>
          {querying&&<div role="status" className="query-status">正在后台筛选…<button className="text-button" onClick={()=>{queryController.current?.abort();clearFilters()}}>重置筛选</button></div>}
          <DataTable data={data} rows={rows} showRowControls={showRowControls} zone={zone} density={density} hidden={view.hidden} pinned={view.pinned} widths={view.widths} selected={view.selected} active={detailId} sortColumn={view.sortColumn} descending={view.descending} onSort={i=>updateView({sortColumn:i,descending:view.sortColumn===i?!view.descending:false,page:0})} onWidth={(i,width)=>updateView({widths:{...view.widths,[i]:width}})} onSelect={id=>updateView({selected:view.selected.includes(id)?view.selected.filter(x=>x!==id):[...view.selected,id]})} onOpen={r=>{setActiveCell(null);setDetailId(r.id)}} page={view.page} setPage={page=>updateView({page})} formatDates={formatDates} activeCell={cellRow&&activeCell?activeCell:undefined} onCellSelect={(row,column,anchor)=>{setDetailId('');setActiveCell({datasetId:data.id,rowId:row.id,column,anchor})}}/>
        </section>
        {detail&&<RecordDetails key={detail.id} data={data} row={detail} rowNumber={rowNumbers.get(detail.id)} zone={zone} onClose={()=>setDetailId('')} notify={notify} formatDates={formatDates}/>}
      </div>}
    </main>
    {rename&&<Modal title="重命名文件" onClose={closeRename}>
      <form className="modal-body settings-grid" onSubmit={event=>{event.preventDefault();void renameFile()}}>
        <label>显示名称<input value={rename.value} required disabled={rename.pending} onChange={event=>setRename({...rename,value:event.target.value,error:undefined})}/></label>
        {rename.error&&<p className="form-hint" role="alert">{rename.error}</p>}
        <div className="modal-actions">
          <button type="button" onClick={closeRename} disabled={rename.pending}>取消</button>
          <button className="primary" type="submit" disabled={rename.pending||!rename.value.trim()}>保存名称</button>
        </div>
      </form>
    </Modal>}
    {modal==='operations'&&data&&<OperationsPanel datasets={datasets} activeId={data.id} zone={zone} onClose={closeModal} onCreate={d=>{addData([d]);setModal(null);notify('已生成新结果，原始文件保持不变')}}/>}
    {modal==='compare'&&data&&selectedRows.length===2&&<ComparePanel data={data} rows={selectedRows} rowNumbers={rowNumbers} onClose={closeModal}/>}
    {modal==='field-filter'&&data&&<Modal title="筛选" onClose={closeModal}>
      <div className="modal-body">
        <div className="field-filter-actions">
          <span>已显示 {data.columns.length-view.hidden.length} / {data.columns.length} 列</span>
          <button disabled={!view.hidden.length} onClick={()=>updateView({hidden:[]})}>全部显示</button>
          <button disabled={view.hidden.length===data.columns.length} onClick={()=>updateView({hidden:data.columns.map((_,index)=>index)})}>清空选择</button>
        </div>
        <div className="field-filter-list">
          {data.columns.map((column,index)=><label key={column.id}>
            <input type="checkbox" checked={!view.hidden.includes(index)} onChange={()=>toggleField(index)}/>
            <span>{column.label}</span>
          </label>)}
        </div>
        <div className="modal-actions">
          <button className="text-button" onClick={()=>{closeModal();if(!view.filters.length)addValueFilter()}}>按值筛选</button>
          <button className="primary" onClick={closeModal}>完成</button>
        </div>
      </div>
    </Modal>}
    {modal==='columns'&&data&&<Modal title="列设置" onClose={closeModal}><div className="modal-body"><p className="muted">隐藏只影响展示，不影响搜索、整理或导出。</p><div className="column-settings">{data.columns.map((c,i)=><div key={c.id}><label><input type="checkbox" checked={!view.hidden.includes(i)} onChange={()=>toggleField(i)}/><span>{c.label}<small>{stats?.columns[i].distinct} 个不同值 · {stats?.columns[i].empty} 个空值</small></span></label><label className="pin-choice"><input type="checkbox" checked={view.pinned.includes(i)} onChange={()=>updateView({pinned:view.pinned.includes(i)?view.pinned.filter(j=>j!==i):[...view.pinned,i]})}/>固定</label><input type="number" min={80} max={800} aria-label={`${c.label} 列宽`} value={view.widths[i]??defaultWidths[i]} onChange={e=>updateView({widths:{...view.widths,[i]:Math.max(80,Math.min(800,Number(e.target.value)||80))}})}/></div>)}</div><div className="modal-actions"><button onClick={()=>updateView({hidden:[],pinned:defaultView.pinned,widths:{}})}>恢复默认列</button><button className="primary" onClick={closeModal}>返回浏览</button></div></div></Modal>}
    {modal==='settings'&&<Modal title="阅读与导入设置" onClose={closeModal}><div className="modal-body settings-grid"><label>日期显示时区<select value={zone} onChange={e=>setZone(e.target.value)}><option value="Asia/Shanghai">北京时间 UTC+8</option><option value="UTC">UTC</option><option value="local">本机时区</option></select></label><label>表格密度<select value={density} onChange={e=>setDensity(e.target.value)}><option value="comfortable">舒适</option><option value="compact">紧凑</option></select></label><hr/><p className="muted">编码和分隔符只影响下一次 CSV / TSV 导入。</p><label>文件编码<select value={encoding} onChange={e=>setEncoding(e.target.value)}><option value="utf-8">UTF-8 / UTF-8 BOM（默认）</option><option value="gb18030">GB18030 / GBK</option><option value="utf-16le">UTF-16LE</option></select></label><label>字段分隔符<select value={delimiter} onChange={e=>setDelimiter(e.target.value)}><option value="">自动识别</option><option value=",">逗号</option><option value={'\t'}>制表符 Tab</option><option value=";">分号</option><option value="|">竖线</option></select></label><div className="modal-actions"><button className="primary" onClick={closeModal}>应用设置</button></div></div></Modal>}
    {modal==='export'&&data&&<Modal title="导出 CSV" onClose={closeModal}><div className="modal-body settings-grid"><label>导出范围<select aria-label="导出范围" value={exportAll?'all':'filtered'} onChange={e=>setExportAll(e.target.value==='all')}><option value="filtered">当前筛选结果 · {rows.length} 行</option><option value="all">全部记录 · {data.rows.length} 行</option></select></label><label className="check-row"><input type="checkbox" checked={safeExport} onChange={e=>setSafeExport(e.target.checked)}/>电子表格安全模式</label><p className="form-hint">安全模式会在可能被 Excel 当作公式的文本前加单引号。关闭时完全保留原值，打开文件前请确认来源可信。</p><label className="check-row"><input type="checkbox" checked={includeSource} onChange={e=>setIncludeSource(e.target.checked)}/>附带来源记录列</label>{data.columns.some(c=>c.sensitive)&&<label className="check-row sensitive-confirm"><input type="checkbox" checked={confirmSensitive} onChange={e=>setConfirmSensitive(e.target.checked)}/>我了解导出文件会包含未遮罩的敏感字段原值</label>}<p className="form-hint">所有列都会导出，包括已隐藏的列；日期和 JSON 使用原始值。UTF-8 BOM 编码。</p><div className="modal-actions"><button onClick={closeModal}>返回浏览</button><button className="primary" disabled={Boolean(busy)||querying||(data.columns.some(c=>c.sensitive)&&!confirmSensitive)} onClick={()=>void exportResult()}><Download size={15}/>下载 CSV</button></div></div></Modal>}
    {modal==='help'&&<Modal title="使用说明" onClose={closeModal}><div className="modal-body help-copy">
      <h3>从文件开始</h3><p>将导出的 CSV、TSV 或 Excel 文件拖到这里或点击顶部「导入文件」。Excel 使用首个非空行作为表头，多张工作表会在文件栏分别显示。导入的文件保存在当前浏览器，重新打开可继续查看。文件栏里可以改显示名称，也可以移除本地副本。</p>
      <p>在「筛选」里勾选要显示的字段，默认展示全部字段。需要按字段值筛行时，点击「按值筛选」。</p>
      <h3>读清每个单元格</h3><p>点击单元格，在旁边的浮窗中阅读和复制原值。方向键可切换选择，点击浮窗外或按 Esc 可关闭。JSON 默认按缩进和换行显示，也可切换预览或原文。内容较长时可以直接滚动。打开「行操作」后，点行号查看整行详情，勾选两条记录可比较差异，行号与当前表格一致。文件栏顶部可一键收起，左上角可再次展开，不影响当前筛选与选中位置。</p>
      <p>顶部「时间戳 → 日期」只切换识别到的时间列，再点即可还原。时区可在「阅读与导入设置」修改，导出仍保留原始时间戳。路径筛选支持 gameType、items[0].name 等形式。</p>
      <h3>整理后，再导出</h3><p>顶部「整理数据」支持追加合并、去重和关联。追加合并按同名列对齐；去重支持复合键；关联可以给原表补充字段。所有操作先预览，再生成新文件。原文件始终保留。</p>
      <h3>边界与提示</h3><p>单文件最多 50 MB、20 万行、1000 列，关联结果最多 20 万行。容量保护不是性能承诺；较大文件使用后台线程并可取消。空字符串、NULL、null、\\N 不会自动合并为同一种空值。CSV 无法恢复已丢失的数据库类型信息。</p>
      <p>敏感字段默认遮罩，单元格浮窗中的 JSON 敏感键也会隐藏，显式显示后才能复制原值。主动查看详情中的原始 JSON、复制或导出时仍可能包含敏感内容。没有自动打开 URL 或加载图片。</p>
      <p>内部托管平台会保留登录、设备与访问记录，但本应用不会把 CSV 内容上传到服务器。整个业务界面已排除平台站点缩略图采集。</p><p className="muted">示例全部为合成数据，与真实业务无关。</p>
    </div></Modal>}
  </div>
}
