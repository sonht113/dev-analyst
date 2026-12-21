/** Runs only in the isolated, nonce-authorized review frame. No proposal data crosses postMessage. */
export const refinementScript = `
function setupRefinement(lock, render) {
  const section = document.querySelector('.refine');
  const labels = section.dataset;
  const input = section.querySelector('textarea');
  const send = section.querySelector('#send');
  const stop = section.querySelector('#stop');
  const status = section.querySelector('[role=status]');
  const checks=document.querySelector('#checks');
  const words={
   en:['new','resolved','Limited to the edited file and loaded imports. Standard libraries and package types excluded.','Incomplete dependencies or settings','Check unavailable. Review manually.','Symbols','New unresolved names','Select up to four errors to include only their codes and draft positions in the next request.','Unknown name','Unknown property','Type mismatch','Unresolved import','files','Draft'],
   vi:['mới','đã hết','Chỉ kiểm tra file sửa và các import đã tải. Không gồm thư viện chuẩn hoặc kiểu từ package.','Thiếu phụ thuộc hoặc cấu hình','Chưa kiểm tra được. Hãy duyệt thủ công.','Symbol','Tên mới chưa xác định','Chọn tối đa bốn lỗi để gửi mã và vị trí trong bản nháp ở lượt chỉnh tiếp.','Tên chưa khai báo','Thiếu thuộc tính','Sai kiểu','Không tìm thấy import','file','Bản nháp'],
   ja:['新規','解消','編集ファイルと読み込んだ依存関係のみ。標準ライブラリと外部の型は対象外です。','依存関係または設定が不完全','確認できません。手動で確認してください。','シンボル','新しい未解決名','次の依頼にコードと下書き内の位置を含めるエラーを最大4件選択してください。','未定義の名前','不明なプロパティ','型の不一致','未解決のインポート','ファイル','下書き'],
  }[checks.dataset.lang];
  let report;
  function showChecks(next){
    report=next;
    checks.open=false;
    checks.classList.toggle('warning',!next||next.partial||next.added>0);
    const title=checks.querySelector('summary');
    const body=checks.querySelector('div');
    body.replaceChildren();
    if(!next){title.textContent='TypeScript · '+words[4];return;}
    title.textContent='TypeScript · '+next.before+' → '+next.after+' · '+next.added+' '+words[0]+' · '+next.removed+' '+words[1]+(next.partial?' · '+words[3]:'');
    const note=document.createElement('p');
    note.textContent=words[2]+' '+next.files+' '+words[12]+' · '+new Date(next.observedAt).toLocaleTimeString(checks.dataset.lang)+' · '+words[5]+' +'+next.symbolsAdded+' / −'+next.symbolsRemoved+' · '+words[6]+' '+next.unresolvedAdded;
    body.append(note);
    if(next.issues.some(issue=>issue.hint)){
      const instruction=document.createElement('p');instruction.textContent=words[7];body.append(instruction);
    }
    next.issues.forEach((issue,index)=>{
      const label=document.createElement(issue.hint?'label':'div');
      if(issue.hint){
        const box=document.createElement('input');
        box.type='checkbox';box.value=String(index);label.append(box);
      }
      const kind=({2304:words[8],2552:words[8],2339:words[9],2322:words[10],2307:words[11]})[issue.code];
      label.append(' TS'+issue.code+' · '+issue.line+':'+issue.column+(kind?' · '+kind:'')+(issue.hint?' · '+words[13]+' '+issue.hint.line+':'+issue.hint.column:''));
      body.append(label);
    });
    if(next.issues.length<next.added)body.append('… +'+(next.added-next.issues.length));
  }
  showChecks(JSON.parse(checks.dataset.report));
  checks.onchange=()=>update();
  const selected=()=>[...checks.querySelectorAll('input:checked')].map(item=>Number(item.value));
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
  const local = document.querySelector('#local-left');
  const budget = document.querySelector('#input-budget');
  const times = document.querySelector('#timings');
  const stages = new Map(
    [...times.querySelectorAll('[data-stage]')].map((el) => [el.dataset.stage, el]),
  );
  let renderId = 0;
  function measure(data, start) {
    const id = ++renderId;
    for (const [stage, el] of stages)
      el.textContent = stage === 'display' ? '…' : data[stage].toFixed(1);
    // Two frame boundaries approximate presentation, not GPU paint time.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (id === renderId)
          stages.get('display').textContent = (performance.now() - start).toFixed(1);
      }),
    );
  }
  measure(JSON.parse(times.dataset.times), displayStart);
  function balances(next) {
    if (next.remaining !== undefined) remaining = next.remaining;
    if (next.localRemaining !== undefined) local.textContent = next.localRemaining;
    if (next.instructionBytes !== undefined) labels.bytes = next.instructionBytes;
  }
  let timer,
    clock,
    latest = 1;
  function update(message = '') {
    const comparing = baseline.value !== '0';
    const pending = busy || stale;
    baseline.disabled = pending;
    useDraft.disabled = pending;
    useDraft.hidden = !comparing;
    useDraft.textContent = labels.use + ' v' + baseline.value;
    remainingLabel.textContent = remaining;
    const available = Number(labels.bytes);
    const ids=selected();
    for(const box of checks.querySelectorAll('input'))box.disabled=pending||comparing||(!box.checked&&ids.length>=4);
    const appendix=ids.length?',"diagnostics":'+JSON.stringify(ids.map(i=>report.issues[i].hint)):'';
    const size = new TextEncoder().encode(JSON.stringify(input.value.trim())+appendix).length;
    const over = size > available;
    budget.textContent = size + '/' + Math.max(0, available);
    const exhausted = local.textContent === '0';
    input.disabled = pending || comparing || !remaining || exhausted;
    send.disabled = input.disabled || !input.value.trim() || over;
    send.hidden = busy;
    stop.hidden = !busy;
    section.querySelector('time').hidden = !busy;
    status.textContent = stale
      ? labels.stale
      : comparing
        ? labels.compare
        : !remaining
          ? labels.limit
          : exhausted
            ? labels.localLimit
            : !busy && over
              ? labels.budget
              : message;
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
    const body = new URLSearchParams({ key: key.value, action, ...fields });
    const response = await fetch('/__devanalyst/refine', {
      method: 'POST',
      mode: 'same-origin',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: action === 'refine' ? 'application/x-ndjson' : 'application/json',
      },
      body: body.toString(),
    });
    if (!response.ok) throw Error();
    if (
      action !== 'refine' ||
      !response.body ||
      response.headers.get('content-type') !== 'application/x-ndjson'
    )
      return response.json();
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let tail = '';
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return JSON.parse(tail);
      const lines = (tail + chunk.value).split('\\n');
      tail = lines.pop();
      for (const line of lines) {
        const stage = stages.get(JSON.parse(line).stage);
        if (stage && busy && !stopping && !stale)
          status.textContent =
            labels.working + ' ' + stage.parentElement.firstChild.textContent.trim();
      }
    }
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
    showChecks(next.report);
    key.value = next.key;
    version.textContent = 'v' + next.version;
    balances(next);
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
      const ids=selected();
      const response = await post('refine',{sequence,instruction,...(ids.length?{issues:ids.join(',')}:{})});
      if (stopping) await stopping;
      if (stale || leaving) return;
      if (response.state === 'stale') return invalidate();
      let message = labels.stopped;
      if (response.state === 'preview' && !stopping) {
        stop.disabled = true;
        const next = await post('advance',{sequence});
        if (stale || leaving || next.state !== 'ready') return invalidate();
        const paint=performance.now();
        activate(next, response.diff);
        measure(response.timings,paint);
        const line = document.createElement('p');
        line.textContent = version.textContent+' · '+instruction;
        document.querySelector('#history').append(line);
        const summary = line.parentElement;
        summary.scrollTop = summary.scrollHeight;
        input.value = '';
        message = version.textContent;
      } else {
        balances(response);
        if (!stopping && response.state === 'retry')
          message =
            (response.error === 'AI_QUOTA_EXHAUSTED'
              ? labels.quota
              : response.error === 'AI_BUDGET_EXCEEDED'
                ? labels.providerBudget
                : labels.retry) + (response.error ? ' (' + response.error + ')' : '');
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
#timings summary{cursor:pointer;color:var(--accent)}
#timings[open]{width:100%}
#timings div{display:flex;flex-wrap:wrap;gap:2px 12px;font-variant-numeric:tabular-nums}
.budget{margin-left:auto;color:var(--muted);font-variant-numeric:tabular-nums}
#countdown.ending{color:var(--del);font-weight:600}
@media(max-width:600px){.versions{padding:3px 10px 6px}.versions .budget{margin-left:0}}
#checks{margin:0;padding:5px 20px;font-size:12px;overflow:auto;max-height:23vh;flex-shrink:0;border-top:1px solid var(--edge)}
#checks summary{cursor:pointer;font-weight:600}
#checks.warning summary{border-left:3px solid #db9529;padding-left:7px}
#checks p{margin:5px 0;color:var(--muted)}
#checks label{display:block;cursor:pointer;padding:3px 0}
#checks input{vertical-align:middle;width:auto;margin-right:6px}
.diff .part{font-weight:600;padding:3px 10px;border-top:1px solid var(--edge)}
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
