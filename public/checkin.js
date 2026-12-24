const attendanceAssets = new URL(document.currentScript.src).search;
const attendanceBase = '/api/checkin/events';
const localLabel = (en,vi) => lang==='vi'?vi:en;
const attendanceTime = value => value.slice(0,10).split('-').reverse().join('/')+' · '+value.slice(11);
const methodLabel = m => m==='qr'?localLabel('QR scan','Quét QR'):localLabel('Manual','Nhập thủ công');
function attendanceRoles(roles) {
  return [['checkin-admin','Create and manage own events']]
    .map(([role,label])=>`<label class="choice-card"><input type="checkbox" name="roles" value="${role}" ${roles.includes(role)?'checked':''}><span><strong>${role}</strong><small>${t(label)}</small></span></label>`).join('');
}

function attendanceSummary(e) {
  const full = e.capacity && Number(e.student_count)>=e.capacity;
  return `<p class="muted">${attendanceTime(e.event_at)} ${e.location?' · '+esc(e.location):''}</p>
    <p class="${full?'warn':''}">${localLabel('Unique students','Số sinh viên')} <b>${e.student_count}${e.capacity?' / '+e.capacity:''}</b>
    ${full?localLabel(' · Capacity reached',' · Đã đủ số người'):''}</p>
    ${e.capacity?`<progress class="meter" max="${e.capacity}" value="${e.student_count}"></progress>`:''}`;
}

async function attendancePage(page) {
  const L = localLabel, manage = page==='event-checkin';
  $('#content').innerHTML='<div class="attendance"></div>';
  const root = $('.attendance');
  const events = await api(attendanceBase+(manage?'':'/active'));
  if (!root.isConnected) return;
  if (!manage) return attendanceScanner(root,events);
  root.innerHTML=`<header class="page-head"><h1>${t('Check-in events')}</h1>
    <button class="btn primary" id="create-event">＋ ${L('Create event','Tạo sự kiện')}</button></header>
    <div class="tools"><input type="search" placeholder="${L('Search events','Tìm sự kiện')}">
    <select aria-label="${L('Status','Trạng thái')}"><option value="">${L('All statuses','Tất cả trạng thái')}</option>
    <option value="active">${L('Active','Hoạt động')}</option><option value="stopped">${L('Stopped','Dừng')}</option></select></div>
    <div class="attendance" id="event-list"></div>`;
  $('#create-event').onclick=()=>eventEditor();
  function draw() {
    const filter=$('select',root).value, query=$('input',root).value.trim().toLowerCase();
    const rows=events.filter(e=>(!filter||filter===e.status)&&e.name.toLowerCase().includes(query));
    $('#event-list').innerHTML=rows.map(e=>`<section class="panel">
      <div class="panel-head"><h2>#${e.id} · ${esc(e.name)}</h2>
      <span class="status ${e.status==='active'?'':'paused'}">${e.status==='active'?L('Active','Hoạt động'):L('Stopped','Dừng')}</span></div>
      ${attendanceSummary(e)}${e.notes?`<p>${esc(e.notes)}</p>`:''}
      <div class="tools"><button class="btn primary" data-history="${e.id}">${L('Participants','Danh sách tham dự')}</button>
      <a class="btn" href="${attendanceBase}/${e.id}/history?format=xlsx&lang=${lang}">${L('Export Excel','Xuất Excel')}</a>
      <button class="btn" data-edit="${e.id}">${L('Edit','Chỉnh sửa')}</button>
      <button class="btn" data-delete-event="${e.id}">${L('Delete event','Xóa sự kiện')}</button></div></section>`).join('')||
      `<div class="empty">${L('No events found','Không tìm thấy sự kiện')}</div>`;
    $$('[data-delete-event]',root).forEach(button=>button.onclick=async()=>{
      const event=events.find(e=>e.id===Number(button.dataset.deleteEvent));
      const warning=L('Permanently delete this event and all its attendance records? This cannot be undone.',
        'Xóa vĩnh viễn sự kiện này và toàn bộ lịch sử điểm danh? Không thể hoàn tác.');
      if(!confirm('#'+event.id+' · '+event.name+'\n\n'+warning)) return;
      button.disabled=true;
      try {
        await api(attendanceBase+'/'+event.id,{method:'DELETE'});
        events.splice(events.indexOf(event),1);
        if(root.isConnected) draw();
        toast(L('Event deleted','Đã xóa sự kiện'));
      } catch(err) {
        button.disabled=false;
        toast(err.message);
      }
    });
    $$('[data-edit]',root).forEach(b=>b.onclick=()=>eventEditor(events.find(e=>e.id===Number(b.dataset.edit))));
    $$('[data-history]',root).forEach(b=>b.onclick=()=>showHistory(root,events.find(e=>e.id===Number(b.dataset.history))).catch(err=>toast(err.message)));
  }
  $('input',root).oninput=$('select',root).onchange=draw;
  draw();
}

