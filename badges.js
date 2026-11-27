// Badge designer: upload a design image, place fields on it, print a PDF of badges for everyone.
import {isoOf,flagUrl} from './countries.js';
import {esc,ROLES,fullName,splitName,toast} from './util.js';

export const FIELDS=[['fullName','Full name'],['firstName','First name'],['surname','Surname'],['role','Role'],['committee','Committee'],['committeeShort','Committee short name'],['country','Country'],['flag','Flag'],['school','School'],['conference','Conference name']];
const FONTS=['Libre Franklin','Source Sans 3','Montserrat','Oswald','Playfair Display','Merriweather'];
const label=k=>(FIELDS.find(f=>f[0]===k)||[k,k])[1];
let designs=[],selId=null,draft=null,dirty=false,fi=-1,root=null,C=null,bg=null,bgSrc='',flags={},drag=null,busy=false,previewId='',pf={role:'',com:''};

export function reset(){designs=[];selId=null;draft=null;dirty=false;fi=-1;root=null;bg=null;bgSrc=''}
export const count=()=>designs.length;
export const mounted=()=>!!(root&&root.isConnected);
export function setDesigns(list){
  designs=list.sort((a,b)=>(a.at||0)-(b.at||0));
  if(!dirty){if(!designs.find(d=>d.id===selId))selId=designs[0]?.id||null;loadDraft()}
}
export function mount(el,ctx){root=el;C=ctx;draw()}
export function refresh(ctx){C=ctx;if(drag||busy)return;if(!dirty)loadDraft();draw()}
function loadDraft(){const d=designs.find(x=>x.id===selId);draft=d?JSON.parse(JSON.stringify(d)):null;if(!draft)fi=-1;else if(fi>=draft.fields.length)fi=-1}

/* ----- people ----- */
function personOf(a){
  const S=C.S,c=C.comById(a.committee),n=(a.firstName||a.surname)?{firstName:a.firstName||'',surname:a.surname||''}:splitName(a.name);
  return {id:a.id,firstName:n.firstName,surname:n.surname,fullName:fullName(a),role:a.role||'',committee:c?.name||'',committeeShort:c?.abbr||c?.name||'',country:a.country||'',code:isoOf(a.country),school:a.school||'',conference:S.conf?.name||''};
}
const SAMPLE={id:'',firstName:'Laila',surname:'Hassan',fullName:'Laila Hassan',role:'Delegate',committee:'Security Council',committeeShort:'UNSC',country:'France',code:'fr',school:'Riverside School',conference:''};
function people(){
  const c=C.S;return c.apps.filter(a=>a.status==='Accepted'&&a.role&&(!pf.role||a.role===pf.role)&&(!pf.com||a.committee===pf.com)).map(personOf)
    .sort((x,y)=>(x.committee+'|'+x.country+'|'+x.fullName).localeCompare(y.committee+'|'+y.country+'|'+y.fullName));
}
function previewPerson(){const a=C.S.apps.find(x=>x.id===previewId)||C.S.apps.find(x=>x.status==='Accepted'&&x.role==='Delegate'&&x.country);return a?personOf(a):{...SAMPLE,conference:C.S.conf?.name||'LIFEMUN'}}
const designFor=p=>designs.find(d=>d.roles?.includes(p.role))||designs.find(d=>!d.roles?.length)||designs[0];

