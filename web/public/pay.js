// Pay page for udhaar reminders: /pay.html?pa=<upi id>&pn=<shop>&am=<rupees>&tn=<note>
// Same checks as web/src/upi.js (this file is served as-is, not bundled). Text only via textContent.
(function () {
  var VPA_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,255}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/;
  var q = new URLSearchParams(location.search);
  var pa = (q.get('pa') || '').trim();
  var pn = (q.get('pn') || '').slice(0, 50);
  var tn = (q.get('tn') || '').slice(0, 50);
  var am = Math.round(Number(q.get('am')) * 100) / 100;
  var hasAmt = am > 0 && am <= 100000;
  if (!VPA_RE.test(pa)) { document.getElementById('bad').hidden = false; return; }

  var link = new URLSearchParams({ pa: pa, pn: pn, cu: 'INR' });
  if (hasAmt) link.set('am', am.toFixed(2));
  if (tn) link.set('tn', tn);

  document.getElementById('shop').textContent = pn || pa;
  document.getElementById('amt').textContent = hasAmt ? '₹' + am.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '';
  document.getElementById('note').textContent = tn;
  document.getElementById('vpa').textContent = pa;
  // %20, not +: some UPI apps show a + as it is
  document.getElementById('pay').href = 'upi://pay?' + link.toString().replace(/\+/g, '%20');
  var copy = document.getElementById('copy');
  copy.addEventListener('click', function () {
    var done = function () { copy.textContent = 'कॉपी हुआ · Copied'; };
    if (navigator.clipboard) navigator.clipboard.writeText(pa).then(done, function () {});
  });
  document.getElementById('ok').hidden = false;
})();
