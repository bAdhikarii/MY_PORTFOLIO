/* カタカナ語と英単語・数字のまとまりを途中で折り返さない（スマホで「シャッフ／ル」のように切れるのを防ぐ）。
   本体の処理には触れず、表示中の文字を包むだけ。説明文が差し替わったら包み直す */
(()=>{
 const RE=/[ァ-ヺー-ヾㇰ-ㇿ]{2,}|[A-Za-z0-9][A-Za-z0-9.'’\-]*[A-Za-z0-9]/g;
 const SKIP='script,style,option,textarea,select,svg,code,pre,title,[contenteditable],.nw';
 function wrap(root){
  if(!root||root.nodeType!==1)return;
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(n){
   const p=n.parentElement,v=n.nodeValue;
   if(!p||v.length<4||p.closest(SKIP))return NodeFilter.FILTER_REJECT;
   RE.lastIndex=0;return RE.test(v)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;}});
  const list=[];let n;while((n=w.nextNode()))list.push(n);
  for(const t of list){
   const s=t.nodeValue,f=document.createDocumentFragment();let last=0,m;RE.lastIndex=0;
   while((m=RE.exec(s))){if(m.index>last)f.append(s.slice(last,m.index));const sp=document.createElement('span');sp.className='nw';sp.textContent=m[0];f.append(sp);last=m.index+m[0].length;}
   if(last<s.length)f.append(s.slice(last));
   // 部品を横に並べる枠（flex・grid）の中では、ばらばらの部品にならないよう1つにまとめる
   const d=getComputedStyle(t.parentElement).display;
   if(/flex|grid/.test(d)){const box=document.createElement('span');box.className='nw-box';box.append(f);t.replaceWith(box);}else t.replaceWith(f);}
 }
 const start=()=>{wrap(document.body);
  new MutationObserver(ms=>{for(const x of ms){if(x.type==='characterData')wrap(x.target.parentElement);else for(const a of x.addedNodes){if(a.nodeType===3)wrap(a.parentElement);else if(a.nodeType===1&&!a.classList.contains('nw')&&!a.classList.contains('nw-box'))wrap(a);}}})
   .observe(document.body,{childList:true,subtree:true,characterData:true});};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
