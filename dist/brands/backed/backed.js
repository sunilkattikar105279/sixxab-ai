/* Backed by SIXXAB (working name): share buttons and the Apply links. Shared links point at the Backed page itself.
   Nothing is sent until the visitor picks a network, and that network's own page asks them to confirm.
   On sixxab.ai the Apply links stay on the same site, so a signed-in founder goes straight to Get backed. */
(function(){
var url='https://brands.sixxab.ai/brands/backed';
var text="I'm backing Indian brands with my own money. Make something real, sell it, earn the reorder, then apply to Backed by SIXXAB.";
var u=encodeURIComponent(url),t=encodeURIComponent(text);
var NET={wa:'https://wa.me/?text='+encodeURIComponent(text+' '+url),
  fb:'https://www.facebook.com/sharer/sharer.php?u='+u,
  x:'https://x.com/intent/tweet?text='+t+'&url='+u,
  li:'https://www.linkedin.com/sharing/share-offsite/?url='+u,
  tg:'https://t.me/share/url?url='+u+'&text='+t};
if(location.hostname==='sixxab.ai')document.querySelectorAll('a[data-apply]').forEach(function(a){a.href='/brands/app?tab=backed'});
document.querySelectorAll('[data-share]').forEach(function(box){
  box.querySelectorAll('a[data-net]').forEach(function(a){a.href=NET[a.dataset.net]});
  var cp=box.querySelector('[data-net="copy"]');
  if(cp)cp.addEventListener('click',function(){
    var done=function(){var o=cp.textContent;cp.textContent='Link copied';setTimeout(function(){cp.textContent=o},1800)};
    if(navigator.clipboard)navigator.clipboard.writeText(url).then(done,function(){prompt('Copy link',url)});else prompt('Copy link',url);
  });
  var nat=box.querySelector('[data-net="native"]');
  if(nat&&navigator.share){nat.hidden=false;nat.addEventListener('click',function(){navigator.share({title:'Backed by SIXXAB',text:text,url:url}).catch(function(){})})}
});
})();