/* ----- drawing ----- */
const loadImg=(src,cors)=>new Promise((ok,no)=>{const i=new Image();if(cors)i.crossOrigin='anonymous';i.onload=()=>ok(i);i.onerror=no;i.src=src});
async function flagImg(code){if(!code)return null;if(!(code in flags))flags[code]=loadImg(flagUrl(code),true).catch(()=>null);return flags[code]}
const fontOf=(f,s)=>`${f.bold?700:500} ${s}px "${f.font||FONTS[0]}", sans-serif`;
async function render(g,d,p,im){
  const W=d.w,H=d.h;g.clearRect(0,0,W,H);g.drawImage(im,0,0,W,H);
  await Promise.all([...new Set(d.fields.map(f=>f.font||FONTS[0]))].map(fn=>document.fonts?.load(`700 20px "${fn}"`).catch(()=>{})));
  for(const f of d.fields){
    const x=f.x*W,y=f.y*H,w=f.w*W,h=f.h*H;
    if(f.k==='flag'){const fl=await flagImg(p.code);if(!fl)continue;let fw=w,fh=w*.75;if(fh>h){fh=h;fw=h/.75}const fx=x+(w-fw)/2,fy=y+(h-fh)/2;g.drawImage(fl,fx,fy,fw,fh);if(f.border!==false){g.strokeStyle='rgba(0,0,0,.25)';g.lineWidth=Math.max(1,W/500);g.strokeRect(fx,fy,fw,fh)}continue}
    let t=String(p[f.k]||'');if(f.upper)t=t.toUpperCase();if(!t)continue;
    let s=h*.8;g.font=fontOf(f,s);while(g.measureText(t).width>w&&s>4){s*=.95;g.font=fontOf(f,s)}
    g.fillStyle=f.color||'#111111';g.textBaseline='middle';g.textAlign=f.align||'center';
    g.fillText(t,f.align==='left'?x:f.align==='right'?x+w:x+w/2,y+h/2);
  }
}
let rq=0;
async function redraw(){
  const cv=root?.querySelector('#bCanvas');if(!cv||!draft)return;const my=++rq;
  if(bgSrc!==draft.image){bgSrc=draft.image;bg=await loadImg(draft.image)}
  if(my!==rq)return;cv.width=draft.w;cv.height=draft.h;await render(cv.getContext('2d'),draft,previewPerson(),bg);
}

