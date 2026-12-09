'use strict';
// Local-only progressive enhancement. No network calls, libraries or tracking.
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const money=n=>new Intl.NumberFormat('uk-UA',{style:'currency',currency:'UAH',maximumFractionDigits:2}).format(n);
function setupVisuals(){
  const bar=$('.scroll-progress');let pending=false;
  function update(){const max=document.documentElement.scrollHeight-innerHeight;if(bar)bar.style.width=(max>0?100*scrollY/max:0)+'%';pending=false}
  addEventListener('scroll',()=>{if(!pending){pending=true;requestAnimationFrame(update)}},{passive:true});update();
  if(!reduce&&matchMedia('(pointer:fine)').matches) for(const el of $$('.header-row,.product-card,.choice,.bento article,.engine-result')){el.classList.add('spotlight');el.addEventListener('pointermove',e=>{const r=el.getBoundingClientRect();el.style.setProperty('--px',e.clientX-r.left+'px');el.style.setProperty('--py',e.clientY-r.top+'px')},{passive:true})}
}
// A compact 3D polygon renderer. Geometry is in real XYZ, transformed and depth-sorted.
function ringMesh(shape){
 const count=shape==='gear'?80:64, faces=[], outer=[], inner=[], thickness=shape==='knob'?.48:.30;
 for(let i=0;i<count;i++){const a=i*2*Math.PI/count;let r=shape==='gear'?(i%4===0||i%4===3?0.85:1.05):shape==='knob'?0.91+0.08*Math.cos(12*a):1/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)))*.77;outer.push([r*Math.cos(a),r*Math.sin(a)]);inner.push([.30*Math.cos(a),.30*Math.sin(a)])}
 const v=(pt,z)=>[...pt,z];
 for(let i=0;i<count;i++){const j=(i+1)%count, a=outer[i],b=outer[j],c=inner[j],d=inner[i],t=thickness/2;
  faces.push([v(a,t),v(b,t),v(c,t),v(d,t)], [v(d,-t),v(c,-t),v(b,-t),v(a,-t)], [v(a,-t),v(b,-t),v(b,t),v(a,t)], [v(d,t),v(c,t),v(c,-t),v(d,-t)]);
 }
 return faces;
}
function parseSTL(buffer){
 const view=new DataView(buffer);let faces=[], original=0;
 if(buffer.byteLength>=84 && 84+view.getUint32(80,true)*50===buffer.byteLength){
  original=view.getUint32(80,true);if(original>100000)throw Error('Максимум 100 000 трикутників.');
  for(let i=0;i<original;i++){let pos=84+i*50+12,tri=[];for(let j=0;j<3;j++)tri.push([view.getFloat32(pos+j*12,true),view.getFloat32(pos+j*12+4,true),view.getFloat32(pos+j*12+8,true)]);faces.push(tri)}
 }else{
  const text=new TextDecoder().decode(buffer), re=/\bvertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;let m,tri=[];
  while((m=re.exec(text))){tri.push(m.slice(1).map(Number));if(tri.length===3){faces.push(tri);tri=[];if(faces.length>100000)throw Error('Максимум 100 000 трикутників.')}} original=faces.length;if(tri.length)throw Error('Неповний STL.');
 }
 if(!faces.length)throw Error('Не вдалося прочитати STL.');
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(const face of faces)for(const v of face)for(let k=0;k<3;k++){if(!Number.isFinite(v[k]))throw Error('Некоректна геометрія.');lo[k]=Math.min(lo[k],v[k]);hi[k]=Math.max(hi[k],v[k])}
 const dims=hi.map((v,i)=>v-lo[i]),size=Math.max(...dims);if(!(size>0)||!Number.isFinite(size))throw Error('Порожня модель.');
 const stride=Math.max(1,Math.ceil(faces.length/6500));faces=faces.filter((_,i)=>i%stride===0).map(f=>f.map(v=>v.map((x,k)=>(x-(hi[k]+lo[k])/2)*2/size)));
 return {faces,dims,original, simplified:stride>1};
}
function setupViewer(lab){
 const host=document.createElement('div');host.className='viewer';host.innerHTML=`<div class="viewer-stage"><canvas tabindex="0" aria-label="3D-модель. Стрілки обертають, плюс і мінус змінюють масштаб. Home скидає вигляд.">3D-модель</canvas><div class="viewer-overlay"><span>XYZ / LIVE GEOMETRY</span><span class="angle">0°</span></div><div class="viewer-hint">Перетягни модель • + / − масштаб</div></div><div class="viewer-modes" role="group" aria-label="Етап виробу"><button type="button" data-mode="sample">01 Зразок</button><button type="button" data-mode="mesh">02 Модель</button><button type="button" data-mode="print">03 Друк</button></div><div class="viewer-tools"><select class="shape" aria-label="Тип демонстраційної моделі"><option value="gear">Шестерня</option><option value="flange">Фланець</option><option value="knob">Ручка</option></select><button type="button" class="zoom-out" aria-label="Зменшити">−</button><button type="button" class="zoom-in" aria-label="Збільшити">+</button><button type="button" class="reset" aria-label="Скинути вигляд">↺</button><label class="file-action">Відкрити STL<input type="file" accept=".stl" aria-label="Відкрити локальний STL-файл"></label></div><p class="viewer-status" role="status"></p>`;
 const canvas=$('canvas',host),ctx=canvas.getContext('2d');if(!ctx)return;
 let yaw=-.38,pitch=.67,zoom=1,mode=lab.dataset.mode||'print',faces=ringMesh('gear'),frame=0,drag=null,custom=false;
 const status=$('.viewer-status',host),shape=$('.shape',host),input=$('input',host);
 const modeText={sample:'Зразок • демонстраційна геометрія',mesh:'Каркас • цифрова геометрія',print:'Виріб • візуалізація друку'};
 function render(){frame=0;const r=canvas.getBoundingClientRect(),w=r.width,h=r.height;if(!w||!h)return;const dpr=Math.min(devicePixelRatio||1,2);if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const scale=Math.min(w,h)*.34*zoom, cx=w/2,cy=h*.49; const ca=Math.cos(yaw),sa=Math.sin(yaw),cb=Math.cos(pitch),sb=Math.sin(pitch);
 function transform(v){const x=v[0]*ca+v[2]*sa,z=-v[0]*sa+v[2]*ca;return [x,v[1]*cb-z*sb,v[1]*sb+z*cb]}
 const screen=v=>[cx+v[0]*scale,cy-v[1]*scale];
 ctx.strokeStyle='#a9edaa16';ctx.lineWidth=1;for(let i=-5;i<=5;i++){ctx.beginPath();ctx.moveTo(cx+i*w/13,h*.78);ctx.lineTo(cx+i*w/7,h*.96);ctx.stroke()}for(let i=0;i<4;i++){let y=h*(.78+i*.055);ctx.beginPath();ctx.moveTo(w*.06,y);ctx.lineTo(w*.94,y);ctx.stroke()}
 ctx.save();ctx.translate(cx,h*.79);ctx.scale(1,.23);let g=ctx.createRadialGradient(0,0,0,0,0,scale*1.25);g.addColorStop(0,'#0009');g.addColorStop(1,'#0000');ctx.fillStyle=g;ctx.fillRect(-scale*1.25,-scale*1.25,scale*2.5,scale*2.5);ctx.restore();
 const polys=faces.map(face=>{const vs=face.map(transform),z=vs.reduce((n,v)=>n+v[2],0)/vs.length;return {vs,z}}).sort((a,b)=>a.z-b.z);
 for(const {vs} of polys){const a=vs[0],b=vs[1],c=vs[2],u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n)||1;let light=.46+.54*Math.max(0,(n[0]*-.45+n[1]*.6+n[2]*.66)/len);const points=vs.map(screen);ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();if(mode==='mesh'){ctx.fillStyle='rgba(41,82,70,.37)';ctx.strokeStyle='rgba(182,255,180,.69)';ctx.lineWidth=.65}else{const base=mode==='sample'?[162,176,171]:[193,250,111];ctx.fillStyle=`rgb(${base.map(x=>Math.round(x*light)).join(',')})`;ctx.strokeStyle=mode==='sample'?'#b3c6b220':'#e0ffc244';ctx.lineWidth=.6}ctx.fill();ctx.stroke()}
 $('.angle',host).textContent=`Y ${Math.round(yaw*180/Math.PI)}° / X ${Math.round(pitch*180/Math.PI)}°`;
 }
 function request(){if(!frame)frame=requestAnimationFrame(render)}
 function setMode(value){mode=value;$$('[data-mode]',host).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));if(!custom)status.textContent=modeText[mode]+' · обертання у 3D';request()}
 function reset(){yaw=-.38;pitch=.67;zoom=1;request()}
 function changeZoom(delta){zoom=Math.max(.55,Math.min(2.5,zoom+delta));request()}
 $$('[data-mode]',host).forEach(b=>b.addEventListener('click',()=>setMode(b.dataset.mode)));$('.zoom-in',host).onclick=()=>changeZoom(.15);$('.zoom-out',host).onclick=()=>changeZoom(-.15);$('.reset',host).onclick=reset;
 shape.addEventListener('change',()=>{if(shape.value==='custom')return;custom=false;faces=ringMesh(shape.value);input.value='';const opt=$('option[value=custom]',shape);if(opt)opt.remove();setMode(mode);reset()});
 canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId)});canvas.addEventListener('pointermove',e=>{if(!drag)return;yaw+=(e.clientX-drag.x)*.012;pitch=Math.max(-Math.PI,Math.min(Math.PI,pitch+(e.clientY-drag.y)*.012));drag={x:e.clientX,y:e.clientY};request()});for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,()=>drag=null);
 canvas.addEventListener('keydown',e=>{let handled=true;switch(e.key){case'ArrowLeft':yaw-=.15;break;case'ArrowRight':yaw+=.15;break;case'ArrowUp':pitch-=.15;break;case'ArrowDown':pitch+=.15;break;case'+':case'=':changeZoom(.15);break;case'-':changeZoom(-.15);break;case'Home':reset();break;default:handled=false}if(handled){e.preventDefault();request()}});
 input.addEventListener('change',async()=>{const f=input.files[0];if(!f)return;try{if(f.size>8*1024*1024)throw Error('Файл має бути до 8 МБ.');status.textContent='Читаємо локальний файл…';const parsed=parseSTL(await f.arrayBuffer());faces=parsed.faces;custom=true;let opt=$('option[value=custom]',shape);if(!opt){opt=document.createElement('option');opt.value='custom';opt.textContent='Мій STL';shape.append(opt)}shape.value='custom';status.textContent=`${f.name} · ${parsed.original.toLocaleString('uk-UA')} трикутників · ${parsed.dims.map(v=>v.toFixed(1)).join(' × ')} одиниць STL${parsed.simplified?' · спрощений перегляд':''}`;reset();const fileNote=$('#file-note');if(fileNote){fileNote.value=f.name.slice(0,150);fileNote.dispatchEvent(new Event('input'))}}catch(err){status.textContent=err.message||'Помилка читання STL.';input.value=''}});
 lab.insertBefore(host,$('figcaption',lab));lab.classList.add('is-enhanced');$('figcaption',lab).innerHTML='Справжня 3D-геометрія в Canvas. STL читається локально; придатність до друку потребує перевірки.<br><a class="viewer-demo" href="models/demo_gear.stl" download>Тестова модель STL ↓</a>';setMode(mode);if('ResizeObserver'in window)new ResizeObserver(request).observe(canvas);else addEventListener('resize',request);request();
}
function setupOrder(){
 const form=$('#order-form'),quoteForm=$('#quote');if(!form||!quoteForm)return;
 const rates={PLA:[2.5,'Простий матеріал для макетів та декору.'],PETG:[3.2,'Міцніший у побуті, залежить від умов використання.'],ABS:[3.8,'Вищі температурні вимоги до друку.'],TPU:[4.8,'Гнучкий матеріал для еластичних виробів.']};
 const fields=['service','description','dimensions','file-note'];let estimate=null,attached=null;const out=$('#order-preview'),status=$('#draft-status');
 function preview(){const data=fields.map(id=>$('#'+id).value.trim());const text=['3D PRINT STUDIO — ЗАПИТ','Послуга: '+data[0],'Задача: '+(data[1]||'не вказано'),'Розміри / матеріал: '+(data[2]||'за погодженням'),'Файл / фото: '+(data[3]||'не вказано'),attached?'Орієнтир: '+attached:'Орієнтир: за погодженням','','Прошу уточнити можливість виготовлення, термін і остаточну вартість.'].join('\n');out.textContent=text;$('#quote-note').textContent=attached?'Додано: '+attached:'Калькуляція не додана.';$('#mail-order').href='#order';return text}
 function calculate(){const mat=$('#material').value,g=$('#grams').valueAsNumber,h=$('#hours').valueAsNumber,q=$('#quantity').valueAsNumber,e=Number($('#extra').value);$('#material-info').textContent=rates[mat][1]+' Сценарний тариф: '+money(rates[mat][0])+'/г.';const valid=quoteForm.checkValidity()&&[g,h,q,e].every(Number.isFinite);$('#use-quote').disabled=!valid;const clubLink=$('#club-quote');if(clubLink){clubLink.hidden=!valid;clubLink.style.display=valid?'':'none';}if(!valid){estimate=null;$('#total').textContent='—';['material-cost','time-cost','extra-cost'].forEach(id=>$('#'+id).textContent='—');return}const m=g*rates[mat][0]*q,t=h*35*q,sum=m+t+e;estimate=`${mat}, ${g} г/шт, ${h} год/шт, ${q} шт., підготовка ${money(e)}; ${money(sum)} (сценарно)`;if(clubLink)clubLink.href='club.html?print='+encodeURIComponent((m+t).toFixed(2))+'&prep='+encodeURIComponent(e.toFixed(2))+'#checkout';$('#total').textContent=money(sum);$('#material-cost').textContent=money(m);$('#time-cost').textContent=money(t);$('#extra-cost').textContent=money(e)}
 quoteForm.addEventListener('input',calculate);quoteForm.addEventListener('submit',e=>e.preventDefault());form.addEventListener('input',preview);form.addEventListener('submit',e=>e.preventDefault());
 $('#use-quote').onclick=()=>{if(!estimate)return;attached=estimate;$('#service').value='3D-друк';preview();location.hash='order';$('#description').focus({preventScroll:true})};
 $$('[data-service]').forEach(a=>a.addEventListener('click',()=>{$('#service').value=a.dataset.service;preview()}));
 const key='3d-print-studio-pro-draft-v1';try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved){fields.forEach(id=>{if(typeof saved[id]==='string')$('#'+id).value=saved[id]});attached=typeof saved.attached==='string'?saved.attached:null;status.textContent='Локальну чернетку відновлено.'}}catch{}
 if(new URLSearchParams(location.search).get('service')==='restore')$('#service').value='Відновлення деталі / 3D-сканування';
 const examples={"gears": "Шестерні та механізми", "clip": "Кліпса для корпусу", "vase": "Параметрична ваза", "organizer": "Ажурний органайзер", "spool": "Тримач котушки", "boat": "Тестовий макет човна"};const example=new URLSearchParams(location.search).get('example');if(example&&Object.hasOwn(examples,example)){const desc=$('#description'),line='Хочу виріб за прикладом: '+examples[example]+'.';if(!desc.value.includes(line)){const combined=desc.value.trim()?desc.value.trim()+'\n\n'+line:line;if(combined.length<=desc.maxLength){desc.value=combined;attached=null;$('#service').value=example==='clip'?'Відновлення деталі / 3D-сканування':'3D-друк';status.textContent='Приклад додано до заявки. Перевір опис і вкажи розміри.'}else{status.textContent='У чернетці немає місця для нового прикладу. Скороти опис, щоб додати його вручну.'}}}

 $('#save-draft').onclick=()=>{try{const data=Object.fromEntries(fields.map(id=>[id,$('#'+id).value]));data.attached=attached;localStorage.setItem(key,JSON.stringify(data));status.textContent='Чернетку збережено на цьому пристрої.'}catch{status.textContent='Локальне сховище недоступне. Завантаж текстовий файл.'}};
 $('#clear-draft').onclick=()=>{form.reset();attached=null;try{localStorage.removeItem(key)}catch{}preview();status.textContent='Чернетку очищено.'};
 $('#download-order').onclick=()=>{const u=URL.createObjectURL(new Blob(['\ufeff'+preview()],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='3D_Print_Studio_request.txt';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);status.textContent='Текст заявки підготовлено для завантаження.'};
 $('#copy-order').onclick=async()=>{try{await navigator.clipboard.writeText(preview());status.textContent='Текст скопійовано.'}catch{const range=document.createRange();range.selectNodeContents(out);const sel=getSelection();sel.removeAllRanges();sel.addRange(range);status.textContent='Текст виділено. Натисни Ctrl+C або використай завантаження.'}};
 calculate();preview();
}
setupVisuals();$$('.lab').forEach(setupViewer);setupOrder();
