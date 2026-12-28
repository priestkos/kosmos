const IMG='assets/images/';
const SHOTS=[1,2,3,4,5,6,7,8,10,11,12];
const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];

/* =====================================================================
   3D ROOM: the photo is draped over a mesh pushed out by its depth map
   (Nano Banana 3 metric depth). Only the pointer moves the camera, so
   near furniture slides against the far walls.
   ===================================================================== */
const Room=(function(){
  const cv=$('#room');
  const gl=cv.getContext('webgl',{antialias:true,alpha:false,premultipliedAlpha:false});
  if(!gl){document.documentElement.classList.add('no-gl');return {setExposure(){},ok:false};}
  const VTF=gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS)>0;

  // projector the photo was "taken" with: vertical fov 52°, 16:9
  const TV=Math.tan(26*Math.PI/180), ASP=16/9, TH=TV*ASP, ZN=2.0, ZF=6.0;
  const COLS=320, ROWS=180;
  const uvs=new Float32Array((COLS+1)*(ROWS+1)*2);
  for(let j=0,k=0;j<=ROWS;j++)for(let i=0;i<=COLS;i++){uvs[k++]=i/COLS;uvs[k++]=j/ROWS;}
  const idx=new Uint16Array(COLS*ROWS*6);
  for(let j=0,k=0;j<ROWS;j++)for(let i=0;i<COLS;i++){const a=j*(COLS+1)+i,b=a+1,c=a+COLS+1,d=c+1;idx.set([a,b,d,a,d,c],k);k+=6;}

  const sh=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);return s;};
  const prog=(vs,fs)=>{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,vs));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);return p;};

  const roomP=prog(`
    attribute vec2 aUV; uniform mat4 uVP; uniform sampler2D uDepth; uniform vec2 uTexel; uniform float uHasD;
    varying vec2 vUV; varying float vZ; varying float vS;
    float dz(vec2 uv){ return mix(${ZF.toFixed(2)},${ZN.toFixed(2)},texture2D(uDepth,uv).r); }
    void main(){
      vUV=aUV;
      float z=uHasD>0.5?dz(aUV):4.0;
      // depth jump around this vertex: high on the edges of furniture (stretched skin)
      vS=uHasD>0.5?abs(dz(aUV+vec2(uTexel.x,0.))-dz(aUV-vec2(uTexel.x,0.)))+abs(dz(aUV+vec2(0.,uTexel.y))-dz(aUV-vec2(0.,uTexel.y))):0.0;
      vZ=z;
      vec3 p=vec3((aUV.x*2.0-1.0)*${TH.toFixed(5)}*z,(aUV.y*2.0-1.0)*${TV.toFixed(5)}*z,-z);
      gl_Position=uVP*vec4(p,1.0);
    }`,
  `precision highp float;
    uniform sampler2D uTex; uniform float uT; uniform float uExp; uniform vec2 uMouse;
    varying vec2 vUV; varying float vZ; varying float vS;
    float hash(float n){return fract(sin(n)*43758.5453);}
    void main(){
      vec3 col=texture2D(uTex,vUV).rgb;
      // stretched skin between near and far surfaces reads as shadow
      col*=1.0-0.55*smoothstep(0.25,0.9,vS);
      // the bedside lamp breathes a little
      float fl=0.93+0.05*sin(uT*5.3+hash(floor(uT*7.0))*2.0)+0.03*sin(uT*13.1);
      float lamp=exp(-pow(distance(vUV*vec2(1.778,1.0),vec2(0.536*1.778,0.50))*6.0,2.0));
      col*=1.0+lamp*(fl-0.93)*3.0;
      col+=vec3(0.45,0.10,0.05)*lamp*0.08*fl;
      // a soft torch that follows the pointer
      float torch=exp(-pow(distance(vUV*vec2(1.778,1.0),uMouse*vec2(1.778,1.0))*3.0,2.0));
      col*=1.0+torch*0.3;
      // depth fog toward the back wall
      col=mix(col,vec3(0.03,0.0,0.01),smoothstep(${ZN.toFixed(1)},${ZF.toFixed(1)},vZ)*0.22);
      gl_FragColor=vec4(col*uExp,1.0);
    }`);

  // dust motes inside the room volume
  const BB=-1.6, BT=1.6;
  const DUST=still?0:360; const dust=new Float32Array(DUST*4);
  for(let i=0;i<DUST;i++){const z=2.4+Math.random()*3.2;dust[i*4]=(Math.random()*2-1)*TH*z*0.8;dust[i*4+1]=BB+Math.random()*(BT-BB);dust[i*4+2]=-z;dust[i*4+3]=Math.random();}
  const dustP=prog(`
    attribute vec4 aD; uniform mat4 uVP; uniform float uT; uniform float uH; varying float vA;
    void main(){
      vec3 p=aD.xyz; float s=aD.w;
      p.y=mod(p.y+uT*(0.03+0.05*s)-(${BB.toFixed(3)}),${(BT-BB).toFixed(3)})+(${BB.toFixed(3)});
      p.x+=sin(uT*0.3+s*20.0)*0.12;
      vec4 c=uVP*vec4(p,1.0); gl_Position=c;
      gl_PointSize=(1.0+2.2*s)*uH/(c.w*80.0);
      vA=(0.2+0.5*s)*smoothstep(7.0,2.2,c.w);
    }`,
  `precision mediump float; varying float vA;
    void main(){ float d=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.0,d)*vA; gl_FragColor=vec4(1.0,0.5,0.4,1.0)*a; }`);


  // ---- K'os Mos: a real 3D mesh (Hunyuan3D from her turnaround) drawn as foxfire particles,
  //      48k surface samples coloured from the turnaround art; turns in 3D with the pointer
  const KX=0.76, KZ=2.8755, KOY=-0.1153;             // seated on the bench: place, seat height
  const MS=1.91;                                      // mesh units -> room units (seat on bench top, boots on floor)
  const KP=window.KOS_PTS||null;
  const b64=s=>{const r=atob(s),o=new Uint8Array(r.length);for(let i=0;i<r.length;i++)o[i]=r.charCodeAt(i);return o;};
  const KVS=`
    attribute vec3 aP; attribute vec3 aN; attribute vec3 aC; attribute float aS;
    uniform mat4 uVP; uniform float uYaw; uniform float uT; uniform float uH; uniform vec3 uEye; uniform float uMove;
    varying vec3 vC; varying float vA;
    void main(){
      vec3 p=aP*${(0.56*MS).toFixed(4)}; vec3 n=aN;
      p+=n*sin(uT*2.2+aS*61.0)*0.006*uMove;                 // foxfire flutter
      float c=cos(uYaw), s=sin(uYaw);
      p=vec3(c*p.x+s*p.z, p.y, -s*p.x+c*p.z); n=vec3(c*n.x+s*n.z, n.y, -s*n.x+c*n.z);
      vec3 w=p+vec3(${KX.toFixed(3)}, ${KOY.toFixed(4)}, -${KZ.toFixed(4)});
      vec4 cl=uVP*vec4(w,1.0); gl_Position=cl;
      float f=dot(normalize(n),normalize(uEye-w));
      vA=mix(0.18,1.0,smoothstep(-0.25,0.35,f))*(0.78+0.22*sin(uT*3.1+aS*97.0)*uMove);
      vC=aC;
      gl_PointSize=(1.3+2.6*aS)*uH/(cl.w*230.0);
    }`;
  const kosP=prog(KVS,`precision mediump float; varying vec3 vC; varying float vA; uniform float uExp;
    void main(){ float d=length(gl_PointCoord-0.5); float k=smoothstep(0.5,0.0,d);
      vec3 col=vC*(k*k*1.5+k*0.35)+vec3(1.0,0.82,0.55)*pow(k,6.0)*0.35;
      gl_FragColor=vec4(col*vA*1.15*uExp,1.0); }`);
  const kosL=prog(KVS,`precision mediump float; varying float vA; uniform float uExp;
    void main(){ gl_FragColor=vec4(vec3(0.96,0.69,0.25)*0.22*vA*uExp,1.0); }`);
  let kN=0,kE=0,kb=null,ksb=null,keb=null;
  if(KP){
    const raw=b64(KP.p); kN=KP.n;
    kb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,kb);gl.bufferData(gl.ARRAY_BUFFER,raw,gl.STATIC_DRAW);
    ksb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,ksb);gl.bufferData(gl.ARRAY_BUFFER,b64(KP.z),gl.STATIC_DRAW);
    const e=b64(KP.e); kE=e.length/2;
    keb=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,keb);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(e.buffer),gl.STATIC_DRAW);
  }
  const kAttr=(pr)=>{
    const L=n=>gl.getAttribLocation(pr,n), aP=L('aP'),aN=L('aN'),aC=L('aC'),aS=L('aS');
    gl.bindBuffer(gl.ARRAY_BUFFER,kb);
    gl.enableVertexAttribArray(aP);gl.vertexAttribPointer(aP,3,gl.SHORT,true,12,0);
    gl.enableVertexAttribArray(aN);gl.vertexAttribPointer(aN,3,gl.BYTE,true,12,6);
    gl.enableVertexAttribArray(aC);gl.vertexAttribPointer(aC,3,gl.UNSIGNED_BYTE,true,12,9);
    gl.bindBuffer(gl.ARRAY_BUFFER,ksb);gl.enableVertexAttribArray(aS);gl.vertexAttribPointer(aS,1,gl.UNSIGNED_BYTE,true,1,0);
    return [aP,aN,aC,aS];
  };
  // soft contact shadow under her boots
  const shP=prog(`attribute vec2 aUV; uniform mat4 uVP; varying vec2 vQ;
    void main(){ vQ=aUV*2.0-1.0; gl_Position=uVP*vec4(${KX.toFixed(3)}+vQ.x*0.34, -0.437, -2.74+vQ.y*0.12, 1.0); }`,
  `precision mediump float; varying vec2 vQ; uniform float uExp;
    void main(){ float a=smoothstep(1.0,0.0,length(vQ))*0.55; gl_FragColor=vec4(0.0,0.0,0.0,a*min(uExp*1.4,1.0)); }`);
  const qb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,qb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,1,1,0,0,1,1,0,1]),gl.STATIC_DRAW);
  const ub=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,ub);gl.bufferData(gl.ARRAY_BUFFER,uvs,gl.STATIC_DRAW);
  const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,idx,gl.STATIC_DRAW);
  const db=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,db);gl.bufferData(gl.ARRAY_BUFFER,dust,gl.STATIC_DRAW);
  const U=(p,n)=>gl.getUniformLocation(p,n);

  // ---- matrices
  const persp=(fy,a,n,f)=>{const t=1/Math.tan(fy/2),nf=1/(n-f);return[t/a,0,0,0, 0,t,0,0, 0,0,(f+n)*nf,-1, 0,0,2*f*n*nf,0];};
  const mul=(a,b)=>{const o=new Array(16);for(let i=0;i<4;i++)for(let j=0;j<4;j++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+j]*b[i*4+k];o[i*4+j]=s;}return o;};
  const look=(e,c,u)=>{let z=[e[0]-c[0],e[1]-c[1],e[2]-c[2]];let l=Math.hypot(...z);z=z.map(v=>v/l);
    let x=[u[1]*z[2]-u[2]*z[1],u[2]*z[0]-u[0]*z[2],u[0]*z[1]-u[1]*z[0]];l=Math.hypot(...x);x=x.map(v=>v/l);
    const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];
    return[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-(x[0]*e[0]+x[1]*e[1]+x[2]*e[2]),-(y[0]*e[0]+y[1]*e[1]+y[2]*e[2]),-(z[0]*e[0]+z[1]*e[1]+z[2]*e[2]),1];};

  let exp=0, expGoal=0.06;
  let mx=0.5,my=0.5,smx=0.5,smy=0.5;
  addEventListener('pointermove',e=>{mx=e.clientX/innerWidth;my=e.clientY/innerHeight;});

  let failed=false;
  const mkTex=(src,fmt,done)=>{const t=gl.createTexture();const im=new Image();
    im.onerror=()=>{failed=true;document.documentElement.classList.add('no-gl');};
    im.onload=()=>{gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    gl.texImage2D(gl.TEXTURE_2D,0,fmt,fmt,gl.UNSIGNED_BYTE,im);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);done();};im.src=src;return t;};
  let ready=0, hasD=0;
  const tex=mkTex('assets/room2.webp',gl.RGB,()=>{ready++;});
  const dtex=mkTex('assets/depth.png',gl.LUMINANCE,()=>{hasD=VTF?1:0;ready++;});

  function size(){const r=Math.min(devicePixelRatio||1,2);cv.width=Math.round(innerWidth*r);cv.height=Math.round(innerHeight*r);gl.viewport(0,0,cv.width,cv.height);}
  size(); addEventListener('resize',size);

  let t0=performance.now(), last=t0;
  function frame(now){
    if(failed)return;
    const dt=Math.min(.05,(now-last)/1000); last=now; const T=(now-t0)/1000;
    exp+=(expGoal-exp)*(1-Math.pow(0.02,dt));
    smx+=(mx-smx)*(1-Math.pow(0.006,dt)); smy+=(my-smy)*(1-Math.pow(0.006,dt));
    // pointer only: the eye slides, and keeps looking at a pivot mid-room
    const px=(smx-0.5)*0.34, py=(0.5-smy)*0.18;
    const eye=[px,py,0], tgt=[px*0.25,py*0.25,-4];
    const a=cv.width/cv.height; const tv=Math.min(TV,TH/a)*0.90;
    const VP=mul(persp(2*Math.atan(tv),a,0.05,40),look(eye,tgt,[0,1,0]));

    gl.clearColor(0.02,0.01,0.015,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    if(ready>=2){
      gl.disable(gl.BLEND);gl.enable(gl.DEPTH_TEST);
      gl.useProgram(roomP);gl.bindBuffer(gl.ARRAY_BUFFER,ub);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);
      const ap=gl.getAttribLocation(roomP,'aUV');gl.enableVertexAttribArray(ap);gl.vertexAttribPointer(ap,2,gl.FLOAT,false,0,0);
      gl.uniformMatrix4fv(U(roomP,'uVP'),false,VP);
      gl.uniform1f(U(roomP,'uT'),still?0:T);gl.uniform1f(U(roomP,'uExp'),exp);gl.uniform1f(U(roomP,'uHasD'),hasD);
      gl.uniform2f(U(roomP,'uTexel'),1.5/COLS,1.5/ROWS);
      gl.uniform2f(U(roomP,'uMouse'),smx,1-smy);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1i(U(roomP,'uTex'),0);
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,dtex);gl.uniform1i(U(roomP,'uDepth'),1);
      gl.drawElements(gl.TRIANGLES,idx.length,gl.UNSIGNED_SHORT,0);
      gl.disableVertexAttribArray(ap);
      if(kN){
        gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.disable(gl.DEPTH_TEST);
        gl.useProgram(shP);gl.bindBuffer(gl.ARRAY_BUFFER,qb);const sa=gl.getAttribLocation(shP,'aUV');
        gl.enableVertexAttribArray(sa);gl.vertexAttribPointer(sa,2,gl.FLOAT,false,0,0);
        gl.uniformMatrix4fv(U(shP,'uVP'),false,VP);gl.uniform1f(U(shP,'uExp'),exp);gl.drawArrays(gl.TRIANGLES,0,6);gl.disableVertexAttribArray(sa);
        gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.blendFunc(gl.ONE,gl.ONE);
        const yaw=(smx-0.5)*0.5;   // a slow swivel on the bench
        for(const [pr,lines] of [[kosL,true],[kosP,false]]){
          gl.useProgram(pr); const at=kAttr(pr);
          gl.uniformMatrix4fv(U(pr,'uVP'),false,VP);gl.uniform1f(U(pr,'uYaw'),yaw);gl.uniform1f(U(pr,'uT'),T);
          gl.uniform1f(U(pr,'uH'),cv.height);gl.uniform3f(U(pr,'uEye'),eye[0],eye[1],eye[2]);gl.uniform1f(U(pr,'uMove'),still?0:1);
          gl.uniform1f(U(pr,'uExp'),Math.min(exp,1.0));
          if(lines){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,keb);gl.drawElements(gl.LINES,kE,gl.UNSIGNED_SHORT,0);}
          else gl.drawArrays(gl.POINTS,0,kN);
          at.forEach(x=>gl.disableVertexAttribArray(x));
        }
        gl.depthMask(true);
      }
      if(DUST){
        gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);
        gl.useProgram(dustP);gl.bindBuffer(gl.ARRAY_BUFFER,db);
        const ad=gl.getAttribLocation(dustP,'aD');gl.enableVertexAttribArray(ad);gl.vertexAttribPointer(ad,4,gl.FLOAT,false,0,0);
        gl.uniformMatrix4fv(U(dustP,'uVP'),false,VP);gl.uniform1f(U(dustP,'uT'),T);gl.uniform1f(U(dustP,'uH'),cv.height*exp);
        gl.drawArrays(gl.POINTS,0,DUST);gl.disableVertexAttribArray(ad);gl.depthMask(true);
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return {ok:true,setExposure(v){expGoal=v;}};
})();

