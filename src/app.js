import * as F from './fb.js';
import {$,esc,ROLES,NEEDS_COM,NEEDS_COUNTRY,STATUS,AWARD_TYPES,fullName,countriesOf,toast,fmtDate,fmtRange,errMsg,mapImport} from './util.js';
import {COUNTRIES,isoOf,flagUrl,SC15} from './countries.js';
import * as Badges from './badges.js';

const app=$('#app');
const S={user:null,profile:null,authReady:false,site:false,blocked:false,adm:null,
  home:null,myConfs:null,myApps:null,
  cid:null,conf:null,coms:[],apps:[],awards:[],results:null,myApp:null,admin:false,loadErr:null,
  ui:{q:'',fs:'',fr:'',fc:'',open:null,panel:null,arm:null,editCom:null,importRows:null,busy:false},pending:false};
let subs=[],subsKey='';
const clearSubs=()=>{subs.forEach(u=>u());subs=[];subsKey=''};

/* ---------- routing ---------- */
function parse(){
  const p=location.hash.replace(/^#\/?/,'').split('/').filter(Boolean);
  if(!p.length)return {v:'home'};
  if(p[0]==='c'&&p[1]){if(p[2]==='manage')return {v:'manage',cid:p[1],tab:p[3]||'overview'};return {v:'conf',cid:p[1],sec:p[2]||'about'}}
  if(p[0]==='join')return {v:'join',cid:p[1],code:p[2]};
  if(p[0]==='admin')return {v:'admin',tab:p[1]};
  return {v:p[0]};
}
const go=h=>{location.hash=h};
addEventListener('hashchange',()=>{S.ui={...S.ui,q:'',open:null,panel:null,arm:null,editCom:null,importRows:null};route();scrollTo(0,0)});

function route(){
  const r=parse();
  if(r.cid&&r.cid!==S.cid){clearSubs();Object.assign(S,{cid:r.cid,conf:null,coms:[],apps:[],awards:[],results:null,myApp:null,admin:false,loadErr:null});Badges.reset()}
  if(r.cid)watchConf(r.cid);else if(S.cid){clearSubs();S.cid=null;S.conf=null}
  if(r.v==='home'&&!S.home)loadHome();
  if(r.v==='me'&&S.user)loadMe();
  if(r.v==='admin'&&S.site&&!S.adm)loadAdmin();
  if(r.v==='join'&&S.user)join(r);
  render();
}

/* ---------- data ---------- */
function loadHome(){
  S.home='loading';
  F.getDocs(F.query(F.C('conferences'),F.where('published','==',true),F.limit(200))).then(s=>{
    S.home=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>String(a.startDate||'9').localeCompare(String(b.startDate||'9')));render()
  }).catch(e=>{S.home=[];S.homeErr=errMsg(e);render()});
}
async function loadMe(){
  const uid=S.user.uid;
  try{
    const [mine,apps]=await Promise.all([F.getDocs(F.query(F.C('conferences'),F.where('admins','array-contains',uid))),F.getDocs(F.C(`users/${uid}/myApps`))]);
    S.myConfs=mine.docs.map(d=>({id:d.id,...d.data()}));
    S.myApps=await Promise.all(apps.docs.map(async d=>{const m=d.data();let a=null,res=null;
      try{a=(await F.getDoc(F.D(`conferences/${m.cid}/applications/${uid}`))).data()}catch{}
      try{res=(await F.getDoc(F.D(`conferences/${m.cid}/public/results`))).data()}catch{}
      return {...m,app:a,res}}));
  }catch(e){toast(errMsg(e));S.myConfs=S.myConfs||[];S.myApps=S.myApps||[]}
  render();
}
function watchConf(cid){
  const admin=!!(S.user&&S.conf?.admins?.includes(S.user.uid));
  const key=cid+'|'+(S.user?.uid||'')+'|'+admin;
  if(subsKey===key)return;
  clearSubs();subsKey=key;S.admin=admin;
  const err=e=>{if(e?.code==='permission-denied'&&!S.conf){S.loadErr='missing'}else console.warn(e);render()};
  subs.push(F.onSnapshot(F.D('conferences/'+cid),s=>{
    S.conf=s.exists()?{id:s.id,...s.data()}:null;S.loadErr=s.exists()?null:'missing';
    const nowAdmin=!!(S.user&&S.conf?.admins?.includes(S.user.uid));
    if(nowAdmin!==S.admin){setTimeout(()=>watchConf(cid));}
    render();
  },err));
  subs.push(F.onSnapshot(F.query(F.C(`conferences/${cid}/committees`),F.orderBy('order')),s=>{S.coms=s.docs.map(d=>({id:d.id,...d.data()}));render()},()=>{}));
  subs.push(F.onSnapshot(F.D(`conferences/${cid}/public/results`),s=>{S.results=s.exists()?s.data():null;render()},()=>{}));
  if(admin){
    subs.push(F.onSnapshot(F.C(`conferences/${cid}/applications`),s=>{S.apps=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.submittedAt||0)-(a.submittedAt||0));render()},()=>{}));
    subs.push(F.onSnapshot(F.query(F.C(`conferences/${cid}/awards`),F.orderBy('at')),s=>{S.awards=s.docs.map(d=>({id:d.id,...d.data()}));render()},()=>{}));
    subs.push(F.onSnapshot(F.C(`conferences/${cid}/badges`),s=>{Badges.setDesigns(s.docs.map(d=>({id:d.id,...d.data()})));render()},()=>{}));
  }else if(S.user){
    subs.push(F.onSnapshot(F.D(`conferences/${cid}/applications/${S.user.uid}`),s=>{S.myApp=s.exists()?s.data():null;render()},()=>{}));
  }
}
async function save(path,data,mode='update'){
  try{
    if(mode==='set')await F.setDoc(F.D(path),data);
    else if(mode==='merge')await F.setDoc(F.D(path),data,{merge:true});
    else if(mode==='delete')await F.deleteDoc(F.D(path));
    else await F.updateDoc(F.D(path),data);
    return true;
  }catch(e){toast(errMsg(e));return false}
}
const dayStart=d=>d?new Date(d+'T00:00:00').getTime():0, dayEnd=d=>d?new Date(d+'T23:59:59').getTime():0;
const defaultRoles=()=>Object.fromEntries(ROLES.map(r=>[r,{open:true,from:'',to:'',opensAt:0,closesAt:0}]));
function roleState(c,r){const x=c?.roles?.[r];if(!x)return c?.open?'open':'closed';if(!x.open)return 'closed';const n=Date.now();if(x.opensAt&&n<x.opensAt)return 'soon';if(x.closesAt&&n>x.closesAt)return 'ended';return 'open'}
const openRoles=c=>ROLES.filter(r=>roleState(c,r)==='open');
function roleLine(c,r){const x=c.roles?.[r]||{},st=roleState(c,r);
  return st==='open'?(x.to?`Open until ${fmtDate(x.to)}`:'Open'):st==='soon'?`Opens ${fmtDate(x.from)}`:'Closed'}
function roleTable(c){return `<div class="roles">${ROLES.map(r=>{const st=roleState(c,r);return `<div><b>${r}</b><span class="pill ${st==='open'?'Accepted':st==='soon'?'Waitlisted':''}">${esc(roleLine(c,r))}</span></div>`}).join('')}</div>`}
const comById=id=>S.coms.find(c=>c.id===id);
const comLabel=x=>{const c=comById(x);return c?(c.abbr||c.name):x};
const appById=id=>S.apps.find(a=>a.id===id);
const flagImg=(country,cls='fl')=>{const c=isoOf(country);return c?`<img class="${cls}" src="${flagUrl(c)}" alt="" loading="lazy">`:''};