/* ----- UI ----- */
function draw(){
  if(!root)return;const S=C.S;
  const opts=designs.map(d=>`<option value="${esc(d.id)}" ${d.id===selId?'selected':''}>${esc(d.name||'Design')}</option>`).join('');
  const upl=(txt,cls='btn')=>`<label class="${cls}">${txt}<input type="file" accept="image/png,image/jpeg,image/webp" hidden data-b="upload"></label>`;
  if(!draft){root.innerHTML=`<div class="card narrow"><h3>Badges</h3><p>Upload your badge design as a PNG or JPG image, with empty space where the details go. If you made it in Canva or PowerPoint, export it as an image. Then drag boxes onto it for the name, role, committee, country and flag, and the site makes a badge for every participant.</p>${upl('Upload a badge design','btn pri')}${designs.length?`<p class="small">Or pick an existing design: <select data-b="sel" class="auto">${opts}</select></p>`:''}</div>`;return}
  const f=draft.fields[fi];const ppl=people();
  root.innerHTML=`<div class="bgrid"><div>
    <div class="row" style="margin-bottom:10px">${designs.length>1||dirty?`<select data-b="sel" class="auto">${opts}${!designs.find(d=>d.id===draft.id)?`<option selected>${esc(draft.name)} (unsaved)</option>`:''}</select>`:''}${upl('New design','btn sm')}${upl('Replace image','btn sm')}</div>
    <div class="bstage" id="bStage" style="width:min(100%,calc(78vh * ${draft.w/draft.h}));aspect-ratio:${draft.w}/${draft.h}"><canvas id="bCanvas"></canvas>${draft.fields.map((x,i)=>`<div class="bbox ${i===fi?'sel':''}" data-i="${i}" style="left:${x.x*100}%;top:${x.y*100}%;width:${x.w*100}%;height:${x.h*100}%"><span>${esc(label(x.k))}</span><i class="h"></i></div>`).join('')}</div>
    <p class="muted small">Drag a box to move it, drag its corner to resize. Text shrinks to fit its box. Preview shows <select data-b="preview" class="auto inline"><option value="">${esc(previewPerson().fullName)}</option>${S.apps.filter(a=>a.role).slice(0,300).map(a=>`<option value="${esc(a.id)}" ${a.id===previewId?'selected':''}>${esc(fullName(a))}</option>`).join('')}</select></p>
  </div><div class="bside">
    <div class="card"><label>Design name<input data-b="name" value="${esc(draft.name||'')}"></label>
      <p style="margin:12px 0 4px;font-weight:600">Use this design for</p><div class="row">${ROLES.map(r=>`<label class="check"><input type="checkbox" data-b="role" value="${r}" ${draft.roles?.includes(r)?'checked':''}> ${r}</label>`).join('')}</div><p class="muted small" style="margin:2px 0 10px">Leave all unticked to use it for everyone without their own design.</p>
      <label>Printed width in cm<input type="number" min="3" max="20" step="0.1" data-b="widthCm" value="${esc(draft.widthCm||9)}"></label>
      <p class="muted small">Height: ${((draft.widthCm||9)*draft.h/draft.w).toFixed(1)} cm, from the image shape.</p></div>
    <div class="card"><div class="row"><select data-b="newField" class="auto">${FIELDS.map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select><button class="btn sm" data-b="addField">Add box</button></div>
    ${f?`<h3 style="margin-top:14px">${esc(label(f.k))} box</h3>${f.k==='flag'?`<label class="check"><input type="checkbox" data-b="border" ${f.border!==false?'checked':''}> Thin outline around the flag</label>`:`
      <div class="two"><label>Colour<input type="color" data-b="color" value="${esc(f.color||'#111111')}"></label><label>Align<select data-b="align">${['left','center','right'].map(a=>`<option ${a===(f.align||'center')?'selected':''}>${a}</option>`).join('')}</select></label></div>
      <label>Font<select data-b="font">${FONTS.map(x=>`<option ${x===(f.font||FONTS[0])?'selected':''}>${x}</option>`).join('')}</select></label>
      <div class="row"><label class="check"><input type="checkbox" data-b="bold" ${f.bold?'checked':''}> Bold</label><label class="check"><input type="checkbox" data-b="upper" ${f.upper?'checked':''}> Capitals</label></div>`}
      <button class="btn sm ghost danger" data-b="delField">Remove this box</button>`:'<p class="muted small">Click a box on the design to change its colour, font or alignment.</p>'}</div>
    <div class="row"><button class="btn pri" data-b="save" ${dirty?'':'disabled'}>${dirty?'Save design':'Saved'}</button>${dirty&&designs.find(d=>d.id===draft.id)?'<button class="btn ghost" data-b="discard">Discard changes</button>':''}${designs.find(d=>d.id===draft.id)?`<button class="btn ghost danger" data-b="delDesign">Delete design</button>`:''}</div>
    <div class="card"><h3>Print badges</h3><div class="two"><label>Role<select data-b="pfRole"><option value="">Everyone</option>${ROLES.map(r=>`<option ${r===pf.role?'selected':''}>${r}</option>`).join('')}</select></label><label>Committee<select data-b="pfCom"><option value="">All</option>${S.coms.map(c=>`<option value="${esc(c.id)}" ${c.id===pf.com?'selected':''}>${esc(c.abbr||c.name)}</option>`).join('')}</select></label></div>
      <p class="small">${ppl.length} accepted ${ppl.length===1?'person':'people'} with a role. Each badge uses the design for their role. Badges are laid out on A4 pages with cut lines.</p>
      <button class="btn hot" data-b="pdf" ${ppl.length&&!dirty?'':'disabled'}>Make PDF of ${ppl.length} badges</button>${dirty?'<p class="muted small">Save the design first.</p>':''}<p class="small" id="bProg"></p></div>
  </div></div>`;
  redraw();
}
const markDirty=()=>{dirty=true;const b=root.querySelector('[data-b=save]');if(b){b.disabled=false;b.textContent='Save design'}};

