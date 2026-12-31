/* SIXXAB Brand House: the enquiry form and the share buttons. The form posts to /api/brandhouse, which keeps the enquiry
   as a lead in the SIXXAB CRM. Nothing is booked, charged or sent to anyone when it is sent. Share links point at this page,
   and nothing is shared until the visitor picks a network, whose own page asks them to confirm. */
(function(){
var url='https://brands.sixxab.ai/brands/house';
var text='SIXXAB Brand House in Wakad, Pimple Saudagar and Hinjewadi, Pune: spaces for startups and brands to work, sell to each other and grow together.';
var u=encodeURIComponent(url),t=encodeURIComponent(text);
var NET={wa:'https://wa.me/?text='+encodeURIComponent(text+' '+url),
  fb:'https://www.facebook.com/sharer/sharer.php?u='+u,
  x:'https://x.com/intent/tweet?text='+t+'&url='+u,
  li:'https://www.linkedin.com/sharing/share-offsite/?url='+u,
  tg:'https://t.me/share/url?url='+u+'&text='+t};
document.querySelectorAll('[data-share]').forEach(function(box){
  box.querySelectorAll('a[data-net]').forEach(function(a){a.href=NET[a.dataset.net]});
  var cp=box.querySelector('[data-net="copy"]');
  if(cp)cp.addEventListener('click',function(){
    var done=function(){var o=cp.textContent;cp.textContent='Link copied';setTimeout(function(){cp.textContent=o},1800)};
    if(navigator.clipboard)navigator.clipboard.writeText(url).then(done,function(){prompt('Copy link',url)});else prompt('Copy link',url);
  });
  var nat=box.querySelector('[data-net="native"]');
  if(nat&&navigator.share){nat.hidden=false;nat.addEventListener('click',function(){navigator.share({title:'SIXXAB Brand House',text:text,url:url}).catch(function(){})})}
});

var f=document.getElementById('bh-form'),msg=document.getElementById('bh-msg');
if(!f)return;
var opened=Date.now(),sending=false;
var say=function(s,ok){msg.textContent=s;msg.className='msg '+(ok?'ok':'err')};
var pick=new URLSearchParams(location.search).get('interest');
if(pick){var o=Array.prototype.find.call(f.interest.options,function(x){return x.value===pick});if(o)f.interest.value=pick}
f.addEventListener('submit',function(ev){
  ev.preventDefault();
  if(sending)return;
  var v=function(n){return (f.elements[n].value||'').trim()};
  if(!v('name'))return say('Your name is needed.');
  if(!v('phone')&&!v('email'))return say('Add a WhatsApp number or an email so we can reach you.');
  if(!v('interest'))return say('Pick what you are interested in.');
  if(!f.consent.checked)return say('Tick the box so we may contact you.');
  var body={name:v('name'),brand:v('brand'),phone:v('phone'),email:v('email'),interest:v('interest'),team:v('team'),location:v('location'),start:v('start'),offer:v('offer'),message:v('message'),consent:true,website:v('website'),t:opened};
  var btn=f.querySelector('button[type="submit"]');
  sending=true;btn.disabled=true;say('Sending…',true);
  fetch('/api/brandhouse',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
    .then(function(r){return r.json().catch(function(){return {}}).then(function(j){return {ok:r.ok,j:j}})})
    .then(function(x){
      if(x.ok){f.reset();say('Thank you. The house team will reply within a working day.',true)}
      else say(x.j&&x.j.error?x.j.error:'That did not go through. Please try again in a minute.');
    })
    .catch(function(){say('That did not go through. Please check your connection and try again.')})
    .then(function(){sending=false;btn.disabled=false});
});
})();
