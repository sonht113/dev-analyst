/** Fixed frame code. Only status names cross the origin boundary. */
export const reviewScript = `
const tell = state => window.parent.postMessage('devanalyst.edit.' + state, document.body.dataset.parent);
function ready(state) {
  const form = document.querySelector('form');
  const reject = document.querySelector('[value=reject]');
  const primary = document.querySelector('.primary');
  const expand = document.querySelector('#expand');
  const close = () => reject ? reject.click() : tell('close');
  document.querySelector('#close')?.addEventListener('click',close);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault();
      close();
    }
  });
  expand?.addEventListener('click', () => {
    const large = expand.getAttribute('aria-pressed') !== 'true';
    expand.setAttribute('aria-pressed', String(large));
    expand.title = large ? expand.dataset.restore : expand.dataset.expand;
    expand.setAttribute('aria-label',expand.title);
    tell(large ? 'expand' : 'restore');
  });
  if(primary && form) {
    let visible = false, timer;
    const guard = document.querySelector('#guard');
    if ('IntersectionObserverEntry' in window && 'isVisible' in IntersectionObserverEntry.prototype) {
      let inView = false;
      const settle = () => {
        clearTimeout(timer);
        primary.disabled = true;
        visible = false;
        if (inView) {
          timer = setTimeout(() => { visible = true; primary.disabled = false; }, 650);
        }
      };
      window.addEventListener('resize',settle);
      const observer = new IntersectionObserver(entries => {
        const entry = entries.at(-1);
        inView = entry.isVisible && entry.intersectionRatio >= .99;
        settle();
      }, {trackVisibility:true,delay:100,threshold:[0,.99]});
      observer.observe(form);
    } else {
      guard.hidden = false;
      const input = guard.querySelector('input');
      input.addEventListener('input', () => {
        visible = input.value === guard.querySelector('b').textContent;
        primary.disabled = !visible;
      });
    }
    let clicked = false;
    primary.addEventListener('click',event => {
      clicked = visible && event.isTrusted && document.hasFocus() && !document.hidden;
      if (!clicked) event.preventDefault();
    });
    form.addEventListener('submit',event => {
      if (event.submitter !== reject && (!clicked || !visible || event.submitter !== primary)) {
        event.preventDefault();
        return;
      }
      clicked = false;
      tell('deciding');
    });
  }
  tell(state==='ready' && document.querySelectorAll('.line').length<=6 ? 'compact' : state);
}
`;

export const style = `
:root{color-scheme:light dark;--bg:light-dark(#fff,#151e2e);--ink:light-dark(#18243a,#ebf2ff);--muted:light-dark(#526079,#a9b6cb);--edge:light-dark(#dce3ed,#344158);--accent:light-dark(#175bd1,#95bbff);--add:light-dark(#06764f,#6de5b3);--del:light-dark(#b92e43,#ffa0ae);font:14px/1.5 system-ui,sans-serif;color:var(--ink);background:var(--bg)}
*{box-sizing:border-box}
body{margin:0}main{display:flex;height:100dvh;flex-direction:column}header,.file,footer,form,.result{display:flex;align-items:center;gap:10px}
header,.file,footer{padding:12px 20px;border-bottom:1px solid var(--edge)}
header{gap:8px}header:before{content:'✦';color:var(--accent);font-size:20px}h1{margin:0;font-size:16px;font-weight:640;flex:1}small,footer span{font-size:12px;color:var(--muted)}
button,input{background:var(--bg);color:inherit;font:inherit;border:1px solid var(--edge);border-radius:8px;padding:7px 15px}button{cursor:pointer;font-weight:600;white-space:nowrap}
button:enabled:hover{border-color:var(--accent)}button:focus-visible,:focus-visible{outline:3px solid #dc9511;outline-offset:1px}
button.icon{background:transparent;font:21px/1 system-ui;border-color:transparent;width:34px;height:34px;padding:0;color:var(--muted)}
#expand:before{content:'⛶'}#expand[aria-pressed=true]:before{content:'❐'}
.primary{background:#1d60dc;color:white;border-color:transparent}.primary:disabled{background:light-dark(#516485,#405371);cursor:wait}
.summary{padding:12px 20px;max-height:24vh;overflow:auto;overflow-wrap:anywhere}
p{margin:4px 0;white-space:pre-wrap;overflow-wrap:anywhere}
.file{border-top:1px solid var(--edge);font:12px/1.6 ui-monospace,monospace;background:light-dark(#f3f6fb,#1e2a40)}
.file strong{flex:1;overflow-wrap:anywhere;max-height:4.8em;overflow:auto}.added{color:var(--add)}.removed{color:var(--del)}
.diff{overflow:auto;flex:1;background:light-dark(#fbfcff,#0f1726);padding:10px 0;font:13px/1.75 ui-monospace,SFMono-Regular,Consolas,monospace;tab-size:2}
.line{display:grid;grid-template-columns:5ch 5ch minmax(0,1fr);padding:1px 10px}
i{font-style:normal;color:var(--muted);text-align:right;padding-right:1ch;user-select:none;font-size:12px;line-height:1.9}
code{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;padding-left:2ch;text-indent:-2ch}
.old{background:light-dark(#ffe9e9,#431f2d);box-shadow:inset 3px 0 var(--del)}
.new{background:light-dark(#def8ec,#0e382f);box-shadow:inset 3px 0 var(--add)}
.old code:first-letter{color:var(--del)}.new code:first-letter{color:var(--add)}
.tok-comment{color:var(--muted)}.tok-string,.tok-number,.tok-constant{color:light-dark(#095091,#a5d6ff)}
.tok-tag,.tok-property{color:light-dark(#065e48,#84e3bf)}.tok-keyword,.tok-operator{color:light-dark(#983157,#ffacc0)}
.tok-function,.tok-type{color:light-dark(#6434ad,#d9beff)}
footer{border-top:1px solid var(--edge);border-bottom:none;justify-content:space-between}
form{justify-content:flex-end;flex-wrap:wrap}#guard{font-size:12px}input{width:6em;padding:5px}
.result{height:100dvh;padding:10px 14px;overflow:auto}.result h1{font-size:14px}.result>div{flex:1}.result:before{content:'✓';font-size:18px;color:var(--add)}.result.error:before{content:'!';color:var(--del)}
@media(max-width:600px){header,.file,.summary,footer{padding:8px 10px}footer{flex-wrap:wrap}form{margin-left:auto}.diff{font-size:12px}.line{padding:0 4px;grid-template-columns:4ch 4ch minmax(0,1fr)}.result{gap:4px;padding:6px}.result button{padding:5px 8px}.result small{font-size:11px}}
@media(max-height:380px){.summary,footer span{display:none}header,footer,.file{padding:4px 10px}}
`;