async function eventEditor(e={}) {
  const L=localLabel;
  let accounts;
  try {
    accounts=await api(attendanceBase+(e.id?'/'+e.id:'')+'/operators');
  } catch(err) { return toast(err.message); }
  openModal(`<h2>${e.id?L('Edit event','Chỉnh sửa sự kiện'):L('Create event','Tạo sự kiện')}</h2>
    <form class="form" id="event-editor">
    <label>${L('Event name','Tên sự kiện')} *<input required maxlength="255" name="name" value="${esc(e.name)}"></label>
    <label>${L('Date and time','Ngày giờ tổ chức')} (UTC+7) *<input type="datetime-local" required name="event_at" value="${esc(e.event_at)}"></label>
    <label>${L('Venue','Địa điểm tổ chức')}<input name="location" maxlength="255" value="${esc(e.location)}"></label>
    <label>${L('Capacity','Số người tối đa')}<input type="number" min="1" max="4294967295" name="capacity" value="${esc(e.capacity)}"></label>
    <label>${L('Notes','Ghi chú')}<textarea name="notes" maxlength="10000">${esc(e.notes)}</textarea></label>
    <label>${L('Status','Trạng thái')}<select name="status"><option value="active">${L('Active','Hoạt động')}</option>
    <option value="stopped" ${e.status==='stopped'?'selected':''}>${L('Stopped','Dừng')}</option></select></label>
    <fieldset class="choice-field"><legend>${L('Check-in operators','Người phụ trách điểm danh')}</legend>
      <input type="search" id="operator-search" placeholder="${L('Search by name or email','Tìm theo tên hoặc email')}">
      <div class="operator-list">${accounts.map(a=>`<label class="choice-card">
        <input type="checkbox" name="operator" value="${a.id}" ${a.assigned?'checked':''}>
        <span><strong>${esc(a.name)}</strong><small>${esc(a.email)}</small></span></label>`).join('')}</div>
      <small id="operator-summary" aria-live="polite"></small>
    </fieldset>
    <output></output><button class="btn primary">${L('Save','Lưu')}</button></form>`);
  function filterOperators() {
    const query=$('#operator-search').value.trim().toLowerCase();
    const cards=$$('.operator-list label');
    let matches=0;
    for(const card of cards) {
      const visible=card.textContent.toLowerCase().includes(query);
      card.classList.toggle('hidden',!visible);
      if(visible) matches++;
    }
    const count=$$('.operator-list input:checked').length;
    $('#operator-summary').textContent=(matches?'':L('No matches. ','Không có kết quả. '))+L('Selected','Đã chọn')+' · '+count;
  }
  $('#operator-search').oninput=filterOperators;
  $('.operator-list').onchange=filterOperators;
  filterOperators();
  $('#event-editor').onsubmit=async ev=>{
    ev.preventDefault();
    const form=ev.target;
    $('button',form).disabled=true;
    try {
      const data=new FormData(form);
      const operator_ids=data.getAll('operator').map(Number);
      data.delete('operator');
      await api(attendanceBase+(e.id?'/'+e.id:''),{method:e.id?'PUT':'POST',body:JSON.stringify({...Object.fromEntries(data),operator_ids})});
      $('#modal').close();
      route();
    } catch(err) { $('output',form).textContent=err.message; $('button',form).disabled=false; }
  };
}

