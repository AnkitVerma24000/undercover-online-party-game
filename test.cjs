const assert=require('node:assert/strict');
const {createGameServer}=require('./server.cjs');
async function main(){
  const server=createGameServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url=`http://127.0.0.1:${server.address().port}/api`;
  async function call(action,session={},extra={}){
    const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...session,...extra})});
    const data=await response.json();assert.equal(response.status,200,data.error);return data;
  }
  try{
    const first=await call('create',{}, {name:'Alex'}),sessions=[first.session];
    for(const name of ['Sam','Jo','Lee'])sessions.push((await call('join',{}, {code:first.session.code,name})).session);
    async function playToVote(settings){
      await call('start',sessions[0],settings);
      const views=await Promise.all(sessions.map(s=>call('state',s).then(r=>r.view)));
      assert(views.every(v=>v.phase==='reveal'&&v.self.role));
      assert(views.every(v=>v.players.every(p=>p.role===undefined)));
      for(const s of sessions)await call('ready',s);
      let v=(await call('state',sessions[0])).view;
      while(v.phase==='clues'){
        const index=v.players.findIndex(p=>p.id===v.clueTurn);
        v=(await call('clue',sessions[index],{text:`Clue ${index+1}`})).view;
      }
      assert.equal(v.phase,'vote');return views.map(v=>v.self);
    }
    const roles=await playToVote({undercoverCount:1,white:false,category:'food'});
    const undercover=roles.find(p=>p.role==='undercover').id;
    for(let i=0;i<sessions.length;i++){
      const target=roles[i].id===undercover?roles.find(p=>p.id!==undercover).id:undercover;
      await call('vote',sessions[i],{playerId:target});
    }
    let end=(await call('state',sessions[0])).view;
    assert.equal(end.phase,'end');assert.equal(end.winner,'civilians');assert.equal(end.games,1);
    assert(end.players.filter(p=>p.role==='civilian').every(p=>p.points===4));
    const roles2=await playToVote({undercoverCount:1,white:true,category:'random'});
    for(let i=0;i<sessions.length;i++)await call('vote',sessions[i],{playerId:roles2[(i+1)%roles2.length].id});
    let tied=(await call('state',sessions[0])).view;assert.equal(tied.phase,'result');assert.equal(tied.result.eliminated,null);
    await call('next',sessions[0]);
    let v=(await call('state',sessions[0])).view;
    while(v.phase==='clues'){
      const i=v.players.findIndex(p=>p.id===v.clueTurn);v=(await call('clue',sessions[i],{text:'Another clue'})).view;
    }
    const white=roles2.find(p=>p.role==='white'),other=roles2.find(p=>p.role!=='white');
    for(let i=0;i<sessions.length;i++)await call('vote',sessions[i],{playerId:roles2[i].id===white.id?other.id:white.id});
    const wi=roles2.findIndex(p=>p.id===white.id),civil=roles2.find(p=>p.role==='civilian');
    end=(await call('guess',sessions[wi],{text:civil.word})).view;
    assert.equal(end.phase,'end');assert.equal(end.winner,'white');assert.equal(end.games,2);
    console.log('Multiplayer room, clues, voting, tie, rematch, scoring and Mr. White checks passed.');
  }finally{await new Promise(resolve=>server.close(resolve))}
}
main().catch(e=>{console.error(e);process.exitCode=1});
