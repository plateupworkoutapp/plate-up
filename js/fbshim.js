/* Plate Up: Firebase sign-in + the small db/user layer the app talks to */
window.FB_MODE=true;
firebase.initializeApp({
  apiKey:"AIzaSyAz7XaGK1_EY9N4kXJV7FJ08FzHeCoM2iI",
  authDomain:"plate-up-36d9c.firebaseapp.com",
  projectId:"plate-up-36d9c",
  storageBucket:"plate-up-36d9c.firebasestorage.app",
  messagingSenderId:"644054890526",
  appId:"1:644054890526:web:49b59051d4e66363ed560f"
});
(function(){
const auth=firebase.auth(),fs=firebase.firestore();
try{fs.settings({experimentalAutoDetectLongPolling:true,merge:true})}catch(e){}
try{fs.enablePersistence({synchronizeTabs:true}).catch(()=>{})}catch(e){}
const mapErr=e=>{const c=e&&e.code;return {code:c||'unavailable',message:(e&&e.message)||''}};
const wrapP=p=>p.catch(e=>{throw mapErr(e)});
/* ask to hear when saved data is confirmed as current, even if nothing changed; skip events that change nothing else */
const watch=(ref,next,err)=>{let first=true,cache,last;return ref.onSnapshot({includeMetadataChanges:true},snap=>{
  const c=snap.metadata.fromCache,j=snap.docs?null:JSON.stringify(snap.exists?snap.data():null);
  const changed=snap.docs?snap.docChanges().length>0:j!==last;
  if(!first&&!changed&&c===cache)return;
  first=false;cache=c;last=j;next(snap)},e=>err&&err(mapErr(e)))};
const docApi=path=>{const r=fs.doc(path);return {
  id:r.id,path,
  get:()=>wrapP(r.get()),
  set:d=>wrapP(r.set(d)),
  update:d=>wrapP(r.update(d)),
  removeField:path=>wrapP(r.update(new firebase.firestore.FieldPath(...path),firebase.firestore.FieldValue.delete())),
  delete:()=>wrapP(r.delete()),
  onSnapshot:(next,err)=>watch(r,next,err),
  collection:p=>colApi(path+'/'+p)}};
const colApi=(path,q)=>{const c=fs.collection(path),r=q||c,fld=f=>f==='__name__'?firebase.firestore.FieldPath.documentId():f;return {
  path,doc:id=>docApi(path+'/'+(id||c.doc().id)),
  where:(f,op,v)=>colApi(path,r.where(fld(f),op,v)),
  orderBy:(f,d)=>colApi(path,r.orderBy(fld(f),d||'asc')),
  limit:n=>colApi(path,r.limit(n)),
  get:()=>wrapP(r.get()),
  onSnapshot:(next,err)=>watch(r,next,err)}};
const db={doc:docApi,collection:colApi};
let ownerP=null;
const isOwner=()=>{if(!auth.currentUser)return Promise.resolve(false);
  if(!ownerP)ownerP=fs.doc('admin/ownercheck').get().then(()=>true).catch(()=>false);return ownerP};
const user={
  id:async()=>auth.currentUser?auth.currentUser.uid:null,
  isOwner,canEdit:isOwner,can:async()=>null,
  me:async()=>({id:auth.currentUser?auth.currentUser.uid:null,name:auth.currentUser?auth.currentUser.email:'',email:auth.currentUser?auth.currentUser.email:null,isOwner:await isOwner(),canEdit:await isOwner(),avatarUrl:'',color:'#2366e0'}),
  profiles:async ids=>Object.fromEntries([].concat(ids).map(i=>[i,{id:i,name:'',avatarUrl:'',color:'#2366e0',isMe:false}]))
};
window.claude={use:async n=>n==='db'?db:n==='user'?user:null};
window.FB_LOGOUT=()=>{try{localStorage.removeItem('ll_session')}catch(e){}auth.signOut().then(()=>location.reload())};
/* account changes from Settings > Account. Each one re-checks the current password first. */
const AMSG={'auth/invalid-email':'That email doesn’t look right.','auth/email-already-in-use':'That email already has an account.','auth/weak-password':'Use at least 8 characters.','auth/too-many-requests':'Too many tries. Wait a few minutes and try again.','auth/network-request-failed':'No internet connection. Try again when you’re online.','auth/operation-not-allowed':'Email changes are turned off for this app.'};
const reauth=async cur=>{const u=auth.currentUser;if(!u)throw {message:'You’re signed out. Log in again.'};if(!cur)throw {message:'Enter your current password.'};
  try{await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email,cur))}
  catch(e){throw {message:/invalid-credential|wrong-password|missing-password|invalid-login/.test(e.code||'')?'Your current password is wrong.':AMSG[e.code]||'Couldn’t check your password. Try again.'}}};
window.FB_ACCOUNT={
  email:()=>auth.currentUser?auth.currentUser.email:'',
  reauth,
  changePassword:async(cur,nw)=>{await reauth(cur);try{await auth.currentUser.updatePassword(nw)}catch(e){throw {message:AMSG[e.code]||'Couldn’t change your password. Try again.'}}},
  changeEmail:async(cur,em)=>{await reauth(cur);try{await auth.currentUser.verifyBeforeUpdateEmail(em)}catch(e){throw {message:AMSG[e.code]||'Couldn’t change your email. Try again.'}}},
  deleteUser:()=>auth.currentUser?auth.currentUser.delete():Promise.resolve()
};