async function showHistory(root,e) {
  const L=localLabel, url=attendanceBase+'/'+e.id+'/history';
  const rows=await api(url);
  root.innerHTML=`<header class="page-head"><h1>${esc(e.name)}</h1><button class="btn">${L('Back to events','Quay lại danh sách sự kiện')}</button></header>
    <div class="tools"><input type="search" placeholder="${L('Student ID','Mã số sinh viên')}">
    <select aria-label="${L('Method','Hình thức')}"><option value="">${L('All methods','Tất cả hình thức')}</option>
    <option value="qr">${methodLabel('qr')}</option><option value="manual">${methodLabel('manual')}</option></select>
    <a class="btn primary" href="${url}?format=xlsx&lang=${lang}">${L('Export all','Xuất tất cả')}</a></div>
    <section class="panel scroll"><table><thead><tr><th>ID</th><th>${L('Student ID','Mã số sinh viên')}</th>
    <th>${L('Time','Ngày giờ')} (UTC+7)</th><th>${L('Method','Hình thức')}</th><th>${L('Recorded by','Người điểm danh')}</th></tr></thead><tbody></tbody></table></section>`;
  $('button',root).onclick=route;
  function renderRows() {
    const method=$('select',root).value;
    $('tbody',root).innerHTML=rows.filter(r=>(!method||method===r.method)&&r.student_id.includes($('input',root).value.trim()))
      .map(r=>`<tr><td>${r.id}</td><td>${esc(r.student_id)}</td><td>${r.recorded_at}</td><td>${methodLabel(r.method)}</td>
        <td>${r.operator_email?`${esc(r.operator_name)}<br><small class="muted">${esc(r.operator_email)}</small>`:L('Unavailable','Không có thông tin')}</td></tr>`).join('')||
      `<tr><td colspan="5">${L('No records','Không có dữ liệu')}</td></tr>`;
  }
  $('input',root).oninput=$('select',root).onchange=renderRows;
  renderRows();
}

let stopAttendanceCamera=()=>{};
window.addEventListener('pagehide',()=>stopAttendanceCamera());

