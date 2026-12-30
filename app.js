const app=document.getElementById('app'),notice=document.getElementById('notice');
const storageKey='undercover_online_session_v1';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title=value=>String(value||'').replace(/\b\w/g,c=>c.toUpperCase());
const roleName=role=>role==='white'?'Mr. White':title(role);
const findPlayer=(v,id)=>v.players.find(p=>p.id===id);
let session=null,view=null,busy=false,version=0,lastStage='',showWord=false,drafts={};
try{session=JSON.parse(sessionStorage.getItem(storageKey)||'null')}catch{}
const invited=new URL(location.href).searchParams.get('room')?.toUpperCase()||'';
if(invited&&session?.code!==invited)session=null;
function saveSession(value){session=value;try{value?sessionStorage.setItem(storageKey,JSON.stringify(value)):sessionStorage.removeItem(storageKey)}catch{}}
function setNotice(message=''){notice.textContent=message}
function setRoomUrl(code){const url=new URL(location.href);code?url.searchParams.set('room',code):url.searchParams.delete('room');history.replaceState(null,'',url)}
function stageKey(v){return `${v.code}:${v.phase}:${v.round}`}
async function request(action,extra={}){
  const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...(session||{}),...extra})});
  const data=await response.json();if(!response.ok){const e=new Error(data.error||'Request failed.');e.status=response.status;throw e}return data;
}
function acceptView(next){
  const key=stageKey(next),changed=key!==lastStage;
  if(changed){showWord=false;drafts={};lastStage=key}
  const different=JSON.stringify(view)!==JSON.stringify(next);view=next;
  if(different){render(changed);if(changed&&next.phase==='end')celebrate()}
}
function dropSession(message=''){
  saveSession(null);view=null;lastStage='';showWord=false;drafts={};setRoomUrl('');renderEntry();setNotice(message);
}
async function act(action,extra={}){
  if(busy)return;busy=true;version++;setNotice();
  try{
    const data=await request(action,extra);
    if(data.session){saveSession(data.session);setRoomUrl(data.session.code)}
    if(data.left){dropSession('You left the room.');return}
    if(data.view)acceptView(data.view);
  }catch(e){if(session&&(e.status===401||e.status===404))dropSession(e.message);else setNotice(e.message||'Could not connect. Try again.')}
  finally{busy=false}
}
async function poll(){
  if(!session||busy)return;const current=version;
  try{const data=await request('state');if(current!==version||busy)return;acceptView(data.view)}
  catch(e){if(current!==version)return;if(e.status===401||e.status===404)dropSession(e.message);else setNotice('Connection interrupted. Reconnecting…')}
}
function entryMarkup(){return `<div class="card"><p class="eyebrow">Online party game</p><h1>One word fits.<br><span class="accent">One player is bluffing.</span></h1><p class="muted">Create a room or join friends from anywhere. Each player uses their own device.</p><form data-form="entry" class="panel stack"><label>Your name<input id="playerName" name="name" maxlength="18" required autocomplete="nickname" placeholder="Player name" value="${esc(drafts.playerName||'')}"></label><button class="primary full" type="submit" name="mode" value="create">Create a room</button><hr class="divider"><label>Room code<input id="roomCode" name="code" maxlength="6" autocomplete="off" placeholder="ABC234" value="${esc(drafts.roomCode??invited)}"></label><button class="secondary full" type="submit" name="mode" value="join">Join room</button></form></div>`}
function renderEntry(){app.innerHTML=entryMarkup()}
function shareUrl(code){const url=new URL(location.href);url.search='';url.searchParams.set('room',code);return url.toString()}
function playerList(v){return `<ul class="list">${v.players.map(p=>`<li class="item ${p.out?'out':''}"><span><strong>${esc(p.name)}</strong>${p.id===v.self.id?' · you':''}</span>${p.id===v.host?'<small>Host</small>':''}${p.out?'<span class="tag">OUT</span>':''}${v.phase==='reveal'&&p.ready?'<span class="tag">READY</span>':''}${v.phase==='vote'&&p.voted?'<span class="tag">VOTED</span>':''}${v.phase==='lobby'&&v.self.host&&p.id!==v.self.id?`<button class="secondary small-button" data-action="remove" data-id="${esc(p.id)}">Remove</button>`:''}</li>`).join('')}</ul>`}
function standings(v,final=false){
  const sorted=v.players.map(p=>({...p,earned:p.earned||0})).sort((a,b)=>b.points-a.points||b.wins-a.wins||a.name.localeCompare(b.name));
  return `<div class="panel"><p class="eyebrow">Series scoreboard</p><ul class="list">${sorted.map((p,i)=>`<li class="item"><span><strong>${i+1}. ${esc(p.name)}</strong><small> · ${p.wins} win${p.wins===1?'':'s'}${final?` · +${p.earned} this game`:''}</small></span><span class="score">${p.points} pts</span></li>`).join('')}</ul><p class="muted" style="margin:10px 0 0;font-size:13px">1 point per voting round survived · 3 points for a team win</p></div>`;
}
function lobby(v){
  const max=Math.max(1,Math.min(4,v.players.length-2)),white=v.players.length>=4&&(drafts.white??v.settings.white);
  const under=Math.min(Number(drafts.undercoverCount||v.settings.undercoverCount)||1,Math.max(1,max-(white?1:0)));
  const category=drafts.category||v.settings.category;
  return `<div class="card"><p class="eyebrow">Private room</p><h2>Invite your group</h2><p class="muted">Share the code or link. Each person joins on their own device.</p><div class="panel"><div class="code">${esc(v.code)}</div><label class="share">Invite link<input id="shareLink" readonly value="${esc(shareUrl(v.code))}"></label><button class="secondary full" data-action="copy" style="margin-top:9px">Copy invite link</button></div><h3>Players · ${v.players.length}/12</h3>${playerList(v)}${v.self.host?`<form data-form="start" class="panel stack"><h3>Game settings</h3><label>Undercovers<select id="undercoverCount" name="undercoverCount">${Array.from({length:Math.max(1,max-(white?1:0))},(_,i)=>`<option value="${i+1}" ${i+1===under?'selected':''}>${i+1}</option>`).join('')}</select></label><label class="row" style="display:flex"><input id="white" type="checkbox" name="white" ${white?'checked':''}> Add Mr. White</label><label>Word category<select id="category" name="category">${['random',...v.categories].map(c=>`<option value="${esc(c)}" ${c===category?'selected':''}>${c==='random'?'Surprise me':title(c)}</option>`).join('')}</select></label><button class="primary full" ${v.players.length<3?'disabled':''}>Start game</button><small>At least 3 players and 2 civilians are required.</small></form>`:'<p class="muted" style="margin-top:14px">Waiting for the host to start.</p>'}<button class="secondary full" data-action="leave">Leave room</button></div>`;
}
function reveal(v){
  const self=v.self;
  return `<div class="card center"><p class="eyebrow">Secret card</p><h2>${self.ready?'You’re ready':'Your word awaits'}</h2>${self.ready?'<p class="muted">Waiting for everyone to finish revealing their card.</p>':`<div class="panel">${showWord?`<div class="role">${esc(roleName(self.role))}</div><div class="secret">${self.word?esc(self.word):'No word'}</div><p class="muted">${self.role==='white'?'Blend in and guess the civilians’ word if caught.':'Remember your word. Keep it secret.'}</p>`:'<div class="secret accent">◉</div><p class="muted">Tap when only you can see the screen.</p>'}<button class="secondary full" data-action="toggle-word">${showWord?'Hide card':'Reveal my card'}</button></div><button class="primary full" data-action="ready" ${showWord?'':'disabled'}>Hide & mark ready</button>`}<p class="muted" style="margin:14px 0 0">${v.players.filter(p=>p.ready).length}/${v.players.length} ready</p></div>`;
}
function clues(v){
  const turn=findPlayer(v,v.clueTurn),mine=v.clueTurn===v.self.id;
  return `<div class="card"><p class="eyebrow">Round ${v.round} · Clues</p><h2>${mine?'Your clue turn':`${esc(turn?.name||'Player')} is giving a clue`}</h2><p class="muted">Give one clue without saying your word.</p>${mine?`<form data-form="clue" class="panel stack"><label>Your clue<input id="clueText" name="text" maxlength="120" required placeholder="Type a clue" value="${esc(drafts.clueText||'')}"></label><button class="primary">Submit clue</button></form>`:''}<div class="panel"><h3>Clues so far</h3>${v.clues.length?`<ul class="list">${v.clues.map(c=>`<li class="item"><span><strong>${esc(c.name)}</strong><span class="clue">${esc(c.text)}</span></span></li>`).join('')}</ul>`:'<p class="muted">No clues yet.</p>'}</div><div class="row"><button class="secondary" data-action="toggle-word">${showWord?'Hide my word':'My word'}</button></div>${showWord?`<div class="panel"><div class="role">${esc(roleName(v.self.role))}</div><div class="secret">${esc(v.self.word||'No word')}</div></div>`:''}${standings(v)}${hostControls(v)}</div>`;
}
function vote(v){
  const targets=v.players.filter(p=>!p.out&&p.id!==v.self.id);
  return `<div class="card"><p class="eyebrow">Round ${v.round} · Private vote</p><h2>Who is undercover?</h2><p class="muted">Votes stay private until everyone has voted.</p>${v.self.out?'<p class="panel">You are out. Watch the vote.</p>':v.self.voted?'<p class="panel">Vote submitted. Waiting for the group.</p>':`<form data-form="vote" class="panel stack">${targets.map((p,i)=>`<label class="vote-option"><input type="radio" name="playerId" value="${esc(p.id)}" ${(drafts.voteId?drafts.voteId===p.id:i===0)?'checked':''}>${esc(p.name)}</label>`).join('')}<button class="primary">Cast vote</button></form>`}<p class="muted">${v.players.filter(p=>!p.out&&p.voted).length}/${v.players.filter(p=>!p.out).length} votes in</p>${hostControls(v)}</div>`;
}
function tally(v){
  if(!v.result)return '';
  const counts=v.result.counts.slice().sort((a,b)=>b.votes-a.votes),max=Math.max(1,...counts.map(c=>c.votes));
  return `<div class="panel tally-in"><h3>Vote tally</h3>${counts.map((c,i)=>`<div><div class="row spread"><strong>${esc(c.name)}</strong><small>${c.votes} vote${c.votes===1?'':'s'}</small></div><div class="bar"><i style="width:${100*c.votes/max}%;--delay:${i*.2}s"></i></div></div>`).join('')}</div>`;
}
function elimination(v){
  const e=v.result?.eliminated;if(!e)return '';
  return `<div class="elim-wrap"><div class="elim-shake"><div class="elim-flip"><div class="elim-face" aria-hidden="true"><strong>Role incoming…</strong></div><div class="elim-face elim-back"><span class="role-stamp ${e.role==='undercover'?'undercover':''}">${esc(roleName(e.role).toUpperCase())}</span></div></div></div></div>`;
}
function result(v){
  const r=v.result,e=r?.eliminated;
  return `<div class="card reveal-stage reveal-in"><p class="eyebrow">Round ${v.round} · Result</p><h2>${e?`${esc(e.name)} is out`:'It’s a tie'}</h2>${e?elimination(v):'<p class="muted">Nobody is eliminated.</p>'}${tally(v)}${v.phase==='guess'?(v.self.role==='white'&&v.self.out?`<form data-form="guess" class="panel stack"><h3>One last guess</h3><label>Guess the civilians’ word<input id="guessText" name="text" maxlength="120" required value="${esc(drafts.guessText||'')}"></label><button class="primary">Submit guess</button></form>`:'<p class="panel">Mr. White is making a final guess.</p>'):(v.self.host?'<button class="primary full" data-action="next">Next round</button>':'<p class="muted">Waiting for the host to continue.</p>')}${hostControls(v)}</div>`;
}
function end(v){const winners={civilians:'Civilians win!',undercover:'Undercover wins!',white:'Mr. White wins!'};
  return `<div class="card"><p class="eyebrow">Game complete</p><h2 class="accent">${winners[v.winner]||'Game over'}</h2>${v.result?.eliminated?`<p class="muted">${esc(v.result.eliminated.name)} was eliminated.</p>${elimination(v)}`:''}<p class="muted">Civilian word · ${esc(v.words?.[0])} &nbsp; / &nbsp; Undercover word · ${esc(v.words?.[1])}</p>${standings(v,true)}<div class="panel"><h3>Roles</h3>${v.players.map(p=>`<div class="item"><span>${esc(p.name)}</span><small>${esc(roleName(p.role))}</small></div>`).join('')}</div>${v.self.host?'<button class="primary full" data-action="rematch">Play rematch</button>':'<p class="muted">Waiting for the host to start a rematch.</p>'}${hostControls(v)}</div>`;
}
function hostControls(v){return v.self.host?'<button class="secondary full" data-action="lobby" style="margin-top:12px">Return everyone to lobby</button>':''}
function render(){
  if(!view){renderEntry();return}
  const active=document.activeElement,id=active?.id,selection=typeof active?.selectionStart==='number'?[active.selectionStart,active.selectionEnd]:null;
  const screens={lobby,reveal,clues,vote,result,guess:result,end};app.innerHTML=(screens[view.phase]||lobby)(view);
  const white=document.getElementById('white');if(white&&view.phase==='lobby')white.disabled=view.players.length<4;
  if(id){const el=document.getElementById(id);if(el){el.focus({preventScroll:true});if(selection&&el.setSelectionRange)try{el.setSelectionRange(...selection)}catch{}}}
}
function celebrate(){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  document.querySelector('.confetti')?.remove();const layer=document.createElement('div');layer.className='confetti';layer.setAttribute('aria-hidden','true');
  for(let i=0;i<65;i++){const p=document.createElement('i');p.style.left=`${Math.random()*100}%`;p.style.background=i%2?'var(--coral)':'var(--mint)';p.style.setProperty('--duration',`${2+Math.random()*2}s`);p.style.setProperty('--delay',`${Math.random()*.6}s`);p.style.setProperty('--drift',`${Math.random()*160-80}px`);layer.appendChild(p)}
  document.body.appendChild(layer);setTimeout(()=>layer.remove(),4800);
}
document.addEventListener('input',e=>{if(e.target.id)drafts[e.target.id]=e.target.type==='checkbox'?e.target.checked:e.target.value});
document.addEventListener('change',e=>{
  if(e.target.name==='playerId')drafts.voteId=e.target.value;
  if(e.target.id){drafts[e.target.id]=e.target.type==='checkbox'?e.target.checked:e.target.value;if(e.target.id==='white'&&view?.phase==='lobby')render()}
});
document.addEventListener('submit',e=>{
  const form=e.target;if(!form.dataset.form)return;e.preventDefault();const data=new FormData(form),kind=form.dataset.form;
  if(kind==='entry'){const mode=e.submitter?.value||'create';act(mode,{name:data.get('name'),...(mode==='join'?{code:data.get('code')}: {})})}
  else if(kind==='start')act('start',{undercoverCount:Number(data.get('undercoverCount')),white:data.has('white'),category:data.get('category')});
  else if(kind==='clue'||kind==='guess')act(kind,{text:data.get('text')});
  else if(kind==='vote')act('vote',{playerId:data.get('playerId')});
});
document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-action]');if(!button)return;const action=button.dataset.action;
  if(action==='toggle-word'){showWord=!showWord;render();return}
  if(action==='copy'){const input=document.getElementById('shareLink');try{await navigator.clipboard.writeText(input.value);setNotice('Invite link copied.')}catch{input.focus();input.select();setNotice('Copy the selected invite link.')}return}
  if(action==='lobby'&&!confirm('Return everyone to the lobby? The current game will be discarded.'))return;
  if(action==='rematch'){act('start',view.settings);return}
  act(action,action==='remove'?{playerId:button.dataset.id}:{});
});
renderEntry();if(session)poll();setInterval(poll,1500);
