const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {randomBytes,randomUUID,randomInt}=require('node:crypto');
const bank=require('./word-pairs.json');
const publicDir=__dirname;
const categories=Object.keys(bank);
const assets=new Map([['/','index.html'],['/index.html','index.html'],['/app.js','app.js'],['/app.css','app.css'],['/undercover-online-offline.html','undercover-online-offline.html']]);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
function shuffle(items){const a=items.slice();for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function fail(message,status=400){const e=new Error(message);e.status=status;throw e}
function cleanName(value){const name=String(value??'').trim().replace(/\s+/g,' ');if(!name||name.length>18)fail('Enter a name of 1–18 characters.');return name}
function active(room){return room.players.filter(p=>!p.out)}
function nextClues(room){
  room.phase='clues';room.clueOrder=shuffle(active(room).map(p=>p.id));room.clueAt=0;room.clues=[];room.votes=new Map();
}
function choosePair(room,category){
  const lists=category==='random'?categories:[category];
  const candidates=lists.flatMap(key=>(bank[key]||[]).map(words=>({key,words,id:JSON.stringify(words.map(w=>w.toLowerCase()).sort())})));
  if(!candidates.length)fail('Choose a valid word category.');
  let available=candidates.filter(p=>!room.usedPairs.has(p.id));
  if(!available.length){candidates.forEach(p=>room.usedPairs.delete(p.id));available=candidates}
  const pair=available[randomInt(available.length)];room.usedPairs.add(pair.id);return pair.words;
}
function startGame(room,body){
  if(!['lobby','end'].includes(room.phase))fail('Return to the lobby before starting again.');
  const n=room.players.length;if(n<3)fail('At least 3 players are needed.');
  const under=Number(body.undercoverCount),white=body.white===true,category=String(body.category||'random');
  if(!Number.isInteger(under)||under<1||under>4||under+(white?1:0)>n-2)fail('Leave at least two civilians.');
  if(category!=='random'&&!categories.includes(category))fail('Choose a valid word category.');
  room.pair=choosePair(room,category);room.settings={undercoverCount:under,white,category};
  const shuffled=shuffle(room.players),roles=new Map(shuffled.map((p,i)=>[p.id,i<under?'undercover':white&&i===under?'white':'civilian']));
  room.players.forEach(p=>{p.role=roles.get(p.id);p.out=false;p.ready=false;p.pending=0});
  room.phase='reveal';room.round=1;room.result=null;room.winner=null;room.clues=[];room.votes=new Map();room.clueOrder=[];room.clueAt=0;
}
function finishVote(room){
  const counts=new Map(active(room).map(p=>[p.id,0]));
  for(const id of room.votes.values())counts.set(id,(counts.get(id)||0)+1);
  const max=Math.max(...counts.values()),top=[...counts].filter(([,n])=>n===max).map(([id])=>id);
  const eliminated=top.length===1?room.players.find(p=>p.id===top[0]):null;
  if(eliminated)eliminated.out=true;
  active(room).forEach(p=>p.pending++);
  room.result={eliminated:eliminated?{id:eliminated.id,name:eliminated.name,role:eliminated.role}:null,
    counts:[...counts].map(([id,votes])=>({id,name:room.players.find(p=>p.id===id).name,votes})),guessCorrect:null};
  if(eliminated?.role==='white'){room.phase='guess';return}
  finishRound(room);
}
function finishRound(room,whiteWon=false){
  const alive=active(room),under=alive.filter(p=>p.role==='undercover').length;
  room.winner=whiteWon?'white':under===0?'civilians':alive.length<=2?'undercover':null;
  if(!room.winner){room.phase='result';return}
  const winningRole=room.winner==='civilians'?'civilian':room.winner;
  room.players.forEach(p=>{const won=p.role===winningRole;p.earned=p.pending+(won?3:0);p.points+=p.earned;if(won)p.wins++});
  room.games++;room.phase='end';
}
function publicView(room,me){
  const showRole=room.phase!=='lobby';
  const players=room.players.map(p=>({id:p.id,name:p.name,out:p.out||false,ready:p.ready||false,
    voted:room.phase==='vote'&&room.votes.has(p.id),points:p.points+(!['lobby','end'].includes(room.phase)?p.pending||0:0),wins:p.wins,
    ...(room.phase==='end'?{role:p.role,earned:p.earned||0}:{})}));
  const self={id:me.id,host:me.id===room.host,out:me.out||false,ready:me.ready||false,voted:room.votes.has(me.id),
    ...(showRole?{role:me.role,word:me.role==='civilian'?room.pair[0]:me.role==='undercover'?room.pair[1]:null}:{})};
  return {code:room.code,phase:room.phase,host:room.host,players,self,settings:room.settings,categories,round:room.round,
    games:room.games,clues:room.clues,clueTurn:room.phase==='clues'?room.clueOrder[room.clueAt]:null,
    result:['result','guess','end'].includes(room.phase)?room.result:null,winner:room.winner,
    ...(room.phase==='end'?{words:room.pair}:{})};
}
function createGameServer(){
  const rooms=new Map();
  function addPlayer(room,name){
    const player={id:randomUUID(),token:randomBytes(24).toString('hex'),name,points:0,wins:0,out:false,ready:false};
    room.players.push(player);return player;
  }
  function makeCode(){const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let code;do{code=Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join('')}while(rooms.has(code));return code}
  function api(body){
    const action=String(body.action||'');
    if(action==='create'){
      if(rooms.size>=250)fail('The game server is full. Try again later.',503);
      const name=cleanName(body.name),code=makeCode();
      const room={code,players:[],host:null,phase:'lobby',settings:{undercoverCount:1,white:false,category:'random'},
        round:0,games:0,clues:[],votes:new Map(),usedPairs:new Set(),result:null,winner:null,touched:Date.now()};
      const me=addPlayer(room,name);room.host=me.id;rooms.set(code,room);
      return {session:{code,token:me.token},view:publicView(room,me)};
    }
    const code=String(body.code||'').trim().toUpperCase(),room=rooms.get(code);
    if(!room)fail('Room not found. Check the code or create a new room.',404);
    if(action==='join'){
      if(room.phase!=='lobby')fail('This game has already started. Ask the host to return to the lobby.');
      if(room.players.length>=12)fail('This room already has 12 players.');
      const name=cleanName(body.name);if(room.players.some(p=>p.name.toLowerCase()===name.toLowerCase()))fail('That name is already in the room.');
      const me=addPlayer(room,name);room.touched=Date.now();return {session:{code,token:me.token},view:publicView(room,me)};
    }
    const me=room.players.find(p=>p.token===body.token);if(!me)fail('Your room session has ended. Join again.',401);
    room.touched=Date.now();
    const host=()=>{if(me.id!==room.host)fail('Only the host can do that.',403)};
    if(action==='state')return {view:publicView(room,me)};
    if(action==='leave'){
      if(room.phase!=='lobby')fail('The host must return to the lobby before players leave.');
      room.players=room.players.filter(p=>p!==me);
      if(!room.players.length)rooms.delete(code);else if(room.host===me.id)room.host=room.players[0].id;
      return {left:true};
    }
    if(action==='remove'){
      host();if(room.phase!=='lobby'||body.playerId===me.id)fail('Players can only be removed in the lobby.');
      room.players=room.players.filter(p=>p.id!==body.playerId);
    }else if(action==='lobby'){
      host();room.phase='lobby';room.winner=null;room.result=null;room.pair=null;room.clues=[];room.votes=new Map();room.round=0;
      room.players.forEach(p=>{p.out=false;p.ready=false;p.role=null;p.pending=0;p.earned=0});
    }else if(action==='start'){
      host();startGame(room,body);
    }else if(action==='ready'){
      if(room.phase!=='reveal')fail('The word reveal has ended.');
      me.ready=true;if(room.players.every(p=>p.ready))nextClues(room);
    }else if(action==='clue'){
      if(room.phase!=='clues'||room.clueOrder[room.clueAt]!==me.id)fail('It is not your clue turn.');
      const text=String(body.text||'').trim().replace(/\s+/g,' ');if(!text||text.length>120)fail('Enter a clue of 1–120 characters.');
      room.clues.push({playerId:me.id,name:me.name,text});room.clueAt++;
      if(room.clueAt===room.clueOrder.length){room.phase='vote';room.votes=new Map()}
    }else if(action==='vote'){
      if(room.phase!=='vote'||me.out||room.votes.has(me.id))fail('You cannot vote right now.');
      const target=active(room).find(p=>p.id===body.playerId&&p!==me);if(!target)fail('Choose another active player.');
      room.votes.set(me.id,target.id);if(room.votes.size===active(room).length)finishVote(room);
    }else if(action==='guess'){
      if(room.phase!=='guess'||me.role!=='white'||!me.out)fail('Only the eliminated Mr. White can guess.');
      const guess=String(body.text||'').trim().toLocaleLowerCase();if(!guess||guess.length>120)fail('Enter your guess.');
      const correct=guess===room.pair[0].trim().toLocaleLowerCase();room.result.guessCorrect=correct;finishRound(room,correct);
    }else if(action==='next'){
      host();if(room.phase!=='result')fail('The next round is not ready.');room.round++;room.result=null;nextClues(room);
    }else fail('Unknown action.');
    return {view:publicView(room,me)};
  }
  const server=http.createServer(async(req,res)=>{
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
    try{
      const url=new URL(req.url,'http://localhost');
      if(req.method==='POST'&&url.pathname==='/api'){
        let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>8192)fail('Request too large.',413)}
        let body;try{body=JSON.parse(raw)}catch{fail('Invalid request.')}
        if(!body||typeof body!=='object'||Array.isArray(body))fail('Invalid request.');
        send(200,api(body));return;
      }
      if(req.method==='GET'&&assets.has(url.pathname)){
        const file=assets.get(url.pathname),data=fs.readFileSync(path.join(publicDir,file));
        res.writeHead(200,{'Content-Type':types[path.extname(file)],'Cache-Control':'no-cache'});res.end(data);return;
      }
      send(404,{error:'Not found.'});
    }catch(e){send(e.status||500,{error:e.status?e.message:'Something went wrong.'})}
  });
  const cleanup=setInterval(()=>{const cutoff=Date.now()-6*60*60*1000;for(const [code,room] of rooms)if(room.touched<cutoff)rooms.delete(code)},60000);cleanup.unref();
  server.on('close',()=>clearInterval(cleanup));return server;
}
if(require.main===module){const port=Number(process.env.PORT)||10000;createGameServer().listen(port,'0.0.0.0',()=>console.log(`Undercover Online is listening on port ${port}`))}
module.exports={createGameServer};