function attendanceScanner(root,events) {
  const L=localLabel;
  if(!events.length) {
    const message=userHasRole(state.user,'admin')||userHasRole(state.user,'checkin-admin')
      ? L('No active events available for check-in.','Không có sự kiện đang hoạt động để điểm danh.')
      : L('You have no active events assigned for check-in.','Bạn chưa được phân công điểm danh cho sự kiện nào.');
    root.innerHTML=`<header class="page-head"><h1>${t('Check-in')}</h1></header>
      <section class="panel scanner"><p class="muted">${message}</p></section>`;
    return;
  }
  root.innerHTML=`<header class="page-head"><h1>${t('Check-in')}</h1></header>
    <section class="panel scanner form">
    <label>${L('Select event','Chọn sự kiện')}<select id="scan-event">
    <option value="">${L('Select event','Chọn sự kiện')}</option>
    ${events.map(e=>`<option value="${e.id}">#${e.id} · ${esc(e.name)} · ${attendanceTime(e.event_at)}</option>`).join('')}</select></label>
    <div id="scan-summary"></div>
    <div class="tools hidden" id="scan-method"><button class="btn">${methodLabel('qr')}</button><button class="btn">${methodLabel('manual')}</button></div>
    <div id="scan-input"></div><output class="warn" role="alert"></output></section>`;
  const select=$('#scan-event'), area=$('#scan-input'), alert=$('output',root);
  const [qr,manual]=$$('#scan-method button');
  let event, stream, timer, generation=0, facing='environment';
  function stop() {
    generation++;
    clearTimeout(timer);
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;
  }
  let heldCode=null;
  stopAttendanceCamera=stop;
  select.onchange=()=>{
    stop();
    heldCode=null;
    event=events.find(e=>e.id===Number(select.value));
    $('#scan-summary').innerHTML=event?attendanceSummary(event):'';
    $('#scan-method').classList.toggle('hidden',!event);
    area.innerHTML=alert.textContent='';
    if(event) mode('manual');
  };
  manual.onclick=()=>mode('manual');
  qr.onclick=()=>mode('qr');
  function mode(method) {
    stop();
    alert.textContent='';
    qr.classList.toggle('primary',method==='qr');
    manual.classList.toggle('primary',method==='manual');
    if(method==='qr') return camera();
    area.innerHTML=`<form class="form"><label>${L('Student ID','Mã số sinh viên')}
      <input required inputmode="numeric" autocomplete="off" placeholder="20241221 / 202512345"></label>
      <button class="btn primary">${L('Review','Kiểm tra')}</button></form>`;
    $('form',area).onsubmit=ev=>{
      ev.preventDefault();
      review($('input',area).value.trim(),method);
    };
  }
  async function camera() {
    const token=generation;
    area.innerHTML=`<video muted playsinline></video><p>${L('Point the camera at the QR code','Đưa mã QR vào khung hình')}</p>
      <button class="btn">${L('Switch camera','Đổi camera')}</button>`;
    $('button',area).onclick=()=>{facing=facing==='environment'?'user':'environment';mode('qr')};
    try {
      if(!window.jsQR) await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src='/vendor/jsqr.js'+attendanceAssets;
        script.onload=resolve;
        script.onerror=reject;
        document.head.append(script);
      });
      if(token!==generation) return;
      const source=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:facing}}});
      if(token!==generation) return source.getTracks().forEach(track=>track.stop());
      stream=source;
      const video=$('video',area);
      video.srcObject=source;
      await video.play();
      const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true});
      let blankFrames=0;
      function read() {
        if(token!==generation) return;
        if(video.readyState>=2 && video.videoWidth) {
          const w=canvas.width=Math.min(800,video.videoWidth);
          const h=canvas.height=Math.round(video.videoHeight*w/video.videoWidth);
          ctx.drawImage(video,0,0,w,h);
          const code=window.jsQR(ctx.getImageData(0,0,w,h).data,w,h);
          if(code) {
            blankFrames=0;
            if(code.data!==heldCode) {
              heldCode=code.data;
              return review(code.data,'qr');
            }
          } else if(++blankFrames>=4) heldCode=null;
        }
        timer=setTimeout(read,200);
      }
      read();
    } catch {
      if(token!==generation) return;
      stop();
      alert.textContent=L('Camera unavailable. Check camera permissions and HTTPS or use manual entry.','Không mở được camera. Kiểm tra quyền camera và HTTPS hoặc nhập thủ công.');
    }
  }
  async function review(student_id,method) {
    stop();
    const token=generation;
    const retry=()=>{heldCode=null;mode(method)};
    const url=attendanceBase+'/'+event.id+'/';
    const post=(action,body)=>api(url+action,{method:'POST',body:JSON.stringify(body)});
    area.innerHTML='';
    alert.textContent='';
    try {
      if(!/^20\d{6,7}$/.test(student_id)) throw Error(L('Use 8 or 9 digits starting with 20.','Mã số sinh viên phải có 8 hoặc 9 chữ số, bắt đầu bằng 20.'));
      const preview=await post('preview',{student_id,method});
      if(token!==generation) return;
      if(preview.repeat) return save();
      area.innerHTML=`<h2>${student_id}</h2><p>${methodLabel(method)}</p>
        ${preview.full?`<p class="warn">${L('Capacity reached.','Đã đủ số người.')}</p>`:''}
        <div class="tools"><button class="btn primary">${L('Confirm','Xác nhận')}</button><button class="btn">${L('Cancel','Hủy')}</button></div>`;
      const [confirm,cancel]=$$('button',area);
      cancel.onclick=retry;
      confirm.onclick=save;
      async function save() {
        const controls=[select,qr,manual,...$$('button',area)];
        for(const el of controls) el.disabled=true;
        try {
          const result=await post('record',{student_id,method});
          if(token!==generation) return;
          event.student_count=result.student_count;
          $('#scan-summary').innerHTML=attendanceSummary(event);
          mode(method);
          if(result.repeat) {
            alert.textContent=student_id+' · '+L('Already recorded. Repeat saved. Student count unchanged.',
              'Đã điểm danh trước đó. Đã lưu lượt mới, số sinh viên không đổi.');
          } else toast('✓ '+student_id);
        } catch(err) {
          if(token===generation) { retry(); alert.textContent=err.message; }
        } finally {
          for(const el of controls) el.disabled=false;
        }
      };
    } catch(err) {
      if(token!==generation) return;
      alert.textContent=err.message;
      area.innerHTML=`<button class="btn">${L('Try again','Thử lại')}</button>`;
      $('button',area).onclick=retry;
    }
  }
}
