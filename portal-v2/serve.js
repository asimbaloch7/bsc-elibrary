import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname;
    const name=path==='/'?'index.html':path.slice(1);
    if(!/^[a-zA-Z0-9_-]+\.(html|js|css)$/.test(name)){res.writeHead(404);return res.end('Not found');}
    const ext=name.slice(name.lastIndexOf('.'));
    const data=await readFile(new URL('./dist/'+name,import.meta.url));
    res.writeHead(200,{'Content-Type':types[ext],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Opener-Policy':'same-origin-allow-popups'});
    res.end(data);
  }catch{res.writeHead(404);res.end('Not found');}
}).listen(8080,'127.0.0.1',()=>console.log('Open http://localhost:8080/ (restart after source changes)'));