/* ---------- render ---------- */
function render(){
  const a=document.activeElement;
  if(a&&app.contains(a)&&/^(INPUT|TEXTAREA)$/.test(a.tagName)&&!['checkbox','file','color','radio'].includes(a.type)){S.pending=true;return}
  S.pending=false;
  if(!S.ui.noRead&&S.conf&&S.ui.qdFor===S.cid&&document.querySelector('.qrow'))readQDraft();S.ui.noRead=0;
  header();
  const r=parse();
  if(r.v==='manage'&&r.tab==='badges'&&S.admin&&Badges.mounted()){Badges.refresh(ctx());return}
  const V=S.blocked&&!['home','login','signup','conf'].includes(r.v)?blockedView:({home,login,signup:login,me,new:newConf,conf:confPage,manage,join:joinView,admin:adminView}[r.v]||notFound);
  app.innerHTML=V(r);
  if(r.v==='manage'&&r.tab==='badges'&&S.admin)Badges.mount($('#badgeRoot'),ctx());
}
app.addEventListener('focusout',()=>setTimeout(()=>{if(S.pending)render()},0));
/* ---------- site owner ---------- */
async function loadAdmin(){
  S.adm='loading';
  try{
    const [cs,us,bl,be]=await Promise.all(['conferences','users','blocked','blockedEmails'].map(n=>F.getDocs(F.C(n))));
    const m=s=>s.docs.map(d=>({id:d.id,...d.data()}));
    S.adm={confs:m(cs).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)),users:m(us).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)),blocked:m(bl),emails:m(be)};
  }catch(e){S.adm={err:errMsg(e)}}
  render();
}
const isBlockedU=(u)=>S.adm.blocked.some(b=>b.id===u.id)||S.adm.emails.some(b=>b.id===String(u.email||'').toLowerCase());
function adminView(r){
  if(!S.user)return needLogin('Sign in with the site owner account.');
  if(!S.site)return `<section class="band"><div class="wrap narrow"><h2>Site owner only</h2><p>This page is for the people who run EGMUN.</p>
    <p class="muted small">To make this account a site owner: in Firebase, open Firestore Database, Data, click <b>Start collection</b>, name it <code>siteAdmins</code>, set the Document ID to the code below, add a field <code>name</code> with your name, and save. Then reload this page.</p>
    <p><b>Your account code:</b> <code>${esc(S.user.uid)}</code> <button class="btn sm" data-act="copyUid">Copy</button></p></div></section>`;
  const A=S.adm,tab=r.tab||'organizers';
  if(!A||A==='loading')return '<section class="band"><div class="wrap"><p class="muted">Loading…</p></div></section>';
  if(A.err)return `<section class="band"><div class="wrap"><h2>Site owner</h2><p class="notice">${esc(A.err)}</p><p class="muted small">If this says permission denied, the security rules in Firebase may need updating.</p></div></section>`;
  const U=Object.fromEntries(A.users.map(u=>[u.id,u]));
  const tabs=[['organizers',`Organizers (${A.confs.length})`],['users',`Everyone (${A.users.length})`],['blocked',`Blocked (${A.blocked.length+A.emails.filter(e=>!A.blocked.some(b=>String(b.email||'').toLowerCase()===e.id)).length+A.confs.filter(c=>c.siteBlocked).length})`]];
  let h='';
  if(tab==='organizers'){
    h=`<div class="row" style="margin-bottom:14px"><button class="btn sm" data-act="admExport" data-v="organizers">Copy as spreadsheet</button><button class="btn sm ghost" data-act="admReload">Refresh</button></div>
    <table class="stack"><thead><tr><th>Conference</th><th>Organizer</th><th>Contact</th><th>Status</th><th></th></tr></thead><tbody>${A.confs.map(c=>{const o=U[c.ownerId]||{};const team=Object.keys(c.team||{}).length;return `<tr>
      <td><b><a href="#/c/${esc(c.id)}">${esc(c.name)}</a></b><br><span class="muted small">${esc(fmtRange(c.startDate,c.endDate))}${c.city?' · '+esc(c.city):''}${c.createdAt?' · created '+esc(new Date(c.createdAt).toLocaleDateString()):''}</span></td>
      <td>${esc(fullName(o)||c.team?.[c.ownerId]?.name||'Unknown')}<br><span class="muted small">${esc(o.school||'')}${team>1?` · team of ${team}`:''}</span></td>
      <td>${o.email?`<a href="mailto:${esc(o.email)}">${esc(o.email)}</a>`:''}<br>${o.phone?`<a href="tel:${esc(o.phone)}">${esc(o.phone)}</a>`:'<span class="muted small">No phone</span>'}</td>
      <td>${c.siteBlocked?'<span class="pill Rejected">Blocked</span>':c.published?'<span class="pill Accepted">Listed</span>':'<span class="pill">Not listed</span>'}</td>
      <td>${c.siteBlocked?`<button class="btn sm" data-act="admConf" data-id="${esc(c.id)}" data-v="0">Unblock</button>`:`<button class="btn sm ${S.ui.arm==='bc'+c.id?'hot':''}" data-act="admConf" data-id="${esc(c.id)}" data-v="1">${S.ui.arm==='bc'+c.id?'Click again to block':'Block conference'}</button>`}</td></tr>`}).join('')||'<tr><td colspan="5" class="muted">No conferences yet.</td></tr>'}</tbody></table>`;
  }
  if(tab==='users'){
    const q=S.ui.q.toLowerCase();const list=A.users.filter(u=>!q||[fullName(u),u.email,u.school,u.phone].join(' ').toLowerCase().includes(q));
    const orgs=new Set(A.confs.flatMap(c=>c.admins||[]));
    h=`<div class="row" style="margin-bottom:14px"><input type="search" id="admQ" placeholder="Search name, email, school" value="${esc(S.ui.q)}" style="max-width:320px"><button class="btn sm" data-act="admExport" data-v="users">Copy as spreadsheet</button><span class="muted small">${list.length} shown</span></div>
    <table class="stack"><thead><tr><th>Name</th><th>Contact</th><th>School</th><th></th></tr></thead><tbody>${list.map(u=>{const bl=isBlockedU(u);return `<tr>
      <td><b>${esc(fullName(u)||'No name')}</b>${orgs.has(u.id)?' <span class="pill">Organizer</span>':''}${bl?' <span class="pill Rejected">Blocked</span>':''}<br><span class="muted small">${u.createdAt?'Joined '+esc(new Date(u.createdAt).toLocaleDateString()):''}</span></td>
      <td>${u.email?`<a href="mailto:${esc(u.email)}">${esc(u.email)}</a>`:''}<br>${esc(u.phone||'')}</td>
      <td>${esc(u.school||'')}${u.grade?`<br><span class="muted small">${esc(u.grade)}</span>`:''}</td>
      <td>${u.id===S.user.uid?'<span class="muted small">You</span>':bl?`<button class="btn sm" data-act="admUnblockU" data-id="${esc(u.id)}">Unblock</button>`:`<button class="btn sm ${S.ui.arm==='bu'+u.id?'hot':''}" data-act="admBlockU" data-id="${esc(u.id)}">${S.ui.arm==='bu'+u.id?'Click again to block':'Block'}</button>`}</td></tr>`}).join('')||'<tr><td colspan="4" class="muted">Nobody found.</td></tr>'}</tbody></table>`;
  }
  if(tab==='blocked'){
    const bc=A.confs.filter(c=>c.siteBlocked);
    h=`<div class="card" style="margin-bottom:18px"><h3>Block an email address</h3><p class="muted small">Stops anyone using this email from applying, organizing or editing anything, even if they make a new account with it.</p>
      <form class="row" id="blockEmailForm"><input name="email" type="email" required placeholder="name@example.com" style="max-width:320px"><input name="reason" placeholder="Reason (only you see this)" style="max-width:280px"><button class="btn hot" type="submit">Block</button></form></div>
    <h3>Blocked people</h3>${A.blocked.length||A.emails.length?`<table><tbody>${[...A.blocked.map(b=>({...b,k:'u'})),...A.emails.filter(e=>!A.blocked.some(b=>String(b.email||'').toLowerCase()===e.id)).map(b=>({...b,email:b.id,k:'e'}))].map(b=>`<tr><td><b>${esc(b.name||b.email)}</b><br><span class="muted small">${esc(b.email||'')}${b.reason?' · '+esc(b.reason):''}${b.at?' · '+esc(new Date(b.at).toLocaleDateString()):''}</span></td><td style="text-align:right"><button class="btn sm" data-act="${b.k==='u'?'admUnblockU':'admUnblockE'}" data-id="${esc(b.id)}">Unblock</button></td></tr>`).join('')}</tbody></table>`:'<p class="muted">Nobody is blocked.</p>'}
    <h3 style="margin-top:26px">Blocked conferences</h3>${bc.length?`<table><tbody>${bc.map(c=>`<tr><td><b>${esc(c.name)}</b></td><td style="text-align:right"><button class="btn sm" data-act="admConf" data-id="${esc(c.id)}" data-v="0">Unblock</button></td></tr>`).join('')}</tbody></table>`:'<p class="muted">No conferences are blocked.</p>'}`;
  }
  return `<section class="band"><div class="wrap"><h2>Site owner</h2><p class="muted">Everything on EGMUN. Only site owners can see this page.</p></div></section>
  <div class="subnav"><div class="wrap scroll">${tabs.map(([k,l])=>`<a href="#/admin/${k}" ${tab===k?'aria-current="page"':''}>${l}</a>`).join('')}</div></div>
  <section class="band"><div class="wrap">${h}</div></section>`;
}
const blockedView=()=>`<section class="band"><div class="wrap narrow"><h2>This account has been blocked</h2><p>You can no longer apply to or organize conferences on EGMUN. If you think this is a mistake, contact the EGMUN team.</p><p><button class="btn" data-act="signout">Sign out</button></p></div></section>`;
function header(){
  const u=S.user;
  $('#nav').innerHTML=`<a href="#/">Conferences</a><a href="#/new">Organize</a>${u?`${S.site?'<a href="#/admin">Site owner</a>':''}<a href="#/me">My account</a>`:`<a href="#/login" class="btn sm pri">Sign in</a>`}`;
}
const notFound=()=>`<section class="band"><div class="wrap"><h2>Page not found</h2><p><a href="#/">Back to conferences</a></p></div></section>`;
const needLogin=msg=>`<section class="band"><div class="wrap narrow"><h2>Sign in first</h2><p>${esc(msg)}</p><p><a class="btn pri" href="#/login">Sign in or create an account</a></p></div></section>`;