document.addEventListener('pointerdown',e=>{
  const box=e.target.closest?.('.bbox');if(!box||!root?.contains(box))return;e.preventDefault();
  const i=+box.dataset.i,st=root.querySelector('#bStage').getBoundingClientRect();
  if(fi!==i){fi=i;draw();}
  const el=root.querySelector(`.bbox[data-i="${i}"]`);
  drag={i,mode:e.target.classList.contains('h')?'size':'move',sx:e.clientX,sy:e.clientY,o:{...draft.fields[i]},st,el};
  el.setPointerCapture?.(e.pointerId);
});
document.addEventListener('pointermove',e=>{
  if(!drag)return;const f=draft.fields[drag.i],o=drag.o,dx=(e.clientX-drag.sx)/drag.st.width,dy=(e.clientY-drag.sy)/drag.st.height;
  if(drag.mode==='move'){f.x=Math.min(1-o.w,Math.max(0,o.x+dx));f.y=Math.min(1-o.h,Math.max(0,o.y+dy))}
  else{f.w=Math.min(1-o.x,Math.max(.03,o.w+dx));f.h=Math.min(1-o.y,Math.max(.02,o.h+dy))}
  Object.assign(drag.el.style,{left:f.x*100+'%',top:f.y*100+'%',width:f.w*100+'%',height:f.h*100+'%'});
  if(!drag.raf)drag.raf=requestAnimationFrame(()=>{if(drag)drag.raf=0;redraw()});
});
document.addEventListener('pointerup',()=>{if(!drag)return;const moved=JSON.stringify(drag.o)!==JSON.stringify(draft.fields[drag.i]);drag=null;if(moved)markDirty()});
document.addEventListener('keydown',e=>{
  if(!mounted()||fi<0||!draft||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName))return;
  const k={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!k)return;e.preventDefault();
  const f=draft.fields[fi],st=e.shiftKey?.01:.002;f.x=Math.min(1-f.w,Math.max(0,f.x+k[0]*st));f.y=Math.min(1-f.h,Math.max(0,f.y+k[1]*st));markDirty();draw();
});

async function prepImage(file){
  const url=URL.createObjectURL(file);try{const im=await loadImg(url);let max=1600,q=.88,out;
    for(let t=0;t<7;t++){const s=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight));const cv=document.createElement('canvas');cv.width=Math.round(im.naturalWidth*s);cv.height=Math.round(im.naturalHeight*s);
      const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);g.drawImage(im,0,0,cv.width,cv.height);
      out={image:cv.toDataURL('image/jpeg',q),w:cv.width,h:cv.height};if(out.image.length<800000)break;max*=.82;q=Math.max(.6,q-.06)}
    return out}finally{URL.revokeObjectURL(url)}
}
const defaultFields=portrait=>[
  {k:'flag',x:.35,y:portrait?.3:.2,w:.3,h:portrait?.16:.3,border:true},
  {k:'fullName',x:.08,y:portrait?.5:.55,w:.84,h:portrait?.08:.12,bold:true,color:'#111111',align:'center',font:FONTS[0]},
  {k:'country',x:.1,y:portrait?.6:.68,w:.8,h:portrait?.055:.09,color:'#333333',align:'center',font:FONTS[0]},
  {k:'committee',x:.1,y:portrait?.67:.79,w:.8,h:portrait?.045:.07,color:'#333333',align:'center',font:FONTS[1]},
  {k:'role',x:.2,y:portrait?.75:.88,w:.6,h:portrait?.05:.08,bold:true,upper:true,color:'#d9462f',align:'center',font:FONTS[0]}];

