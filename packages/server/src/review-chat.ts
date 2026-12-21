/** Runs only in the isolated, nonce-authorized review frame. No proposal data crosses postMessage. */
export const refinementScript = `
function setupRefinement(lock, render) {
  const section = document.querySelector('.refine');
  const labels = section.dataset;
  const input = section.querySelector('textarea');
  const send = section.querySelector('#send');
  const stop = section.querySelector('#stop');
  const status = section.querySelector('[role=status]');
  const version = document.querySelector('#version');
  const key = document.querySelector('[name=key]');
  const diff = document.querySelector('.diff');
  const baseline = document.querySelector('#baseline');
  const useDraft = document.querySelector('#use-draft');
  const remainingLabel = document.querySelector('#requests');
  const countdown = document.querySelector('#countdown');
  const columns = document.querySelector('.columns');
  const expires = Number(document.querySelector('.versions').dataset.expires);
  let sequence = 0, busy = false, stopping = null, stale = false, leaving = false;
  let remaining = Number(labels.remaining);
  let timer, clock, latest = 1;
  function update(message = '') {
    const comparing = baseline.value !== '0';
    const pending = busy || stale;
    baseline.disabled = pending;
    useDraft.disabled = pending;
    useDraft.hidden = !comparing;
    useDraft.textContent = labels.use + ' v' + baseline.value;
    remainingLabel.textContent = remaining;
    input.disabled = pending || comparing || !remaining;
    send.disabled = input.disabled || !input.value.trim();
    send.hidden = busy;
    stop.hidden = !busy;
    section.querySelector('time').hidden = !busy;
    status.textContent = stale ? labels.stale : comparing ? labels.compare : !remaining ? labels.limit : message;
    lock(pending || comparing);
  }
  function invalidate() {
    if (leaving) return;
    stale = true;
    busy = false;
    clearInterval(timer);
    clearInterval(clock);
    update();
  }
  function tickClock() {
    const seconds = Math.max(0, Math.ceil((expires - Date.now()) / 1000));
    countdown.textContent = Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0');
    countdown.classList.toggle('ending', seconds <= 60);
    if (!seconds) invalidate();
  }
  clock = setInterval(tickClock, 1000);
  tickClock();
  async function post(action, fields = {}) {
    const body = new URLSearchParams({key:key.value, action, ...fields});
    const response = await fetch('/__devanalyst/refine', {
      method:'POST', mode:'same-origin', credentials:'omit', cache:'no-store',
      headers:{'Content-Type':'application/x-www-form-urlencoded'}, body:body.toString()
    });
    if (!response.ok) throw Error();
    return response.json();
  }
  document.querySelector('form').addEventListener('submit', event => {
    if (!event.defaultPrevented) leaving = true;
  });
  window.addEventListener('pagehide', () => {leaving = true;clearInterval(timer);clearInterval(clock);});
  post('watch').then(invalidate,invalidate);
  stop.onclick = () => {
    stop.disabled = true;
    stopping = post('stop',{sequence}).catch(invalidate);
  };
  function showDiff(data) {
    // Only server-rendered, escaped syntax spans and numeric line metadata.
    diff.innerHTML = data.html;
    diff.scrollTop = 0;
    document.querySelector('.added').textContent = '+'+data.added;
    document.querySelector('.removed').textContent = '−'+data.removed;
    columns.firstElementChild.textContent = baseline.selectedOptions[0].textContent;
    columns.lastElementChild.textContent = version.textContent;
    render();
  }
  function activate(next, data) {
    key.value = next.key;
    version.textContent = 'v' + next.version;
    remaining = next.remaining;
    latest = Math.max(latest, next.version);
    baseline.length = 1;
    for (let i = 1; i <= latest; i++) {
      if (i !== next.version) baseline.add(new Option('v'+i, String(i)));
    }
    baseline.value = '0';
    baseline.parentElement.hidden = latest === 1;
    showDiff(data);
  }
  async function selectVersion(action) {
    if (baseline.disabled || stale || busy || leaving) return;
    sequence++;
    baseline.disabled = true;
    useDraft.disabled = true;
    input.disabled = send.disabled = true;
    lock(true);
    try {
      const response = await post(action, {version:baseline.value, sequence});
      if (stale || leaving) return;
      if (response.state === 'compared') {
        showDiff(response.diff);
      } else if (response.state === 'preview') {
        const next = await post('advance', {sequence});
        if (stale || leaving || next.state !== 'ready') return invalidate();
        activate(next, response.diff);
      } else return invalidate();
      update();
      baseline.focus({preventScroll:true});
    } catch {
      invalidate();
    }
  }
  baseline.onchange = () => selectVersion('compare');
  useDraft.onclick = () => selectVersion('restore');
  async function refine() {
    if (send.disabled || busy || stale || leaving) return;
    busy = true;
    stopping = null;
    stop.disabled = false;
    sequence++;
    const instruction = input.value.trim();
    const started = performance.now();
    update(labels.working);
    const tick = () => {section.querySelector('time').textContent = ((performance.now()-started)/1000).toFixed(1)+'s';};
    tick();
    timer = setInterval(tick,200);
    stop.focus({preventScroll:true});
    try {
      const response = await post('refine',{sequence,instruction});
      if (stopping) await stopping;
      if (stale || leaving) return;
      if (response.state === 'stale') return invalidate();
      let message = labels.stopped;
      if (response.state === 'preview' && !stopping) {
        stop.disabled = true;
        const next = await post('advance',{sequence});
        if (stale || leaving || next.state !== 'ready') return invalidate();
        activate(next, response.diff);
        const line = document.createElement('p');
        line.textContent = version.textContent+' · '+instruction;
        document.querySelector('#history').append(line);
        const summary = line.parentElement;
        summary.scrollTop = summary.scrollHeight;
        input.value = '';
        message = version.textContent;
      } else {
        remaining = response.remaining ?? remaining - 1;
        if (!stopping && response.state === 'retry')
          message = (response.error==='AI_QUOTA_EXHAUSTED' ? labels.quota : labels.retry) + (response.error ? ' ('+response.error+')' : '');
      }
      busy = false;
      update(message);
      input.focus({preventScroll:true});
    } catch {
      invalidate();
    } finally {
      clearInterval(timer);
    }
  }
  input.oninput = () => update();
  input.onkeydown = event => {
    if(event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      if(!event.repeat) refine();
    }
  };
  send.onclick = refine;
  update();
}
`;