function home(){
  const list=Array.isArray(S.home)?S.home:[];const q=S.ui.q.toLowerCase();
  const shown=list.filter(c=>!q||[c.name,c.city,c.venue,c.theme].join(' ').toLowerCase().includes(q));
  return `<section class="hero"><div class="wrap">
    <h1>Model UN conferences, run in one place</h1>
    <p>Find a conference and apply in minutes. Or create your own: committees, applications, allocations, awards and printed badges.</p>
    <div class="row"><a class="btn pri" href="#/new">Organize a conference</a><a class="btn ghost on-dark" href="#list">Browse conferences</a></div>
    ${DESK}
  </div></section>
  <section class="band" id="list"><div class="wrap">
    <div class="row between"><h2>Upcoming conferences</h2><input id="homeQ" class="search" placeholder="Search by name or city" value="${esc(S.ui.q)}"></div>
    ${S.home==='loading'||S.home===null?'<p class="muted">Loading…</p>':S.homeErr?`<p class="notice">${esc(S.homeErr)}</p>`:''}
    ${Array.isArray(S.home)&&!shown.length?'<p class="muted">No conferences listed yet. Be the first to organize one.</p>':''}
    <div class="grid">${shown.map(confCard).join('')}</div>
  </div></section>`;
}
function confCard(c){
  return `<a class="ccard" href="#/c/${esc(c.id)}" style="--cc:${esc(c.color||'#1b4fb3')}"><div class="ccard-top"><b>${esc(c.name)}</b>${c.theme?`<span>${esc(c.theme)}</span>`:''}</div>
  <div class="ccard-body"><span>${esc(fmtRange(c.startDate,c.endDate)||'Dates to be announced')}</span><span class="muted">${esc([c.venue,c.city].filter(Boolean).join(', '))}</span>
  <span class="pill ${openRoles(c).length?'Accepted':''}">${openRoles(c).length?(openRoles(c).length===ROLES.length?'Applications open':'Open for: '+openRoles(c).join(', ')):'Applications closed'}</span></div></a>`;
}
const DESK=`<svg class="desk" viewBox="0 0 1000 170" role="img" aria-label="Country placards on a committee desk"><defs><linearGradient id="dk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f3a8a"/><stop offset="1" stop-color="#0a2a66"/></linearGradient><g id="pc"><path d="M0 92 L14 0 H176 L190 92Z" fill="#000" opacity=".18" transform="translate(8 10)"/><path d="M0 92 L14 0 H176 L190 92Z" fill="#fff"/><path d="M14 0 H176 L174 8 H16Z" fill="#dfe7f5"/></g></defs><rect x="0" y="112" width="1000" height="58" fill="url(#dk)"/><rect x="0" y="110" width="1000" height="4" fill="#5d8ae0" opacity=".6"/><g font-family="Libre Franklin,sans-serif" font-weight="700" font-size="21" fill="#13203a" text-anchor="middle">${[['Brazil',30,32],['Japan',225,24],['Chair',420,18],['Egypt',615,24],['France',810,32]].map(([t,x,y],i)=>`<g class="pl" style="animation-delay:${i*.08}s"><use href="#pc" x="${x}" y="${y}"/>${t==='Chair'?`<rect x="${x}" y="${y}" width="190" height="6" fill="#d9462f"/>`:''}<text x="${x+95}" y="${y+62}">${t}</text></g>`).join('')}</g></svg>`;

function login(r){
  const up=r.v==='signup';
  if(S.user)return `<section class="band"><div class="wrap narrow"><h2>You are signed in</h2><p>As ${esc(S.user.email)}.</p><p><a class="btn pri" href="#/me">Go to my account</a></p></div></section>`;
  return `<section class="band"><div class="wrap narrow"><h2>${up?'Create your account':'Sign in'}</h2>
  <p class="muted">${up?'One account lets you apply to conferences and organize your own.':'Welcome back.'}</p>
  <form class="col" id="authForm" data-up="${up?1:''}">
    ${up?`<div class="two"><label>First name<input name="firstName" required autocomplete="given-name"></label><label>Surname<input name="surname" required autocomplete="family-name"></label></div>`:''}
    <label>Email<input name="email" type="email" required autocomplete="email"></label>
    <label>Password<input name="password" type="password" required minlength="6" autocomplete="${up?'new-password':'current-password'}"></label>
    <div class="row"><button class="btn pri" type="submit">${up?'Create account':'Sign in'}</button><button class="btn" type="button" data-act="google">Continue with Google</button></div>
    <p class="small">${up?'Already have an account? <a href="#/login">Sign in</a>':'New here? <a href="#/signup">Create an account</a> · <a href="#" data-act="reset">Forgot password?</a>'}</p>
  </form></div></section>`;
}
function me(){
  if(!S.user)return needLogin('Sign in to see your applications and conferences.');
  const p=S.profile||{};
  const mc=S.myConfs,ma=S.myApps;
  return `<section class="band"><div class="wrap">
  <div class="row between"><h2>Hello, ${esc(p.firstName||'there')}</h2><button class="btn" data-act="signout">Sign out</button></div>
  <div class="cols">
  <div><h3>Conferences you organize</h3>${mc==null?'<p class="muted">Loading…</p>':mc.length?mc.map(c=>`<div class="card row between"><div><b>${esc(c.name)}</b><br><span class="muted small">${c.published?'Listed publicly':'Not listed yet'} · ${esc(fmtRange(c.startDate,c.endDate))}</span></div><a class="btn sm pri" href="#/c/${esc(c.id)}/manage">Manage</a></div>`).join(''):'<p class="muted">None yet. <a href="#/new">Create one</a>.</p>'}
  <h3 style="margin-top:26px">Your applications</h3>${ma==null?'<p class="muted">Loading…</p>':ma.length?ma.map(m=>{const a=m.app||{},pub=m.res?.allocPublished&&a.status==='Accepted'&&a.role;return `<div class="card"><b><a href="#/c/${esc(m.cid)}">${esc(m.confName)}</a></b><br><span class="pill ${esc(a.status||'')}">${esc(a.status||'Sent')}</span> <span class="muted small">Applied as ${esc(a.wantRole||'')}</span>${pub?`<p style="margin:.5em 0 0">Your allocation: <b>${esc(a.role)}</b>${a.committee?`, ${esc(m.res.allocations?.find(x=>x.n===fullName(a))?.c||'')}`:''}${a.country?`, ${flagImg(a.country)} ${esc(a.country)}`:''}</p>`:''}</div>`}).join(''):'<p class="muted">You have not applied anywhere yet. <a href="#/">Browse conferences</a>.</p>'}
  </div>
  <div><h3>Your details</h3>${['firstName','surname','school','grade','phone'].some(k=>!p[k])?'<p class="notice">Please fill in all your details below.</p>':''}<p class="muted small">Used to fill in your applications and your badge.</p>
  <form class="col" id="profileForm"><div class="two"><label>First name<input name="firstName" value="${esc(p.firstName)}" required></label><label>Surname<input name="surname" value="${esc(p.surname)}" required></label></div>
  <label>School or university<input name="school" value="${esc(p.school)}" required></label>
  <div class="two"><label>Grade or year<input name="grade" value="${esc(p.grade)}" required></label><label>Phone or WhatsApp<input name="phone" type="tel" value="${esc(p.phone)}" required></label></div>
  <div><button class="btn pri" type="submit">Save details</button></div></form></div>
  </div></div></section>`;
}
function newConf(){
  if(!S.user)return needLogin('Create a free account to organize a conference. You become its secretary general.');
  const p=S.profile||{};
  return `<section class="band"><div class="wrap narrow"><h2>Create a conference</h2><p class="muted">You can change all of this later. Nothing is public until you choose to list it.</p>
  <form class="col" id="newConfForm">
    <fieldset class="rolebox"><legend>Your contact details</legend><p class="muted small" style="margin:0">Shared only with the EGMUN team, not shown publicly.</p>
    <div class="two"><label>First name<input name="o_firstName" required value="${esc(p.firstName)}"></label><label>Surname<input name="o_surname" required value="${esc(p.surname)}"></label></div>
    <div class="two"><label>Phone or WhatsApp<input name="o_phone" type="tel" required value="${esc(p.phone)}"></label><label>School, university or organization<input name="o_school" required value="${esc(p.school)}"></label></div></fieldset>
    <label>Conference name<input name="name" required placeholder="EGMUN 2027"></label>
    <label>Theme <small>Optional, e.g. "Rebuilding trust in a divided world"</small><input name="theme"></label>
    <div class="two"><label>First day<input type="date" name="startDate"></label><label>Last day<input type="date" name="endDate"></label></div>
    <div class="two"><label>Venue<input name="venue"></label><label>City<input name="city"></label></div>
    <div><button class="btn pri" type="submit">Create conference</button></div>
  </form></div></section>`;
}

