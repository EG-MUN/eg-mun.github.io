export const $=s=>document.querySelector(s);
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const ROLES=['Delegate','Chair','Observer','Media team','Usher'];
export const NEEDS_COM=['Delegate','Chair','Observer'];
export const NEEDS_COUNTRY=['Delegate','Observer'];
export const STATUS=['New','Accepted','Waitlisted','Rejected'];
export const AWARD_TYPES=['Best Delegate','Outstanding Delegate','Honourable Mention','Best Position Paper','Verbal Mention'];
export const fullName=a=>(a?.firstName||a?.surname)?`${a.firstName||''} ${a.surname||''}`.trim():(a?.name||'');
export const splitName=n=>{const p=String(n||'').trim().split(/\s+/);return {firstName:p[0]||'',surname:p.slice(1).join(' ')}};
export const countriesOf=c=>Array.isArray(c?.countries)?c.countries:String(c?.countries||'').split('\n').map(s=>s.trim()).filter(Boolean);
let toastT;
export function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),2800)}
export function fmtDate(d){if(!d)return '';const x=new Date(d+'T12:00:00');return isNaN(x)?d:x.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}
export function fmtRange(a,b){if(!a)return '';if(!b||a===b)return fmtDate(a);return fmtDate(a)+' to '+fmtDate(b)}
export const errMsg=e=>{const c=e?.code||'';const m={'auth/invalid-credential':'Wrong email or password.','auth/wrong-password':'Wrong email or password.','auth/user-not-found':'No account with that email.','auth/email-already-in-use':'An account with this email already exists. Try signing in.','auth/weak-password':'Use a password of at least 6 characters.','auth/invalid-email':'That email address does not look right.','permission-denied':'You do not have permission to do that.','auth/popup-closed-by-user':'Sign-in window was closed.','unavailable':'Could not reach the server. Check your connection.'};return m[c]||e?.message||'Something went wrong.'};

/* Spreadsheet import: paste rows copied from Google Sheets or Excel. */
export function parseTable(t){
  const d=t.split('\n')[0].includes('\t')?'\t':',';const rows=[];let row=[],f='',q=false;
  for(let i=0;i<t.length;i++){const ch=t[i];
    if(q){if(ch==='"'){if(t[i+1]==='"'){f+='"';i++}else q=false}else f+=ch}
    else if(ch==='"')q=true;else if(ch===d){row.push(f);f=''}else if(ch==='\n'){row.push(f);rows.push(row);row=[];f=''}else if(ch!=='\r')f+=ch}
  row.push(f);rows.push(row);return rows.filter(r=>r.some(x=>x.trim()));
}
export function mapImport(t,coms){
  const rows=parseTable(t);if(rows.length<2)return null;
  const H=rows[0].map(h=>h.toLowerCase().trim());
  const find=re=>H.findIndex(h=>re.test(h));
  const com=n=>H.findIndex(h=>/committee/.test(h)&&new RegExp(n).test(h));
  const M={firstName:find(/first name|given name|^first/),surname:find(/surname|last name|family name/),name:find(/full name|^name$|your name|student name|^name /),
    email:find(/mail/),phone:find(/phone|mobile|whatsapp/),school:find(/school|universit|institution/),grade:find(/grade|year|age/),
    wantRole:find(/role|position|apply(ing)? as/),p1:com('1|first'),p2:com('2|second'),p3:com('3|third'),countryPrefs:find(/countr/),experience:find(/experience|conferences/),motivation:find(/why|motivat/)};
  if(M.p1<0)M.p1=find(/committee/);
  if(M.name<0&&M.firstName<0)return null;
  const matchCom=v=>{v=v.trim().toLowerCase();const c=coms.find(c=>c.name.toLowerCase()===v||(c.abbr||'').toLowerCase()===v||(c.abbr&&v.includes(c.abbr.toLowerCase())));return c?c.id:v};
  const matchRole=v=>ROLES.find(r=>v.toLowerCase().includes(r.toLowerCase().split(' ')[0]))||'Delegate';
  const out=rows.slice(1).map(r=>{const o={status:'New',submittedAt:Date.now(),source:'import'};
    for(const[k,i]of Object.entries(M)){if(i<0)continue;let v=(r[i]||'').trim();if(/^p\d$/.test(k))v=v?matchCom(v):'';if(k==='wantRole')v=matchRole(v);o[k]=v}
    if(o.name&&!o.firstName){Object.assign(o,splitName(o.name))}delete o.name;
    if(!o.wantRole)o.wantRole='Delegate';return o}).filter(o=>o.firstName||o.surname);
  out.cols=Object.entries(M).filter(([,i])=>i>=0).map(([k])=>k);return out;
}