if(typeof document!=='undefined')document.addEventListener('change',async e=>{
  const t=e.target,b=t.dataset?.b;if(!b||!root?.contains(t))return;
  if(b==='upload'){const file=t.files[0];if(!file)return;
    if(!/^image\//.test(file.type)){toast('Please upload a PNG or JPG image.');return}
    toast('Preparing image…');const im=await prepImage(file);
    const replacing=t.closest('label').textContent.startsWith('Replace')&&draft;
    if(replacing){Object.assign(draft,im)}else{draft={id:C.F.newId('x'),name:'Badge design '+(designs.length+1),roles:[],widthCm:im.w>im.h?10:9,fields:defaultFields(im.h>=im.w),at:Date.now(),...im};selId=draft.id;fi=-1}
    dirty=true;draw();return}
  if(b==='sel'){if(dirty&&!confirmLeave())return;selId=t.value;dirty=false;fi=-1;loadDraft();draw();return}
  if(b==='preview'){previewId=t.value;redraw();return}
  if(b==='pfRole'){pf.role=t.value;draw();return}
  if(b==='pfCom'){pf.com=t.value;draw();return}
  if(b==='role'){draft.roles=[...root.querySelectorAll('[data-b=role]:checked')].map(x=>x.value);markDirty();return}
  if(b==='widthCm'){draft.widthCm=Math.max(3,Math.min(20,+t.value||9));markDirty();draw();return}
  if(b==='name'){draft.name=t.value;markDirty();return}
  const f=draft?.fields[fi];if(!f)return;
  if(['color','align','font'].includes(b))f[b]=t.value;
  if(['bold','upper','border'].includes(b))f[b]=t.checked;
  markDirty();redraw();
});
let leaveArmed=0;
function confirmLeave(){if(Date.now()-leaveArmed<4000)return true;leaveArmed=Date.now();toast('You have unsaved changes. Choose again to discard them.');draw();return false}
if(typeof document!=='undefined')document.addEventListener('click',async e=>{
  const t=e.target.closest?.('[data-b]');if(!t||!root?.contains(t)||t.tagName==='SELECT'||t.tagName==='INPUT'||t.tagName==='LABEL')return;const b=t.dataset.b;
  if(b==='addField'){const k=root.querySelector('[data-b=newField]').value;draft.fields.push(k==='flag'?{k,x:.35,y:.35,w:.3,h:.15,border:true}:{k,x:.1,y:.45,w:.8,h:.07,color:'#111111',align:'center',font:FONTS[0]});fi=draft.fields.length-1;markDirty();draw()}
  if(b==='delField'){draft.fields.splice(fi,1);fi=-1;markDirty();draw()}
  if(b==='discard'){dirty=false;loadDraft();draw()}
  if(b==='save'){t.disabled=true;t.textContent='Saving…';busy=true;
    const ok=await C.save(`conferences/${C.S.cid}/badges/${draft.id}`,{name:draft.name,roles:draft.roles||[],widthCm:draft.widthCm||9,fields:draft.fields,image:draft.image,w:draft.w,h:draft.h,at:draft.at||Date.now()},'set');
    busy=false;if(ok){dirty=false;toast('Design saved')}draw()}
  if(b==='delDesign'){if(t.dataset.armed){busy=true;await C.save(`conferences/${C.S.cid}/badges/${draft.id}`,{},'delete');busy=false;dirty=false;selId=null;draft=null;toast('Design deleted');draw()}else{t.dataset.armed=1;t.textContent='Click again to delete'}}
  if(b==='pdf')makePdf(t);
});

async function makePdf(btn){
  const list=people();if(!list.length)return;busy=true;btn.disabled=true;const prog=root.querySelector('#bProg');
  try{
    const {jsPDF}=await import('jspdf');
    const pdf=new jsPDF({unit:'mm',format:'a4'});const PW=210,PH=297,M=8,G=4;
    const byDesign=new Map();list.forEach(p=>{const d=designFor(p);if(!byDesign.has(d))byDesign.set(d,[]);byDesign.get(d).push(p)});
    let first=true,done=0;
    for(const [d,ps] of byDesign){
      let bw=(d.widthCm||9)*10,bh=bw*d.h/d.w;const fit=Math.min(1,(PW-2*M)/bw,(PH-2*M)/bh);bw*=fit;bh*=fit;
      const cols=Math.max(1,Math.floor((PW-2*M+G)/(bw+G))),rows=Math.max(1,Math.floor((PH-2*M+G)/(bh+G))),per=cols*rows;
      const ox=(PW-(cols*bw+(cols-1)*G))/2,oy=(PH-(rows*bh+(rows-1)*G))/2;
      const im=await loadImg(d.image);const cv=document.createElement('canvas');cv.width=d.w;cv.height=d.h;const g=cv.getContext('2d');
      for(let i=0;i<ps.length;i++){
        if(i%per===0){if(!first)pdf.addPage();first=false}
        const k=i%per,x=ox+(k%cols)*(bw+G),y=oy+Math.floor(k/cols)*(bh+G);
        await render(g,d,ps[i],im);pdf.addImage(cv.toDataURL('image/jpeg',.92),'JPEG',x,y,bw,bh,undefined,'FAST');
        pdf.setDrawColor(180);pdf.setLineWidth(.1);pdf.rect(x,y,bw,bh);
        done++;if(done%5===0){prog.textContent=`Making badge ${done} of ${list.length}…`;await new Promise(r=>setTimeout(r))}
      }
    }
    const name=(C.S.conf?.name||'badges').replace(/[^\w-]+/g,'-')+'-badges.pdf';
    pdf.save(name);prog.textContent=`Done: ${list.length} badges in ${name}.`;
  }catch(err){console.error(err);prog.textContent='Could not make the PDF: '+(err?.message||err)}
  finally{busy=false;btn.disabled=false}
}