/* ----- public conference page ----- */
function confHero(c,extra=''){
  return `<section class="hero conf" style="--field:${esc(c.color||'')}"><div class="wrap">
    <h1>${esc(c.name)}</h1>${c.theme?`<p class="theme">${esc(c.theme)}</p>`:''}${c.tagline?`<p>${esc(c.tagline)}</p>`:''}
    <div class="facts">${c.startDate?`<div><b>Dates</b>${esc(fmtRange(c.startDate,c.endDate))}</div>`:''}${c.venue||c.city?`<div><b>Venue</b>${esc([c.venue,c.city].filter(Boolean).join(', '))}</div>`:''}${c.deadline?`<div><b>Apply by</b>${esc(fmtDate(c.deadline))}</div>`:''}${c.fee?`<div><b>Fee</b>${esc(c.fee)}</div>`:''}</div>${extra}
  </div></section>`;
}
function confPage(r){
  if(S.loadErr==='missing'&&!S.conf)return `<section class="band"><div class="wrap"><h2>Conference not found</h2><p class="muted">It may not be listed yet, or the link is wrong.${S.user?'':' If you organize it, sign in first.'}</p><p><a href="#/">See all conferences</a></p></div></section>`;
  const c=S.conf;if(!c)return '<section class="band"><div class="wrap"><p class="muted">Loading…</p></div></section>';
  const secs=[['about','About'],['committees','Committees'],['results','Results'],['apply','Apply']];
  const base='#/c/'+esc(c.id);
  return confHero(c,`<div class="row">${openRoles(c).length?`<a class="btn pri" href="${base}/apply">Apply now</a>`:''}${S.admin?`<a class="btn ghost on-dark" href="${base}/manage">Manage this conference</a>`:''}</div>`)+
  `<div class="subnav"><div class="wrap scroll">${secs.map(([k,l])=>`<a href="${base}/${k}" ${r.sec===k?'aria-current="page"':''}>${l}</a>`).join('')}</div></div>
  <section class="band"><div class="wrap">${c.siteBlocked?'<p class="notice">This conference has been blocked by the EGMUN team. It is hidden and cannot take applications.</p>':!c.published?'<p class="notice">This conference is not listed publicly yet. Only organizers can see it.</p>':''}${({about:cAbout,committees:cComs,results:cResults,apply:cApply}[r.sec]||cAbout)(c)}</div></section>`;
}
function cAbout(c){
  return `${c.about?`<div class="prose">${esc(c.about)}</div>`:'<p class="muted">The organizers have not written a description yet.</p>'}
  ${c.contact?`<p><b>Contact:</b> ${esc(c.contact)}</p>`:''}
  <h3 style="margin-top:28px">Applications</h3>${roleTable(c)}
  <h3 style="margin-top:28px">Committees</h3><div class="grid">${S.coms.map(x=>`<a class="card link" href="#/c/${esc(c.id)}/committees"><b>${esc(x.name)}</b><br><span class="muted small">${esc(x.topic||'')}</span></a>`).join('')||'<p class="muted">To be announced.</p>'}</div>`;
}
function cComs(){
  return S.coms.length?S.coms.map(x=>{const k=countriesOf(x);return `<div class="card" style="margin-bottom:16px"><h3>${esc(x.name)}${x.abbr?` <span class="muted">(${esc(x.abbr)})</span>`:''}</h3>
  ${x.topic?`<p class="prose">${esc(x.topic)}</p>`:''}<p class="muted small">${k.length} delegations${x.level?' · '+esc(x.level):''}</p>
  ${x.guide&&/^https:\/\//.test(x.guide)?`<p><a href="${esc(x.guide)}" target="_blank" rel="noopener">Study guide</a></p>`:''}
  ${k.length?`<details><summary>Countries</summary><div class="flags">${k.map(n=>`<span>${flagImg(n)}${esc(n)}</span>`).join('')}</div></details>`:''}</div>`}).join(''):'<p class="muted">Committees will be announced soon.</p>';
}
function cResults(){
  const r=S.results||{};const al=r.allocPublished?r.allocations||[]:[];const aw=r.awardsPublished?r.awards||[]:[];
  const q=S.ui.q.toLowerCase();const rows=al.filter(x=>!q||[x.n,x.c,x.k,x.r].join(' ').toLowerCase().includes(q));
  const by={};aw.forEach(x=>(by[x.c||'Conference']??=[]).push(x));
  return `<h2>Awards</h2>${aw.length?Object.entries(by).map(([k,l])=>`<div class="card" style="margin-bottom:14px"><h3>${esc(k)}</h3>${l.map(x=>`<div class="medal"><b>${esc(x.t)}</b><span>${x.k?flagImg(x.k):''}${esc(x.n)}${x.k?` <span class="muted">· ${esc(x.k)}</span>`:''}</span></div>`).join('')}</div>`).join(''):'<p class="muted">Awards will be announced after the closing ceremony.</p>'}
  <h2 style="margin-top:32px">Allocations</h2>${al.length?`<input id="resQ" class="search" placeholder="Search name, committee or country" value="${esc(S.ui.q)}">
  <table class="stack"><thead><tr><th>Name</th><th>Role</th><th>Committee</th><th>Country</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.n)}</td><td>${esc(x.r)}</td><td>${esc(x.c)}</td><td>${x.k?flagImg(x.k)+esc(x.k):''}</td></tr>`).join('')||'<tr><td colspan="4" class="muted">No match.</td></tr>'}</tbody></table>`:'<p class="muted">Allocations have not been published yet.</p>'}`;
}
const QTYPES=[['short','Short answer'],['long','Long answer'],['choice','Pick one option'],['yesno','Yes or no']];
const roleQs=(c,r)=>(c?.questions?.[r]||[]).filter(q=>q.label);
function roleQsHtml(c,r){
  const qs=roleQs(c,r);if(!qs.length)return '';
  return `<fieldset class="rolebox"><legend>Questions for ${esc(r)} applicants</legend>${qs.map((q,i)=>{const n='q_'+i,req=q.required?'required':'',lab=`${esc(q.label)}${q.required?'':' <small>Optional</small>'}`;
    if(q.type==='long')return `<label>${lab}<textarea name="${n}" ${req}></textarea></label>`;
    if(q.type==='choice')return `<label>${lab}<select name="${n}" ${req}><option value="">Choose…</option>${(q.options||[]).map(o=>`<option>${esc(o)}</option>`).join('')}</select></label>`;
    if(q.type==='yesno')return `<label>${lab}<select name="${n}" ${req}><option value="">Choose…</option><option>Yes</option><option>No</option></select></label>`;
    return `<label>${lab}<input name="${n}" ${req}></label>`}).join('')}</fieldset>`;
}
function cApply(c){
  const avail=openRoles(c);
  if(!avail.length)return `<h2>Applications are closed right now</h2>${roleTable(c)}${c.contact?`<p>Questions? Contact ${esc(c.contact)}.</p>`:''}`;
  if(!S.user)return `<h2>Apply to ${esc(c.name)}</h2><p>Create a free account or sign in to apply. Your details are saved, so applying to the next conference is quicker.</p><p><a class="btn pri" href="#/signup">Create account</a> <a class="btn" href="#/login">Sign in</a></p>`;
  if(S.admin)return `<p class="notice">You organize this conference, so you cannot apply to it. Add people yourself under Manage, Applications.</p>`;
  if(S.myApp)return `<div class="card narrow"><h3>Your application is in</h3><p>Status: <span class="pill ${esc(S.myApp.status)}">${esc(S.myApp.status)}</span></p><p>You applied as <b>${esc(S.myApp.wantRole)}</b>. Check <a href="#/me">My account</a> for updates.</p></div>`;
  const p=S.profile||{};
  const opts=['<option value="">Choose…</option>',...S.coms.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`)].join('');
  return `<h2>Apply to ${esc(c.name)}</h2>${c.deadline?`<p class="muted">Deadline: ${esc(fmtDate(c.deadline))}</p>`:''}
  <form class="col" id="applyForm">
    <div class="two"><label>First name<input name="firstName" required value="${esc(p.firstName)}"></label><label>Surname<input name="surname" required value="${esc(p.surname)}"></label></div>
    <div class="two"><label>Email<input name="email" type="email" required value="${esc(p.email||S.user.email)}"></label><label>Phone or WhatsApp<input name="phone" type="tel" required value="${esc(p.phone)}"></label></div>
    <div class="two"><label>School or university<input name="school" required value="${esc(p.school)}"></label><label>Grade or year<input name="grade" required value="${esc(p.grade)}"></label></div>
    <label>I am applying as<select name="wantRole" required>${avail.map(r=>`<option>${r}</option>`).join('')}</select>${avail.length<ROLES.length?`<small>Only roles that are open right now are listed. ${ROLES.filter(r=>!avail.includes(r)).map(r=>r+': '+roleLine(c,r).toLowerCase()).join(' · ')}</small>`:''}</label>
    <div id="roleQs">${roleQsHtml(c,avail[0])}</div>
    <div class="two"><label>Committee choice 1<select name="p1">${opts}</select></label><label>Committee choice 2<select name="p2">${opts}</select></label><label>Committee choice 3<select name="p3">${opts}</select></label></div>
    <label>Countries you would like to represent <small>Optional</small><input name="countryPrefs"></label>
    <label>MUN experience <small>Conferences attended, roles, awards</small><textarea name="experience"></textarea></label>
    <label>Why do you want to join?<textarea name="motivation"></textarea></label>
    <label class="check"><input type="checkbox" required> I confirm these details are correct and agree to be contacted by the organizers.</label>
    <div><button class="btn hot" type="submit">Submit application</button></div>
  </form>`;
}

