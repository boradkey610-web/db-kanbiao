import Papa from 'papaparse'
import { parseTable } from './parse'

export function demoDatasets() {
  const fields = ['id','game_name','app_id','text_type','content_json','completed_request_payload','create_time','status','secret']
  const row = (id: string, name: string, app: string, type: string, text: string[], gameType: number, time: string) => [id,name,app,type,JSON.stringify(text),JSON.stringify({gameType,gameName:name,configurationText:'这是一份合成演示数据，所有操作仅在当前浏览器内完成。',tags:['休闲','探索']}),time,'1','demo-only-not-a-real-secret']
  const rows = [
    row('9223372036854775807','星际花园','demo_001','4',['你的星际花园已开花，回来看看吧！','新的星球等你探索。'],2,'1790000000000'),
    row('000002','云间邮局','demo_002','4',['一封来自云端的信，等你拆开。'],2,'1790000300000'),
    row('000003','纸上远行','demo_003','1',['把世界折进口袋。'],1,'1790000600000'),
    row('000004','微光森林','demo_004','2',['穿过森林，找到属于你的那束光。'],2,'1790000900000'),
    row('000005','海盐日记','demo_005','4',['今日海风有点甜。\n你的离线奖励已到账。'],2,'1790001200000'),
    row('000006','方块工坊','demo_006','2',['用一个方块，搭建你的想象。'],1,'1790001500000'),
  ]
  rows.push([...rows[5]])
  rows[4][7] = ''
  return [
    parseTable(Papa.unparse([fields,...rows]),'AI 文案 · 合成示例.csv'),
    parseTable('app_id,category,owner\ndemo_001,休闲探索,演示团队 A\ndemo_002,文字解谜,演示团队 B\ndemo_003,冒险,演示团队 A\ndemo_004,治愈,演示团队 B','游戏信息 · 合成示例.csv'),
  ]
}
