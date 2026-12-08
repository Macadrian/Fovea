'use strict';
// End-to-end walk of the UX MCP over stdio. Opens a separate Fspy test window for a few seconds.
// node verify-mcp.js <path\to\fSpy.exe> <screenshot dir> <test projects dir>
const {spawn}=require('child_process'),fs=require('fs'),path=require('path');
const [exe,out,projects]=process.argv.slice(2);
const srv=spawn(exe,[path.join(path.dirname(exe),'resources','fspy-ux-mcp.js')],{env:Object.assign({},process.env,{ELECTRON_RUN_AS_NODE:'1',FSPY_UX_PROJECTS:projects}),stdio:['pipe','pipe','inherit']});
let buf='',id=0;const waits=new Map();
srv.stdout.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\n'))>=0){const m=JSON.parse(buf.slice(0,i));buf=buf.slice(i+1);waits.get(m.id)(m);}});
const rpc=(method,params)=>new Promise(r=>{const n=++id;waits.set(n,r);srv.stdin.write(JSON.stringify({jsonrpc:'2.0',id:n,method,params})+'\n');});
const tool=async(name,args)=>{const t0=Date.now();const r=await rpc('tools/call',{name,arguments:args||{}});const res=r.result;
  const txt=(res.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('\n');
  console.log(`\n### ${name} ${JSON.stringify(args||{})} (${Date.now()-t0} ms)${res.isError?' ERROR':''}\n`+txt.slice(0,1400));
  (res.content||[]).filter(c=>c.type==='image').forEach((c,k)=>{const f=path.join(out,`mcp-${name}-${id}.png`);fs.writeFileSync(f,Buffer.from(c.data,'base64'));console.log('image -> '+f);});
  return res;};
(async()=>{
  const init=await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'test',version:'0'}});
  console.log('init:',JSON.stringify(init.result.serverInfo),init.result.protocolVersion);
  srv.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
  console.log('tools:',(await rpc('tools/list')).result.tools.map(t=>t.name).join(', '));
  await tool('fspy_get_state');
  await tool('fspy_list_test_projects');
  await tool('fspy_set_tool',{tool:'validate'});
  await tool('fspy_open_test_project',{project:'nope'});
  await tool('fspy_open_test_project',{project:'example'});
  await tool('fspy_screenshot',{max_width:1000});
  await tool('fspy_set_tool',{tool:'resize_box'});
  await tool('fspy_set_guide',{size:[0,1,1]});
  await tool('fspy_set_guide',{center:[0,0,0.5],size:[3,2,1]});
  await tool('fspy_screenshot',{max_width:1000});
  await tool('fspy_open_test_project',{project:'fixture-box.fspy'});
  await tool('fspy_set_tool',{tool:'move_guide'});
  await tool('fspy_screenshot',{max_width:1000});
  await tool('fspy_close_test_instance');
  srv.stdin.end();
})().catch(e=>{console.error(e);process.exit(1);});