/* ----- organizer ----- */
const TABS=[['overview','Overview'],['applications','Applications'],['committees','Committees'],['awards','Awards'],['questions','Questions'],['badges','Badges'],['publish','Publish'],['settings','Settings']];
function manage(r){
  if(!S.user)return needLogin('Sign in to manage this conference.');
  if(S.loadErr==='missing'&&!S.conf)return notFound();
  if(!S.conf)return '<section class="band"><div class="wrap"><p class="muted">Loading…</p></div></section>';
  if(!S.admin)return `<section class="band"><div class="wrap"><h2>Organizers only</h2><p class="muted">You are not on this conference's team.</p></div></section>`;
  const c=S.conf,base='#/c/'+esc(c.id)+'/manage/';
  const T={overview:mOverview,applications:mApps,committees:mComs,awards:mAwards,questions:mQuestions,badges:()=>'<div id="badgeRoot"></div>',publish:mPublish,settings:mSettings}[r.tab]||mOverview;
  return `<section class="band manage"><div class="wrap">
  <div class="row between"><div><p class="muted small" style="margin:0">Organizer</p><h2 style="margin:0">${esc(c.name)}</h2></div><a class="btn sm" href="#/c/${esc(c.id)}">View public page</a></div>
  <nav class="tabs scroll">${TABS.map(([k,l])=>`<a href="${base}${k}" ${r.tab===k?'aria-current="page"':''}>${l}</a>`).join('')}</nav>
  ${!c.published?`<p class="notice">Not listed publicly yet. When you are ready, turn on "List on the conferences page" in <a href="${base}settings">Settings</a>.</p>`:''}
  ${T()}</div></section>`;
}
function mOverview(){
  const A=S.apps,acc=A.filter(a=>a.status==='Accepted'),alloc=acc.filter(a=>a.role);const cnt=r=>alloc.filter(a=>a.role===r).length;
  return `<div class="stats"><div class="card stat"><b>${A.length}</b>applications</div><div class="card stat"><b>${A.filter(a=>!a.status||a.status==='New').length}</b>waiting for review</div><div class="card stat"><b>${acc.length}</b>accepted</div><div class="card stat"><b>${alloc.length}</b>with a role</div></div>
  <div class="cols"><div><h3>Delegations filled</h3>${S.coms.length?S.coms.map(c=>{const n=countriesOf(c).length,f=A.filter(a=>a.committee===c.id&&a.country&&a.role==='Delegate').length;return `<div class="fill"><span>${esc(c.abbr||c.name)}</span><div class="bar"><i style="width:${n?Math.min(100,f/n*100):0}%"></i></div><span>${f} / ${n}</span></div>`}).join(''):'<p class="muted">Add committees first.</p>'}</div>
  <div><h3>Team by role</h3>${ROLES.map(r=>`<div class="fill"><span>${r}</span><div class="bar"><i style="width:${alloc.length?cnt(r)/alloc.length*100:0}%"></i></div><span>${cnt(r)}</span></div>`).join('')}</div></div>
  <h3 style="margin-top:26px">Getting started</h3><ol class="steps">
  <li class="${S.coms.length?'done':''}">Add your committees and their countries</li><li class="${S.conf.about?'done':''}">Fill in the conference details in Settings</li><li class="${S.conf.published?'done':''}">List the conference so people can apply</li><li class="${acc.length?'done':''}">Review applications and allocate roles</li><li class="${Badges.count()?'done':''}">Upload a badge design and print badges</li><li class="${S.results?.awardsPublished?'done':''}">Give awards and publish results</li></ol>`;
}
function comOptions(sel){return '<option value="">None</option>'+S.coms.map(c=>`<option value="${esc(c.id)}" ${c.id===sel?'selected':''}>${esc(c.abbr||c.name)}</option>`).join('')}
function countryOptions(a){
  const c=comById(a.committee);if(!c)return '<option value="">Pick a committee first</option>';
  const taken={};S.apps.forEach(x=>{if(x.id!==a.id&&x.committee===c.id&&x.country)taken[x.country]=1});
  return '<option value="">None</option>'+countriesOf(c).map(k=>`<option value="${esc(k)}" ${k===a.country?'selected':''} ${taken[k]?'disabled':''}>${esc(k)}${taken[k]?' (taken)':''}</option>`).join('');
}
function mApps(){
  const u=S.ui,q=u.q.toLowerCase();
  const list=S.apps.filter(a=>(!u.fs||(a.status||'New')===u.fs)&&(!u.fr||a.wantRole===u.fr||a.role===u.fr)&&(!u.fc||a.committee===u.fc||a.p1===u.fc)&&(!q||[fullName(a),a.email,a.school,a.country].join(' ').toLowerCase().includes(q)));
  let h=`<div class="row" style="margin-bottom:12px"><input id="appQ" class="search" placeholder="Search name, email, school, country" value="${esc(u.q)}">
    <select id="fs" class="auto"><option value="">All statuses</option>${STATUS.map(s=>`<option ${s===u.fs?'selected':''}>${s}</option>`).join('')}</select>
    <select id="fr" class="auto"><option value="">All roles</option>${ROLES.map(s=>`<option ${s===u.fr?'selected':''}>${s}</option>`).join('')}</select>
    <select id="fc" class="auto"><option value="">All committees</option>${S.coms.map(c=>`<option value="${esc(c.id)}" ${c.id===u.fc?'selected':''}>${esc(c.abbr||c.name)}</option>`).join('')}</select></div>
  <div class="row" style="margin-bottom:16px"><button class="btn sm" data-act="panel" data-v="add">Add a person</button><button class="btn sm" data-act="panel" data-v="import">Import from spreadsheet</button><button class="btn sm" data-act="export">Copy as spreadsheet</button><span class="muted small">${list.length} of ${S.apps.length} shown</span></div>`;
  if(u.panel==='add')h+=`<div class="card" style="margin-bottom:18px"><h3>Add a person</h3><p class="muted small">For staff or anyone who applied outside the site.</p><form class="col wide" id="addForm"><div class="two"><label>First name<input name="firstName" required></label><label>Surname<input name="surname"></label><label>Email<input name="email" type="email"></label><label>School<input name="school"></label><label>Role wanted<select name="wantRole">${ROLES.map(r=>`<option>${r}</option>`).join('')}</select></label></div><div class="row"><button class="btn pri" type="submit">Add</button><button class="btn ghost" type="button" data-act="panel" data-v="">Cancel</button></div></form></div>`;
  if(u.panel==='import')h+=`<div class="card" style="margin-bottom:18px"><h3>Import from a spreadsheet</h3><p class="muted small">Open your sheet (for example Google Form responses), select everything including the header row, copy, and paste below. Columns are matched by heading: first name, surname or full name, email, phone, school, grade, role, committee 1/2/3, countries, experience, why.</p><textarea id="impText" placeholder="Paste here">${esc(u.impText||'')}</textarea><div class="row" style="margin-top:10px"><button class="btn" data-act="impPreview">Check</button>${u.importRows?`<button class="btn pri" data-act="impGo">Import ${u.importRows.length} people</button><span class="muted small">Matched: ${esc(u.importRows.cols.join(', '))}</span>`:''}<button class="btn ghost" data-act="panel" data-v="">Close</button></div></div>`;
  if(!S.apps.length)return h+'<p class="muted">No applications yet. List your conference so people can apply, add people yourself, or import a spreadsheet.</p>';
  h+=`<table class="stack apps"><thead><tr><th>Applicant</th><th>Asked for</th><th>Status</th><th>Role</th><th>Committee</th><th>Country</th><th></th></tr></thead><tbody>`;
  for(const a of list){
    const prefs=[a.p1,a.p2,a.p3].filter(Boolean).map(comLabel).join(', ');const id=esc(a.id);
    h+=`<tr><td><b>${esc(fullName(a))}</b><br><span class="muted small">${esc(a.school||'')}${a.grade?' · '+esc(a.grade):''}</span></td>
    <td>${esc(a.wantRole||'')}<br><span class="muted small">${esc(prefs)}</span></td>
    <td><select data-id="${id}" data-f="status">${STATUS.map(s=>`<option ${s===(a.status||'New')?'selected':''}>${s}</option>`).join('')}</select></td>
    <td><select data-id="${id}" data-f="role"><option value="">None</option>${ROLES.map(s=>`<option ${s===a.role?'selected':''}>${s}</option>`).join('')}</select></td>
    <td>${!a.role||NEEDS_COM.includes(a.role)?`<select data-id="${id}" data-f="committee">${comOptions(a.committee)}</select>`:'<span class="muted small">Not needed</span>'}</td>
    <td>${NEEDS_COUNTRY.includes(a.role)?`<select data-id="${id}" data-f="country">${countryOptions(a)}</select>`:'<span class="muted small">Not needed</span>'}</td>
    <td><button class="btn sm ghost" data-act="open" data-id="${id}">${S.ui.open===a.id?'Hide':'Details'}</button></td></tr>`;
    if(S.ui.open===a.id)h+=`<tr class="detail"><td colspan="7"><div class="cols3">
      <div><p><b>Email</b><br>${esc(a.email||'Not given')}</p><p><b>Phone</b><br>${esc(a.phone||'Not given')}</p><p><b>Country wishes</b><br>${esc(a.countryPrefs||'None')}</p></div>
      <div><p><b>Experience</b><br><span class="prose">${esc(a.experience||'None given')}</span></p><p><b>Motivation</b><br><span class="prose">${esc(a.motivation||'None given')}</span></p></div>
      ${a.answers?.length?`<div><b>Answers for ${esc(a.wantRole||'')}</b>${a.answers.map(x=>`<p class="small" style="margin:.4em 0"><span class="muted">${esc(x.q)}</span><br><span class="prose">${esc(x.a||'No answer')}</span></p>`).join('')}</div>`:''}
      <div><label>Organizer notes<textarea data-id="${id}" data-f="note">${esc(a.note||'')}</textarea></label><p><button class="btn sm danger" data-act="delApp" data-id="${id}">${S.ui.arm==='app'+a.id?'Click again to delete':'Delete'}</button></p></div></div></td></tr>`;
  }
  return h+'</tbody></table>';
}
function mComs(){
  const form=c=>`<div class="card" style="margin-bottom:16px"><form class="col wide" id="comForm" data-id="${esc(c.id||'')}"><div class="two"><label>Committee name<input name="name" required value="${esc(c.name||'')}" placeholder="Security Council"></label><label>Short name<input name="abbr" value="${esc(c.abbr||'')}" placeholder="UNSC"></label><label>Level <small>Optional</small><input name="level" value="${esc(c.level||'')}" placeholder="Beginner, Advanced…"></label><label>Study guide link <small>Optional, https://</small><input name="guide" value="${esc(c.guide||'')}"></label></div>
    <label>Topics<textarea name="topic">${esc(c.topic||'')}</textarea></label>
    <label>Countries <small>One per line. Each one is a seat you can allocate. Names we recognise get a flag automatically.</small><textarea name="countries" id="comCountries" style="min-height:200px">${esc(countriesOf(c).join('\n'))}</textarea></label>
    <div class="row"><span class="muted small">Quick fill:</span><button class="btn sm" type="button" data-act="fill" data-v="sc">Security Council 15</button><button class="btn sm" type="button" data-act="fill" data-v="all">All UN members</button><span class="muted small" id="flagCheck"></span></div>
    <datalist id="cl">${COUNTRIES.map(x=>`<option value="${esc(x.name)}">`).join('')}</datalist>
    <div class="row"><input list="cl" id="addCountry" placeholder="Type a country to add" style="max-width:300px"><button class="btn sm" type="button" data-act="addCountry">Add</button></div>
    <div class="row"><button class="btn pri" type="submit">Save committee</button><button class="btn ghost" type="button" data-act="editCom" data-id="">Cancel</button>${c.id?`<button class="btn danger" type="button" data-act="delCom" data-id="${esc(c.id)}">${S.ui.arm==='com'+c.id?'Click again to delete':'Delete committee'}</button>`:''}</div></form></div>`;
  let h=`<div class="row" style="margin-bottom:18px"><button class="btn pri" data-act="editCom" data-id="new">Add committee</button></div>`;
  if(S.ui.editCom==='new')h+=form({});
  if(!S.coms.length&&S.ui.editCom!=='new')return h+'<p class="muted">No committees yet.</p>';
  for(const c of S.coms){
    if(S.ui.editCom===c.id){h+=form(c);continue}
    const held={};S.apps.forEach(a=>{if(a.committee===c.id&&a.country)held[a.country]=fullName(a)});
    const chairs=S.apps.filter(a=>a.committee===c.id&&a.role==='Chair').map(fullName);
    h+=`<div class="card" style="margin-bottom:16px"><div class="row between"><h3 style="margin:0">${esc(c.name)}${c.abbr?` <span class="muted">(${esc(c.abbr)})</span>`:''}</h3><button class="btn sm" data-act="editCom" data-id="${esc(c.id)}">Edit</button></div>
    <p class="muted small">Chairs: ${chairs.length?chairs.map(esc).join(', '):'none yet'} · ${Object.keys(held).length} of ${countriesOf(c).length} seats filled</p>
    <div class="seats">${countriesOf(c).map(k=>`<span class="seat ${held[k]?'on':''}">${flagImg(k)}${esc(k)}${held[k]?': '+esc(held[k]):''}</span>`).join('')}</div></div>`;
  }
  return h;
}
function mAwards(){
  const types=S.conf.awardTypes?.length?S.conf.awardTypes:AWARD_TYPES;
  if(!S.coms.length)return '<p class="muted">Add committees first.</p>';
  return `<p class="muted">Give awards per committee. Only people allocated to that committee are listed. Nothing shows on the public page until you publish it.</p>`+S.coms.map(c=>{
    const people=S.apps.filter(a=>a.committee===c.id&&a.role);const list=S.awards.filter(w=>w.com===c.id);
    return `<div class="card" style="margin-bottom:16px"><h3>${esc(c.name)}</h3>${list.map(w=>`<div class="award">
      <select data-aw="${esc(w.id)}" data-f="type">${[...new Set([...types,w.type])].map(t=>`<option ${t===w.type?'selected':''}>${esc(t)}</option>`).join('')}</select>
      <select data-aw="${esc(w.id)}" data-f="app"><option value="">Choose recipient…</option>${people.map(a=>`<option value="${esc(a.id)}" ${a.id===w.app?'selected':''}>${esc(a.country?a.country+': ':'')}${esc(fullName(a))}</option>`).join('')}</select>
      <button class="btn sm ghost danger" data-act="delAw" data-id="${esc(w.id)}">Remove</button></div>`).join('')||'<p class="muted small">No awards yet.</p>'}
      <button class="btn sm" data-act="addAw" data-id="${esc(c.id)}">Add award</button></div>`}).join('');
}
function buildResults(){
  const alloc=S.apps.filter(a=>a.status==='Accepted'&&a.role).map(a=>({n:fullName(a),r:a.role,c:comById(a.committee)?.name||'',k:a.country||''})).sort((x,y)=>(x.c+x.k).localeCompare(y.c+y.k));
  const awards=S.awards.filter(w=>w.app&&appById(w.app)).map(w=>{const a=appById(w.app);return {c:comById(w.com)?.name||'',t:w.type,n:fullName(a),k:a.country||''}});
  return {alloc,awards};
}
function mPublish(){
  const r=S.results||{},b=buildResults();const when=t=>t?new Date(t).toLocaleString():'never';
  return `<p class="muted narrow">The public Results page only changes when you press publish, so you can work on allocations and awards privately. Press again any time to update it.</p><div class="grid">
  <div class="card"><h3>Allocations</h3><p>Accepted people with a role: ${b.alloc.length}<br><span class="muted small">${r.allocPublished?'Published, updated '+when(r.allocAt):'Not published'}</span></p><div class="row"><button class="btn pri" data-act="pubAlloc">${r.allocPublished?'Update on site':'Publish to site'}</button>${r.allocPublished?'<button class="btn ghost" data-act="hideAlloc">Hide</button>':''}</div></div>
  <div class="card"><h3>Awards</h3><p>Awards with a recipient: ${b.awards.length}<br><span class="muted small">${r.awardsPublished?'Published, updated '+when(r.awardsAt):'Not published'}</span></p><div class="row"><button class="btn pri" data-act="pubAw">${r.awardsPublished?'Update on site':'Publish to site'}</button>${r.awardsPublished?'<button class="btn ghost" data-act="hideAw">Hide</button>':''}</div></div></div>`;
}
function qDraft(){if(!S.ui.qd||S.ui.qdFor!==S.cid){S.ui.qd=JSON.parse(JSON.stringify(S.conf.questions||{}));S.ui.qdFor=S.cid}ROLES.forEach(r=>S.ui.qd[r]??=[]);return S.ui.qd}
function readQDraft(){const qd=qDraft();document.querySelectorAll('.qrow').forEach(row=>{const q=qd[row.dataset.r]?.[+row.dataset.i];if(!q)return;
  q.label=row.querySelector('[data-q=label]').value.trim();q.type=row.querySelector('[data-q=type]').value;q.required=row.querySelector('[data-q=required]').checked;
  const o=row.querySelector('[data-q=options]');q.options=o?o.value.split(',').map(x=>x.trim()).filter(Boolean):(q.options||[])});return qd}