/* =====================================================================
   SECTIONS
   ===================================================================== */
const pane=$('.pane');
// one page, no hash routes: drop any stale #fragment from old links
if(location.hash){try{history.replaceState(null,'',location.pathname+location.search);}catch(e){}}
const GLYPHS='紅蓮妖狐月夜影炎魂狐火艶縛鎖紐鞭主従契約夢幻闇桜刃血蜜';
function scramble(el){
  // kanji resolve into English, left to right
  const final=el.dataset.text||(el.dataset.text=el.textContent); if(still)return; let f=0; const total=20;
  // each kanji takes exactly the width of the letter it replaces, so the line never grows or wraps
  const meas=final.split('').map(c=>{const s=document.createElement('span');s.textContent=c;return s;});
  el.replaceChildren(...meas);
  const w=meas.map(s=>s.getBoundingClientRect().width);
  clearInterval(el._t); el._t=setInterval(()=>{f++;
    const frag=document.createDocumentFragment();
    final.split('').forEach((c,i)=>{
      if(c===' '||c==="'"||i<f*final.length/total)frag.appendChild(document.createTextNode(c));
      else{const s=document.createElement('span');s.setAttribute('data-k','');s.style.width=w[i]+'px';s.textContent=GLYPHS[Math.random()*GLYPHS.length|0];frag.appendChild(s);}
    });
    el.replaceChildren(frag);
    if(f>=total){clearInterval(el._t);el.textContent=final;}},40);
}
function show(){
  if(pane.classList.contains('on'))return; pane.classList.add('on');
  const t=pane.querySelector('[data-scramble]'); if(t)scramble(t);
}
/* links dropdown */
(()=>{const dd=$('#dd'),b=$('#dd-btn');
  const set=o=>{dd.classList.toggle('open',o);b.setAttribute('aria-expanded',o);};
  b.addEventListener('click',e=>{e.stopPropagation();const o=!dd.classList.contains('open');set(o);if(o)dd.querySelector('a').focus({preventScroll:true});});
  document.addEventListener('click',e=>{if(!dd.contains(e.target))set(false);});
  dd.addEventListener('focusout',e=>{if(!dd.contains(e.relatedTarget))set(false);});
  addEventListener('keydown',e=>{if(!dd.classList.contains('open'))return;
    if(e.key==='Escape'){set(false);b.focus();return;}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();e.stopImmediatePropagation();const a=[...dd.querySelectorAll('a')],k=a.indexOf(document.activeElement);
      a[(k+(e.key==='ArrowDown'?1:-1)+a.length)%a.length].focus({preventScroll:true});}});
})();

