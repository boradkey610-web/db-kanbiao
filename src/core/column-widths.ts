import type { Dataset } from './types'

export function columnWidths(data:Dataset):number[] {
  const sampleCount=Math.min(data.rows.length,100)
  const sample=Array.from({length:sampleCount},(_,i)=>data.rows[Math.floor(i*data.rows.length/sampleCount)])
  const pixels=(value:string)=>Array.from(value.slice(0,32)).reduce((width,char)=>width+(char.charCodeAt(0)>127?14:8),0)

  return data.columns.map((column,i)=>{
    const header=pixels(column.label)+48
    const estimates=column.sensitive?[]:sample.map(row=>row.cells[i]).filter(Boolean).map(pixels).sort((a,b)=>a-b)
    const typical=estimates[Math.floor((estimates.length-1)*0.75)]??0
    const minimum=column.kind==='time'?172:80
    return Math.min(240,Math.max(minimum,header,typical+28))
  })
}