function mQuestions(){
  const qd=qDraft();
  return `<p class="muted narrow">Add your own questions for each role. Applicants answer them on the application form, and you see the answers under Applications, Details. Leave a role empty to ask nothing extra. Everyone is always asked for their name, contact details, school, committee choices and experience.</p>
  ${ROLES.map(r=>`<div class="card"><div class="row between"><h3 style="margin:0">${r}</h3><span class="muted small">${qd[r].length?qd[r].length+' question'+(qd[r].length>1?'s':''):'No extra questions'}</span></div>
    ${qd[r].map((q,i)=>`<div class="qrow" data-r="${r}" data-i="${i}">
      <label>Question ${i+1}<input data-q="label" value="${esc(q.label||'')}" placeholder="e.g. Why would you be a good chair?"></label>
      <div class="row"><select data-q="type" data-act="qtype" class="auto">${QTYPES.map(([k,l])=>`<option value="${k}" ${k===(q.type||'short')?'selected':''}>${l}</option>`).join('')}</select>
      <label class="check"><input type="checkbox" data-q="required" ${q.required?'checked':''}> Required</label>
      <span style="flex:1"></span>
      <button class="btn sm ghost" data-act="qmove" data-r="${r}" data-i="${i}" data-v="-1" ${i?'':'disabled'} aria-label="Move up">↑</button><button class="btn sm ghost" data-act="qmove" data-r="${r}" data-i="${i}" data-v="1" ${i<qd[r].length-1?'':'disabled'} aria-label="Move down">↓</button><button class="btn sm ghost danger" data-act="qdel" data-r="${r}" data-i="${i}">Remove</button></div>
      ${q.type==='choice'?`<label>Options <small>Separate with commas</small><input data-q="options" value="${esc((q.options||[]).join(', '))}" placeholder="Option A, Option B, Option C"></label>`:''}
    </div>`).join('')}
    <button class="btn sm" data-act="qadd" data-r="${r}">Add a question</button></div>`).join('')}
  <div class="row" style="position:sticky;bottom:0;background:var(--bg);padding:12px 0"><button class="btn pri" data-act="qsave">Save questions</button><span class="muted small">${S.ui.qdirty?'You have unsaved changes.':''}</span></div>`;
}
function mSettings(){
  const c=S.conf,isOwner=c.ownerId===S.user.uid;const team=c.team||{};
  return `<div class="cols"><form class="col" id="confForm">
  <h3>Conference details</h3>
  <label>Conference name<input name="name" value="${esc(c.name)}" required></label>
  <label>Theme<input name="theme" value="${esc(c.theme)}"></label>
  <label>One-line description<input name="tagline" value="${esc(c.tagline)}"></label>
  <div class="two"><label>First day<input type="date" name="startDate" value="${esc(c.startDate)}"></label><label>Last day<input type="date" name="endDate" value="${esc(c.endDate)}"></label></div>
  <div class="two"><label>Venue<input name="venue" value="${esc(c.venue)}"></label><label>City<input name="city" value="${esc(c.city)}"></label></div>
  <div class="two"><label>Application deadline<input type="date" name="deadline" value="${esc(c.deadline)}"></label><label>Fee <small>Optional, shown as written</small><input name="fee" value="${esc(c.fee)}"></label></div>
  <label>About the conference<textarea name="about" style="min-height:160px">${esc(c.about)}</textarea></label>
  <label>Contact <small>Email or phone shown on your page</small><input name="contact" value="${esc(c.contact)}"></label>
  <label>Banner colour<input type="color" name="color" value="${esc(c.color||'#1b4fb3')}" style="max-width:90px;padding:4px"></label>
  <label class="check"><input type="checkbox" name="published" ${c.published?'checked':''}> List on the conferences page, so anyone can find it</label>
  <fieldset class="rolebox"><legend>Applications by role</legend><p class="muted small">Tick a role to accept applications for it. Dates are optional: leave them empty to open now and close only when you untick it.</p>
  <table class="stack"><thead><tr><th>Role</th><th>Accepting</th><th>Opens on</th><th>Closes on</th><th>Right now</th></tr></thead><tbody>${ROLES.map((r,i)=>{const x=(c.roles||{})[r]||{open:!!c.open};return `<tr><td><b>${r}</b></td><td><label class="check"><input type="checkbox" name="ro_${i}" ${x.open?'checked':''}> Open</label></td><td><input type="date" name="rf_${i}" value="${esc(x.from||'')}"></td><td><input type="date" name="rt_${i}" value="${esc(x.to||'')}"></td><td><span class="small">${esc(roleLine(c,r))}</span></td></tr>`}).join('')}</tbody></table>
  <div class="row"><button class="btn sm" type="button" data-act="rolesAll" data-v="1">Open all</button><button class="btn sm" type="button" data-act="rolesAll" data-v="">Close all</button></div></fieldset>
  <label>Award types <small>One per line</small><textarea name="awardTypes">${esc((c.awardTypes?.length?c.awardTypes:AWARD_TYPES).join('\n'))}</textarea></label>
  <div><button class="btn pri" type="submit">Save settings</button></div></form>
  <div><h3>Secretariat team</h3><p class="muted small">Co-organizers can do everything you can, except delete the conference.</p>
  ${Object.entries(team).map(([uid,t])=>`<div class="row between card" style="padding:10px 14px;margin-bottom:8px"><span>${esc(t.name||'Organizer')}${uid===c.ownerId?' <span class="pill">Secretary general</span>':''}</span>${uid!==c.ownerId&&(isOwner||uid===S.user.uid)?`<button class="btn sm ghost danger" data-act="rmTeam" data-id="${esc(uid)}">${uid===S.user.uid?'Leave':'Remove'}</button>`:''}</div>`).join('')}
  <p><button class="btn" data-act="invite">Create invite link</button></p>${S.ui.invite?`<p class="small">Send this link to a co-organizer. They sign in, open it, and join your team:</p><div class="row"><input readonly id="invLink" value="${esc(S.ui.invite)}"><button class="btn sm" data-act="copyInv">Copy</button></div>`:''}
  ${isOwner?`<h3 style="margin-top:32px">Delete conference</h3><p class="muted small">Removes the conference from the site. This cannot be undone.</p><button class="btn danger" data-act="delConf">${S.ui.arm==='conf'?'Click again to delete forever':'Delete conference'}</button>`:''}
  </div></div>`;
}
function joinView(r){
  if(!S.user)return needLogin('Sign in to join this conference\'s organizing team.');
  return `<section class="band"><div class="wrap narrow"><h2>Joining the team…</h2><p class="muted">${esc(S.joinMsg||'One moment.')}</p></div></section>`;
}
async function join(r){
  if(S.joining)return;S.joining=true;
  try{
    const inv=await F.getDoc(F.D(`conferences/${r.cid}/invites/${r.code}`));
    if(!inv.exists()){S.joinMsg='This invite link is not valid any more. Ask for a new one.';S.joining=false;return render()}
    const p=S.profile||{};
    await F.updateDoc(F.D('conferences/'+r.cid),{admins:F.arrayUnion(S.user.uid),['team.'+S.user.uid]:{name:fullName(p)||S.user.email,code:r.code}});
    toast('You joined the team');S.joining=false;subsKey='';go(`#/c/${r.cid}/manage`);
  }catch(e){S.joinMsg=errMsg(e);S.joining=false;render()}
}
const ctx=()=>({S,save,comById,fullName,F,toast,esc,render});