/* portraits: small carousel in the profile; a click opens the lightbox */
const track=$('#car-track'), count=$('#car-count'); let car=0, shot=0;
SHOTS.forEach((s,k)=>{const b=document.createElement('button');b.type='button';b.setAttribute('aria-label','Open portrait '+(k+1)+' of '+SHOTS.length);
  const im=new Image();im.src=IMG+'thumbs/'+s+'.webp';im.alt='';im.loading=k?'lazy':'eager';b.appendChild(im);b.addEventListener('click',()=>openLB(k));track.appendChild(b);});
function showCar(k){car=(k+SHOTS.length)%SHOTS.length;track.style.transform='translateX('+(-100*car)+'%)';
  count.textContent=String(car+1).padStart(2,'0')+' / '+String(SHOTS.length).padStart(2,'0');
  [...track.children].forEach((b,j)=>{b.tabIndex=j===car?0:-1;b.setAttribute('aria-hidden',j!==car);});}
$('#car-prev').onclick=()=>showCar(car-1); $('#car-next').onclick=()=>showCar(car+1);
showCar(0);
const lb=$('#lb'), lbImg=$('#lb-img'); let lbFrom=null;
function showLB(k){shot=(k+SHOTS.length)%SHOTS.length;lbImg.src=IMG+SHOTS[shot]+'.jpg';}
function openLB(k){lbFrom=document.activeElement;showLB(k);lb.classList.add('open');$('#lb-x').focus();}
function closeLB(){lb.classList.remove('open');showCar(shot);lbFrom&&lbFrom.focus();}
$('#lb-prev').onclick=()=>showLB(shot-1); $('#lb-next').onclick=()=>showLB(shot+1); $('#lb-x').onclick=closeLB;
lb.addEventListener('click',e=>{if(e.target===lb)closeLB();});
addEventListener('keydown',e=>{if(!lb.classList.contains('open'))return;
  if(e.key==='Escape')closeLB(); if(e.key==='ArrowRight')showLB(shot+1); if(e.key==='ArrowLeft')showLB(shot-1);});

/* HUD: Eorzea time (1 Eorzean hour = 175 real seconds) */
const et=$('#et');
function clock(){const em=Math.floor(Date.now()*3600/175/1000/60);const h=Math.floor(em/60)%24,m=em%60;et.textContent=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');}
clock(); setInterval(clock,1000);

/* =====================================================================
   GATE — click to enter
   ===================================================================== */
const root=document.documentElement, gate=$('#age-gate');
function enter(){
  try{localStorage.setItem('kosmos-age-ok','1');}catch(e){}
  gate.classList.add('leaving'); root.classList.replace('age-locked','age-ok');
  Room.setExposure(1); setTimeout(()=>{gate.style.display='none';},950);
  show();
}
if(root.classList.contains('age-locked')){
  Room.setExposure(0.06);
  const btn=$('#age-enter');
  btn.addEventListener('click',enter,{once:true});
  $('#age-leave').addEventListener('click',()=>location.replace('https://www.google.com/'));
  btn.focus();
}else{
  Room.setExposure(1);
  show();
}
