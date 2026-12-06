const $ = selector => document.querySelector(selector);
const english = localStorage.getItem('seee-language') === 'en';
const t = (vi, en) => english ? en : vi;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const yearRange = year => `${year}–${year + 1}`;
const termLabel = term => `${t('Nhiệm kỳ', 'Term')} ${term.start_year}–${term.end_year}`;
const roleLabels = {
  secretary:t('Bí thư','Secretary'),
  deputy_secretary:t('Phó Bí thư','Deputy Secretary'),
  committee_member:t('Ủy viên Ban Thường vụ','Standing Committee Member'),
  student_association_president:t('Chủ tịch Hội Sinh viên','Student Association President'),
  group_member:t('Thành viên','Member'),
  group_chair:t('Trưởng ban','Group Chair'),
  group_deputy_chair:t('Phó ban','Deputy Group Chair'),
  group_committee_member:t('Ủy viên','Committee Member')
};
let terms = [], current = 0, selectedYear = null;

function portrait(person) {
  return person.portrait_url
    ? `<img class="yb-portrait" src="${escapeHtml(person.portrait_url)}" alt="${escapeHtml(person.name)}">`
    : '<div class="yb-portrait yb-placeholder" aria-hidden="true">◉</div>';
}

function personCard(person) {
  return `<article class="yb-office" data-role="${person.role}">${portrait(person)}<div>
    <small>${roleLabels[person.role]}</small>
    <h3>${escapeHtml(person.name)}</h3>
    <em>${escapeHtml(person.academic_title)}</em>
    <p>${escapeHtml(person.biography)}</p>
  </div></article>`;
}

function effectiveYear(person, term) {
  return term.groups.find(group => group.id === person.group_id)?.school_year ?? person.school_year ?? null;
}

function groupCard(group, term) {
  const people = group.people.filter(person => {
    const year = effectiveYear(person, term);
    return year === null || year === selectedYear;
  });
  return `<article class="yb-group"><h2>${escapeHtml(group.name)}</h2>
    <div class="yb-group-members">${people.map(person => `<article class="yb-group-member">${portrait(person)}
    <b>${escapeHtml(person.name)}</b><small>${roleLabels[person.role]}</small><small>${escapeHtml(person.academic_title)}</small>
    </article>`).join('') || `<p>${t('Thông tin thành viên đang được cập nhật.', 'Member details are being updated.')}</p>`}</div>
  </article>`;
}

function render() {
  const term = terms[current];
  if (!term) {
    $('#yearbook-book').innerHTML = `<div class="yb-empty">${t('Nội dung kỷ yếu đang được cập nhật.', 'The yearbook is being updated.')}</div>`;
    for (const id of ['previous-term','previous-page','next-term','next-page','term-select','year-select']) $('#' + id).disabled = true;
    return;
  }

  const years = [...new Set([
    ...term.groups.map(group => group.school_year),
    ...term.people.map(person => effectiveYear(person, term))
  ].filter(year => year != null))].sort((a,b) => a-b);
  $('#year-select').innerHTML = `<option value="">${t('Toàn nhiệm kỳ','Term overview')}</option>` +
    years.map(year => `<option value="${year}">${yearRange(year)}</option>`).join('');
  $('#year-select').value = selectedYear ?? '';
  $('#year-select').disabled = !years.length;

  const officers = ['secretary','deputy_secretary','student_association_president','committee_member'].flatMap(role => {
    const people = term.people.filter(person => person.role === role);
    const yearSpecific = selectedYear === null ? [] : people.filter(person => effectiveYear(person, term) === selectedYear);
    return yearSpecific.length ? yearSpecific : people.filter(person => effectiveYear(person, term) === null);
  });
  $('#yearbook-book').innerHTML = `<article class="yb-page">
    <div class="yb-ribbon">${escapeHtml(term.title || termLabel(term))}</div>
    ${term.cover_url ? `<img class="yb-cover" src="${escapeHtml(term.cover_url)}" alt="${t('Ảnh tập thể hoặc sự kiện của nhiệm kỳ','Term group or event photo')}">` : ''}
    ${term.introduction ? `<p class="yb-intro">${escapeHtml(term.introduction)}</p>` : ''}
  </article><article class="yb-page right">
    <h2 class="yb-heading">${t('Ban Thường vụ và lãnh đạo Hội Sinh viên','Standing Committee and Student Association leadership')}</h2>
    <div class="yb-officers">${officers.map(personCard).join('') || `<p>${t('Thông tin đang được cập nhật.', 'Details are being updated.')}</p>`}</div>
  </article>`;
  const groups = term.groups.filter(group => group.school_year == null || group.school_year === selectedYear);
  $('#yearbook-groups').innerHTML = groups.map(group => groupCard(group, term)).join('');
  $('#term-select').value = term.id;
  $('#page-number').textContent = selectedYear === null ? termLabel(term) : yearRange(selectedYear);
  $('#previous-term').disabled = $('#previous-page').disabled = current === 0;
  $('#next-term').disabled = $('#next-page').disabled = current === terms.length - 1;
  document.querySelectorAll('#yearbook-timeline button').forEach((button,index) => {
    button.classList.toggle('active', index === current);
    button.setAttribute('aria-pressed', String(index === current));
  });
}

async function init() {
  if (english) {
    document.documentElement.lang = 'en';
    for (const element of document.querySelectorAll('[data-en]')) element.textContent = element.dataset.en;
    for (const element of document.querySelectorAll('[data-en-label]')) element.setAttribute('aria-label', element.dataset.enLabel);
  }
  try {
    const response = await fetch('/api/public/yearbook');
    if (!response.ok) throw new Error('Yearbook unavailable');
    terms = (await response.json()).terms || [];
    $('#term-select').innerHTML = terms.map(term => `<option value="${term.id}">${termLabel(term)}</option>`).join('');
    $('#yearbook-timeline').innerHTML = terms.map((term,index) => `<button data-index="${index}">${term.start_year}–${term.end_year}</button>`).join('');
    const selectTerm = index => {
      current = index;
      selectedYear = null;
      render();
    };
    document.querySelectorAll('#yearbook-timeline button').forEach(button => {
      button.onclick = () => selectTerm(Number(button.dataset.index));
    });
    $('#term-select').onchange = event => selectTerm(event.currentTarget.selectedIndex);
    $('#year-select').onchange = event => {
      selectedYear = Number(event.currentTarget.value) || null;
      render();
    };
    $('#previous-term').onclick = $('#previous-page').onclick = () => selectTerm(current - 1);
    $('#next-term').onclick = $('#next-page').onclick = () => selectTerm(current + 1);
    render();
  } catch {
    $('#yearbook-book').innerHTML = `<div class="yb-empty">${t('Không thể tải kỷ yếu. Vui lòng thử lại sau.', 'Could not load the yearbook. Try again later.')}</div>`;
  }
}
init();