/* ---------- events ---------- */
app.addEventListener('input',e=>{
  const t=e.target;
  if(['homeQ','resQ','appQ','admQ'].includes(t.id)){S.ui.q=t.value;const pos=t.selectionStart,id=t.id;S.pending=false;t.blur();render();const el=document.getElementById(id);if(el){el.focus();el.setSelectionRange(pos,pos)}}
  if(t.id==='comCountries')flagCheck();
});
function flagCheck(){const t=$('#comCountries'),o=$('#flagCheck');if(!t||!o)return;const l=t.value.split('\n').map(s=>s.trim()).filter(Boolean);const miss=l.filter(n=>!isoOf(n));o.textContent=`${l.length} countries${miss.length?`, no flag for: ${miss.slice(0,4).join(', ')}${miss.length>4?'…':''}`:''}`}
app.addEventListener('change',async e=>{
  const t=e.target,ap=parse();
  if(['fs','fr','fc'].includes(t.id)){S.ui[t.id]=t.value;return render()}
  if(t.name==='wantRole'&&t.form?.id==='applyForm'){const box=$('#roleQs');if(box)box.innerHTML=roleQsHtml(S.conf,t.value);return}
  if(t.dataset.q==='type'){document.activeElement?.blur();readQDraft();S.ui.qdirty=1;return (S.ui.noRead=1,render())}
  if(t.dataset.q){S.ui.qdirty=1;return}
  if(t.dataset.aw){await save(`conferences/${S.cid}/awards/${t.dataset.aw}`,{[t.dataset.f]:t.value});return}
  const id=t.dataset.id,f=t.dataset.f;if(!id||!f||ap.v!=='manage')return;
  const a=appById(id);if(!a)return;const up={[f]:t.value};
  if(f==='role'){if(!NEEDS_COM.includes(t.value)){up.committee='';up.country=''}else if(!NEEDS_COUNTRY.includes(t.value))up.country='';if(t.value&&(!a.status||a.status==='New'))up.status='Accepted'}
  if(f==='committee')up.country='';
  if(await save(`conferences/${S.cid}/applications/${id}`,up)&&f!=='note')toast('Saved');
});
app.addEventListener('submit',async e=>{
  e.preventDefault();const f=e.target,d=Object.fromEntries(new FormData(f));const btn=f.querySelector('button[type=submit]');
  const busy=v=>{if(btn)btn.disabled=v};busy(true);
  try{
  if(f.id==='authForm'){
    if(f.dataset.up){const cr=await F.createUserWithEmailAndPassword(F.auth,d.email,d.password);
      S.profile={firstName:d.firstName,surname:d.surname,email:d.email,createdAt:Date.now()};await F.setDoc(F.D('users/'+cr.user.uid),S.profile,{merge:true})}
    else await F.signInWithEmailAndPassword(F.auth,d.email,d.password);
    afterLogin();
  }
  if(f.id==='profileForm'){if(await save('users/'+S.user.uid,{...d,email:S.user.email},'merge')){S.profile={...S.profile,...d};toast('Saved')}}
  if(f.id==='newConfForm'){
    const o={firstName:d.o_firstName,surname:d.o_surname,phone:d.o_phone,school:d.o_school};Object.keys(d).filter(k=>k.startsWith('o_')).forEach(k=>delete d[k]);
    if(!await save('users/'+S.user.uid,{...o,email:S.user.email},'merge'))return;S.profile={...S.profile,...o};
    const id=F.newId('conferences');const p=S.profile||{};
    const body={...d,ownerId:S.user.uid,admins:[S.user.uid],team:{[S.user.uid]:{name:fullName(p)||S.user.email}},published:false,open:true,roles:defaultRoles(),color:'#1b4fb3',awardTypes:AWARD_TYPES,createdAt:Date.now()};
    if(await save('conferences/'+id,body,'set')){toast('Conference created');S.myConfs=null;go(`#/c/${id}/manage/committees`)}
  }
  if(f.id==='applyForm'){
    const c=S.conf;Object.keys(d).filter(k=>k.startsWith('q_')).forEach(k=>delete d[k]);
    const body={...d,uid:S.user.uid,status:'New',submittedAt:Date.now()};
    const qs=roleQs(c,d.wantRole);if(qs.length)body.answers=qs.map((q,i)=>({q:q.label,a:String(f.elements['q_'+i]?.value||'').trim()}));
    if(await save(`conferences/${c.id}/applications/${S.user.uid}`,body,'set')){
      await save(`users/${S.user.uid}/myApps/${c.id}`,{cid:c.id,confName:c.name,at:Date.now()},'set');
      save('users/'+S.user.uid,{firstName:d.firstName,surname:d.surname,school:d.school,grade:d.grade,phone:d.phone},'merge');S.profile={...S.profile,firstName:d.firstName,surname:d.surname,school:d.school,grade:d.grade,phone:d.phone};
      S.myApp=body;S.myApps=null;toast('Application sent');render();
    }
  }
  if(f.id==='blockEmailForm'){const em=String(d.email).trim().toLowerCase();if(await save('blockedEmails/'+em,{reason:d.reason||'',at:Date.now(),by:S.user.uid},'set')){toast('Blocked '+em);loadAdmin()}}
  if(f.id==='addForm'){if(await save(`conferences/${S.cid}/applications/${F.newId('x')}`,{...d,status:'New',submittedAt:Date.now(),source:'manual'},'set')){S.ui.panel=null;toast('Added');render()}}
  if(f.id==='comForm'){
    const id=f.dataset.id||F.newId('x');const old=comById(id);
    const body={name:d.name,abbr:d.abbr,level:d.level,guide:d.guide,topic:d.topic,countries:String(d.countries).split('\n').map(s=>s.trim()).filter(Boolean),order:old?.order??(Math.max(0,...S.coms.map(c=>c.order||0))+1)};
    if(d.guide&&!/^https:\/\//.test(d.guide)){toast('The study guide link must start with https://');return}
    if(await save(`conferences/${S.cid}/committees/${id}`,body,'set')){S.ui.editCom=null;toast('Committee saved');render()}
  }
  if(f.id==='confForm'){
    const roles={};ROLES.forEach((r,i)=>{const from=d['rf_'+i]||'',to=d['rt_'+i]||'';roles[r]={open:!!f['ro_'+i].checked,from,to,opensAt:dayStart(from),closesAt:dayEnd(to)};delete d['ro_'+i];delete d['rf_'+i];delete d['rt_'+i]});
    if(ROLES.some(r=>roles[r].from&&roles[r].to&&roles[r].to<roles[r].from)){toast('A closing date is before its opening date.');return}
    d.roles=roles;d.open=ROLES.some(r=>roles[r].open);d.published=f.published.checked;if(d.published&&S.conf.siteBlocked){toast('This conference has been blocked by the EGMUN team, so it cannot be listed.');return}d.awardTypes=String(d.awardTypes).split('\n').map(s=>s.trim()).filter(Boolean);
    if(await save('conferences/'+S.cid,d)){toast('Settings saved');S.home=null}
  }
  }catch(err){toast(errMsg(err))}finally{busy(false)}
});
app.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');if(!b)return;
  const act=b.dataset.act,id=b.dataset.id,u=S.ui;
  if(b.tagName==='A')e.preventDefault();
  const arm=k=>{if(u.arm===k){u.arm=null;return true}u.arm=k;render();return false};
  const cp=p=>`conferences/${S.cid}/${p}`;
  if(act==='copyUid'){await navigator.clipboard.writeText(S.user.uid);toast('Copied')}
  if(act==='admReload')loadAdmin();
  if(act==='admConf'){const on=b.dataset.v==='1';if(on&&!arm('bc'+id))return;
    if(await save('conferences/'+id,on?{siteBlocked:true,published:false}:{siteBlocked:false})){toast(on?'Conference blocked and hidden':'Conference unblocked. Its organizers can list it again.');loadAdmin()}}
  if(act==='admBlockU'){if(!arm('bu'+id))return;const x=S.adm.users.find(v=>v.id===id)||{};
    if(await save('blocked/'+id,{name:fullName(x),email:x.email||'',at:Date.now(),by:S.user.uid},'set')){if(x.email)await save('blockedEmails/'+String(x.email).toLowerCase(),{reason:'',at:Date.now(),by:S.user.uid,uid:id},'set');toast('Blocked');loadAdmin()}}
  if(act==='admUnblockU'){const x=S.adm.users.find(v=>v.id===id)||S.adm.blocked.find(v=>v.id===id)||{};
    if(await save('blocked/'+id,{},'delete')){if(x.email)await save('blockedEmails/'+String(x.email).toLowerCase(),{},'delete');toast('Unblocked');loadAdmin()}}
  if(act==='admUnblockE'){if(await save('blockedEmails/'+id,{},'delete')){toast('Unblocked');loadAdmin()}}
  if(act==='admExport'){const A=S.adm,U=Object.fromEntries(A.users.map(u=>[u.id,u]));const cl=v=>String(v??'').replace(/[\t\n]/g,' ');
    const rows=b.dataset.v==='organizers'?[['Conference','Dates','City','Status','Organizer','Email','Phone','School'],...A.confs.map(c=>{const o=U[c.ownerId]||{};return [c.name,fmtRange(c.startDate,c.endDate),c.city,c.siteBlocked?'Blocked':c.published?'Listed':'Not listed',fullName(o),o.email,o.phone,o.school]})]
      :[['First name','Surname','Email','Phone','School','Grade','Blocked'],...A.users.map(u=>[u.firstName,u.surname,u.email,u.phone,u.school,u.grade,isBlockedU(u)?'Yes':''])];
    await navigator.clipboard.writeText(rows.map(r=>r.map(cl).join('\t')).join('\n'));toast('Copied. Paste into Google Sheets or Excel.')}
  try{
  if(act==='rolesAll'){document.querySelectorAll('#confForm [name^=ro_]').forEach(x=>x.checked=!!b.dataset.v)}
  if(act==='qadd'){document.activeElement?.blur();const qd=readQDraft();qd[b.dataset.r].push({label:'',type:'short',required:false,options:[]});S.ui.qdirty=1;(S.ui.noRead=1,render());const rows=document.querySelectorAll(`.qrow[data-r="${b.dataset.r}"] [data-q=label]`);rows[rows.length-1]?.focus()}
  if(act==='qdel'){document.activeElement?.blur();const qd=readQDraft();qd[b.dataset.r].splice(+b.dataset.i,1);S.ui.qdirty=1;(S.ui.noRead=1,render())}
  if(act==='qmove'){document.activeElement?.blur();const qd=readQDraft(),l=qd[b.dataset.r],i=+b.dataset.i,j=i+ +b.dataset.v;[l[i],l[j]]=[l[j],l[i]];S.ui.qdirty=1;(S.ui.noRead=1,render())}
  if(act==='qsave'){document.activeElement?.blur();const qd=readQDraft();const bad=ROLES.flatMap(r=>qd[r].filter(q=>q.type==='choice'&&q.label&&(q.options||[]).length<2).map(q=>q.label));if(bad.length){toast('Add at least 2 options for: '+bad[0]);return}
    const clean=Object.fromEntries(ROLES.map(r=>[r,qd[r].filter(q=>q.label).map(q=>({label:q.label,type:q.type||'short',required:!!q.required,options:q.type==='choice'?q.options:[]}))]));
    if(await save('conferences/'+S.cid,{questions:clean})){S.ui.qd=null;S.ui.qdirty=0;toast('Questions saved');render()}}
  if(act==='google'){const pr=new F.GoogleAuthProvider();const cr=await F.signInWithPopup(F.auth,pr);const ex=await F.getDoc(F.D('users/'+cr.user.uid));if(!ex.exists()){const [fn,...sn]=(cr.user.displayName||'').split(' ');await F.setDoc(F.D('users/'+cr.user.uid),{firstName:fn||'',surname:sn.join(' '),email:cr.user.email,createdAt:Date.now()},{merge:true})}afterLogin()}
  if(act==='reset'){const em=document.querySelector('#authForm [name=email]').value;if(!em){toast('Type your email first, then click again.');return}await F.sendPasswordResetEmail(F.auth,em);toast('Password reset email sent')}
  if(act==='signout'){await F.signOut(F.auth);go('#/')}
  if(act==='panel'){u.panel=b.dataset.v||null;u.importRows=null;render()}
  if(act==='open'){u.open=u.open===id?null:id;render()}
  if(act==='editCom'){u.editCom=id||null;u.arm=null;render();flagCheck()}
  if(act==='fill'){const t=$('#comCountries');t.value=(b.dataset.v==='sc'?SC15:COUNTRIES.slice(0,196).filter(c=>!['Holy See','State of Palestine'].includes(c.name)).map(c=>c.name)).join('\n');flagCheck()}
  if(act==='addCountry'){const i=$('#addCountry'),t=$('#comCountries');if(i.value.trim()){t.value=(t.value.trim()?t.value.trim()+'\n':'')+i.value.trim();i.value='';flagCheck()}}
  if(act==='delApp'&&arm('app'+id)){await save(cp('applications/'+id),{},'delete');toast('Deleted')}
  if(act==='delCom'&&arm('com'+id)){await save(cp('committees/'+id),{},'delete');u.editCom=null;toast('Committee deleted')}
  if(act==='addAw'){const types=S.conf.awardTypes?.length?S.conf.awardTypes:AWARD_TYPES;await save(cp('awards/'+F.newId('x')),{com:id,type:types[0],app:'',at:Date.now()},'set')}
  if(act==='delAw')await save(cp('awards/'+id),{},'delete');
  if(act==='impPreview'){u.impText=$('#impText').value;const r=mapImport(u.impText,S.coms);if(!r){toast('Could not find a header row with a name column.');return}u.importRows=r;render()}
  if(act==='impGo'&&u.importRows){b.disabled=true;let n=0;const rows=u.importRows;for(let i=0;i<rows.length;i+=400){const bt=F.writeBatch(F.db);rows.slice(i,i+400).forEach(o=>bt.set(F.D(cp('applications/'+F.newId('x'))),o));await bt.commit();n+=Math.min(400,rows.length-i)}u.importRows=null;u.impText='';u.panel=null;toast(`Imported ${n} people`);render()}
  if(act==='export'){const cols=[['firstName','First name'],['surname','Surname'],['email','Email'],['phone','Phone'],['school','School'],['grade','Grade'],['wantRole','Applied as'],['status','Status'],['role','Role'],['committee','Committee'],['country','Country'],['note','Notes']];
    const tsv=[[...cols.map(c=>c[1]),'Answers'].join('\t'),...S.apps.map(a=>[...cols.map(([k])=>String(k==='committee'?(comById(a[k])?.name||''):a[k]??'')),(a.answers||[]).map(x=>x.q+': '+x.a).join(' | ')].map(v=>v.replace(/[\t\n]/g,' ')).join('\t'))].join('\n');
    await navigator.clipboard.writeText(tsv);toast('Copied. Paste into Google Sheets or Excel.')}
  const R=()=>({...(S.results||{})});
  if(act==='pubAlloc'){if(await save(cp('public/results'),{...R(),allocations:buildResults().alloc,allocPublished:true,allocAt:Date.now()},'set'))toast('Allocations published')}
  if(act==='hideAlloc'&&await save(cp('public/results'),{...R(),allocPublished:false},'set'))toast('Allocations hidden');
  if(act==='pubAw'){if(await save(cp('public/results'),{...R(),awards:buildResults().awards,awardsPublished:true,awardsAt:Date.now()},'set'))toast('Awards published')}
  if(act==='hideAw'&&await save(cp('public/results'),{...R(),awardsPublished:false},'set'))toast('Awards hidden');
  if(act==='invite'){const code=Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>x.toString(36).padStart(2,'0')).join('').slice(0,20);
    if(await save(cp('invites/'+code),{cid:S.cid,confName:S.conf.name,by:S.user.uid,at:Date.now()},'set')){u.invite=location.href.split('#')[0]+`#/join/${S.cid}/${code}`;render()}}
  if(act==='copyInv'){await navigator.clipboard.writeText(u.invite);toast('Link copied')}
  if(act==='rmTeam'){const c=S.conf;const team={...c.team};delete team[id];if(await save('conferences/'+S.cid,{admins:c.admins.filter(x=>x!==id),team})){toast(id===S.user.uid?'You left the team':'Removed');if(id===S.user.uid)go('#/me')}}
  if(act==='delConf'&&arm('conf')){if(await save('conferences/'+S.cid,{},'delete')){toast('Conference deleted');S.home=null;S.myConfs=null;go('#/me')}}
  }catch(err){toast(errMsg(err))}
});
function afterLogin(){const r=parse();if(r.v==='login'||r.v==='signup')go(S.returnTo||'#/me')}

/* ---------- auth ---------- */
F.onAuthStateChanged(F.auth,async user=>{
  S.user=user;S.profile=null;S.myConfs=null;S.myApps=null;
  S.site=false;S.blocked=false;S.adm=null;
  if(user){try{const p=await F.getDoc(F.D('users/'+user.uid));S.profile=p.exists()?p.data():{email:user.email}}catch{S.profile={email:user.email}}
    const ok=async path=>{try{return (await F.getDoc(F.D(path))).exists()}catch{return false}};
    const [si,bu,be]=await Promise.all([ok('siteAdmins/'+user.uid),ok('blocked/'+user.uid),user.email?ok('blockedEmails/'+user.email.toLowerCase()):false]);
    S.site=si;S.blocked=!si&&(bu||be);}
  S.authReady=true;subsKey='';route();
});
addEventListener('hashchange',()=>{const r=parse();if(r.v!=='login'&&r.v!=='signup')S.returnTo=location.hash});
S.returnTo=location.hash&&!/login|signup/.test(location.hash)?location.hash:'';
route();
