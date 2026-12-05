/* SIXXAB Brands: share buttons. The links point at brands.sixxab.ai, so a shared visitor still lands in the
   50/50 page rotation; a Hindi or Marathi page shares the same language. Nothing is sent until the visitor
   picks a network, and that network's own page asks them to confirm. */
(function(){
var T=window.SXT||function(s){return s},lang=window.SXLANG&&window.SXLANG!=='en'?window.SXLANG:'';
var url='https://brands.sixxab.ai/'+(lang?'?lang='+lang:'');
var text=T('Start your own brand for free with SIXXAB Brands. Get a free Brand Starter Kit: costs, makers and a website preview.');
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
    var done=function(){var o=cp.textContent;cp.textContent=T('Link copied');setTimeout(function(){cp.textContent=o},1800)};
    if(navigator.clipboard)navigator.clipboard.writeText(url).then(done,function(){prompt(T('Copy link'),url)});else prompt(T('Copy link'),url);
  });
  var nat=box.querySelector('[data-net="native"]');
  if(nat){if(navigator.share){nat.hidden=false;nat.addEventListener('click',function(){navigator.share({title:'SIXXAB Brands',text:text,url:url}).catch(function(){})})}}
});
})();