/* ---------- sign-in screen ---------- */
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let mode='login',err='',info='',busy=false,started=false;
const MSG={'auth/invalid-email':'That email doesn’t look right.','auth/missing-password':'Enter your password.','auth/weak-password':'Use at least 8 characters.','auth/email-already-in-use':'That email already has an account. Log in instead.','auth/invalid-credential':'Wrong email or password.','auth/wrong-password':'Wrong email or password.','auth/user-not-found':'No account with that email.','auth/too-many-requests':'Too many tries. Wait a few minutes and try again.','auth/network-request-failed':'No internet connection. Try again when you’re online.'};
function screen(){
  if(started)return;
  const app=$('#app');
  if(mode==='verify'){
    const u=auth.currentUser;
    app.innerHTML=`<div class="gate"><div class="top pad">${window.PU_LOGO||""}<h1>Plate Up</h1><p class="mute">Check your email</p></div><div class="pad"><div class="card">
      <h2>Verify your email</h2><p class="mute">We sent a link to ${esc(u&&u.email)}. Tap it, then come back and tap Continue. Check spam if you don’t see it.</p>
      <div class="err" role="alert">${esc(err)}</div><p class="mute" role="status">${esc(info)}</p>
      <button class="btn-red btn-wide" id="vDone">I verified it, continue</button>
      <div class="row" style="margin-top:10px"><button class="grow" id="vResend">Resend email</button><button class="grow ghost" id="vSkip">Skip for now</button></div>
      <button class="ghost" style="width:100%;margin-top:8px" id="vOut">Use a different account</button></div></div></div>`;
    $('#vDone').onclick=async()=>{await u.reload();await u.getIdToken(true);if(auth.currentUser.emailVerified)go();else{err='Not verified yet. Tap the link in the email first.';screen()}};
    $('#vResend').onclick=()=>u.sendEmailVerification().then(()=>{info='Sent again.';err='';screen()}).catch(e=>{err=MSG[e.code]||e.message;screen()});
    $('#vSkip').onclick=go;$('#vOut').onclick=()=>auth.signOut();
    return;
  }
  const su=mode==='signup',fp=mode==='forgot';
  app.innerHTML=`<div class="gate"><div class="top pad">${window.PU_LOGO||""}<h1>Plate Up</h1><p class="mute">Log every set. Load the bar. Beat your friends.</p></div><div class="pad">
  <form class="card" id="authForm" novalidate>
    <h2>${fp?'Reset your password':su?'Create your account':'Log in'}</h2>
    <label for="aEmail">Email</label><input id="aEmail" type="email" autocomplete="email" autocapitalize="off" spellcheck="false" value="${esc(window.__aEmail||'')}">
    ${fp?'':`<label for="aPass">Password</label><input id="aPass" type="password" autocomplete="${su?'new-password':'current-password'}">${su?'<div class="mute">At least 8 characters.</div>':''}`}
    <div class="err" role="alert">${esc(err)}</div><p class="mute" role="status" style="margin:0">${esc(info)}</p>
    <button class="btn-red btn-wide" type="submit" ${busy?'disabled':''}>${busy?'One sec…':fp?'Send reset link':su?'Create account':'Log in'}</button>
    <div class="row" style="margin-top:12px;justify-content:space-between">
      <button type="button" class="ghost" id="aSwap">${su||fp?'I have an account':'New here? Sign up'}</button>
      ${fp||su?'':'<button type="button" class="ghost" id="aForgot">Forgot password?</button>'}</div>
  </form></div></div>`;
  $('#aSwap').onclick=()=>{window.__aEmail=$('#aEmail').value;mode=su||fp?'login':'signup';err=info='';screen()};
  const f=$('#aForgot');if(f)f.onclick=()=>{window.__aEmail=$('#aEmail').value;mode='forgot';err=info='';screen()};
  $('#authForm').onsubmit=async ev=>{ev.preventDefault();const email=$('#aEmail').value.trim(),pw=$('#aPass')?.value||'';window.__aEmail=email;err=info='';
    if(su&&pw.length<8){err='Use at least 8 characters.';return screen()}
    busy=true;screen();
    try{
      if(fp){await auth.sendPasswordResetEmail(email);info='Reset link sent. Check your email.';mode='login'}
      else if(su){const c=await auth.createUserWithEmailAndPassword(email,pw);await c.user.sendEmailVerification().catch(()=>{})}
      else await auth.signInWithEmailAndPassword(email,pw);
    }catch(e){err=MSG[e.code]||'Something went wrong. Try again.'}
    busy=false;screen();
  };
}
function go(){if(started)return;started=true;try{localStorage.setItem('ll_session',JSON.stringify(auth.currentUser.uid))}catch(e){}window.__startApp&&window.__startApp()}
auth.onAuthStateChanged(u=>{
  if(started){if(!u)location.reload();return}
  if(!u){mode=mode==='verify'?'login':mode;return screen()}
  if(!u.emailVerified&&!sessionStorage.getItem('pu_skipv')){mode='verify';return screen()}
  go();
});
document.addEventListener('click',e=>{if(e.target&&e.target.id==='vSkip')try{sessionStorage.setItem('pu_skipv','1')}catch(x){}});
})();
