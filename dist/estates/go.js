// Dec 31 clean landing standard (S's ask): the simple landing opens first and the app sits one click behind it.
// Old links into the app (a hash like #match, or a query like ?agency= or ?q=) still open the app directly.
(function () {
  var APP = '/estates/app', h = location.hash, keep = { '': 1, '#': 1, '#home': 1, '#how': 1, '#more': 1, '#faq': 1, '#main': 1 };
  var q = location.search.slice(1).split('&').filter(function (p) { return p && !/^(utm_[a-z]+|fbclid|gclid|ref)=/.test(p); });
  if (q.length || !keep[h]) location.replace(APP + location.search + (h === '#home' ? '' : h));
})();