export const refinementStyle = `
.versions{display:flex;align-items:center;flex-wrap:wrap;padding:4px 20px 8px;font-size:12px;gap:5px 10px}
.versions button,.versions select{border-radius:5px;padding:3px 7px;font:inherit;background:var(--bg);color:var(--ink);border:1px solid var(--edge)}
.versions button{color:var(--accent);font-weight:600}
.budget{margin-left:auto;color:var(--muted);font-variant-numeric:tabular-nums}
#countdown.ending{color:var(--del);font-weight:600}
@media(max-width:600px){.versions{padding:3px 10px 6px}.versions .budget{margin-left:0}}
.refine{border-top:1px solid var(--edge);padding:10px 20px}
.composer{display:flex;align-items:center;gap:10px}
.composer textarea{font:inherit;font-size:13px;color:inherit;background:var(--bg);border:1px solid var(--edge);border-radius:8px;flex:1;min-width:0;resize:none;padding:7px 10px}
.refine [role=status],.refine time{font-size:12px;color:var(--muted)}
.refine time{float:right;font-variant-numeric:tabular-nums}
#send,#version{color:var(--accent)}
#version{font-size:12px;margin-right:6px}
#history p{font-size:13px}
.summary{max-height:none;padding:8px 20px}
#history{max-height:10vh;overflow:auto}
@media(max-width:600px){.summary{padding:6px 10px}}
@media(max-width:600px),(max-height:500px){.refine{padding:6px 10px}.composer textarea{height:38px}footer span{display:none}}
@media(max-height:380px){.summary{display:block;padding:0 10px}#history{display:none}.file{max-height:34px}}
`;
