const $ = selector => document.querySelector(selector);
const english = localStorage.getItem('seee-language') === 'en';
const t = (vi, en) => english ? en : vi;
const escapeHtml = value => String(value ?? '').normalize('NFC').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const yearRange = year => `${year}–${year + 1}`;
const termRange = term => `${term.start_year}–${term.end_year}`;
const termLabel = term => `${t('Nhiệm kỳ', 'Term')} ${termRange(term)}`;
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
  const initials = String(person.name ?? '').trim().split(/\s+/).slice(-2)
    .map(part => Array.from(part)[0]).join('');
  return person.portrait_url
    ? `<img class="yb-portrait" src="${escapeHtml(person.portrait_url)}" alt="${escapeHtml(person.name)}">`
    : `<div class="yb-portrait yb-placeholder" aria-hidden="true">${escapeHtml(initials)}</div>`;
}

function personTitles(person) {
  return [person.role, person.secondary_role].map(role => roleLabels[role]).filter(Boolean).join(' · ');
}

function personCard(person) {
  return `<article class="yb-office" data-role="${person.role}">${portrait(person)}<div>
    <small>${personTitles(person)}</small>
    <h3>${escapeHtml(person.name)}</h3>
    <em>${escapeHtml(person.academic_title)}</em>
    <p>${escapeHtml(person.biography)}</p>
  </div></article>`;
}

function effectiveYear(person, term) {
  return term.groups.find(group => group.id === person.group_id)?.school_year ?? person.school_year ?? null;
}

function groupCard(group, term, heading = 'h2') {
  const people = group.people.filter(person => {
    const year = effectiveYear(person, term);
    return year === null || year === selectedYear;
  });
  return `<article class="yb-group yb-reveal"><${heading}>${escapeHtml(group.name)}</${heading}>
    <div class="yb-group-members">${people.map(person => `<article class="yb-group-member">${portrait(person)}
    <b>${escapeHtml(person.name)}</b><small>${personTitles(person)}</small><small>${escapeHtml(person.academic_title)}</small>
    </article>`).join('') || `<p>${t('Thông tin thành viên đang được cập nhật.', 'Member details are being updated.')}</p>`}</div>
  </article>`;
}

function selectedOfficers(term, roles) {
  const selected = roles.flatMap(role => {
    const people = term.people.filter(person => person.role === role || person.secondary_role === role);
    const yearSpecific = selectedYear === null ? [] : people.filter(person => effectiveYear(person, term) === selectedYear);
    const visible = yearSpecific.length ? yearSpecific : people.filter(person => effectiveYear(person, term) === null);
    return visible.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  });
  return [...new Set(selected)];
}

function render() {
  const term = terms[current];
  if (!term) {
    $('#yearbook-book').innerHTML = `<p class="yb-empty" role="status">${t('Nội dung kỷ yếu đang được cập nhật.', 'The yearbook is being updated.')}</p>`;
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

  const youthOfficers = selectedOfficers(term, ['secretary','deputy_secretary','committee_member']);
  const associationOfficers = selectedOfficers(term, ['student_association_president']);
  $('#yearbook-book').innerHTML = `<article class="yb-page yb-overview yb-reveal${term.cover_url ? '' : ' yb-overview-text'}">
    <h2 id="yearbook-term-title" class="yb-ribbon" tabindex="-1">${escapeHtml(term.title || termLabel(term))}</h2>
    ${term.cover_url ? `<img class="yb-cover" src="${escapeHtml(term.cover_url)}" alt="${t('Ảnh tập thể hoặc sự kiện của nhiệm kỳ','Term group or event photo')}">` : ''}
    ${term.introduction ? `<p class="yb-intro">${escapeHtml(term.introduction)}</p>` : ''}
  </article><article class="yb-page right yb-reveal">
    <h2 id="yearbook-leadership" class="yb-heading" tabindex="-1">${t('Đoàn Thanh niên','Youth Union')}</h2>
    <div class="yb-officers">${youthOfficers.map(personCard).join('') || `<p>${t('Thông tin đang được cập nhật.', 'Details are being updated.')}</p>`}</div>
  </article>`;
  const groups = term.groups.filter(group => group.school_year == null || group.school_year === selectedYear);
  const youthGroups = groups.filter(group => group.organization !== 'student_association');
  const associationGroups = groups.filter(group => group.organization === 'student_association');
  const hasAssociation = associationOfficers.length > 0 || associationGroups.length > 0;
  $('#yearbook-groups').innerHTML = youthGroups.map(group => groupCard(group, term)).join('') + (hasAssociation
    ? `<section id="yearbook-association" class="yb-organization" tabindex="-1" aria-labelledby="yearbook-association-title">
      <div class="yb-group yb-reveal">
        <h2 id="yearbook-association-title">${t('Hội Sinh viên','Student Association')}</h2>
        ${associationOfficers.length ? `<div class="yb-officers">${associationOfficers.map(personCard).join('')}</div>` : ''}
      </div>
      ${associationGroups.map(group => groupCard(group, term, 'h3')).join('')}
    </section>`
    : '');
  $('#yearbook-groups').hidden = !groups.length && !hasAssociation;
  $('#yearbook-roster-link').hidden = !groups.length;
  $('#yearbook-association-link').hidden = !hasAssociation;
  $('#yearbook-shortcuts').hidden = false;
  $('#yearbook-controls').hidden = false;
  $('#term-select').value = term.id;
  $('#yearbook-pagination').hidden = terms.length < 2;
  $('#timeline-previous').disabled = $('#previous-term').disabled = current === 0;
  $('#timeline-next').disabled = $('#next-term').disabled = current === terms.length - 1;

  const timeline = $('#yearbook-timeline');
  for (const [index, button] of Array.from(timeline.children).entries()) {
    button.setAttribute('aria-pressed', String(index === current));
  }
  if (timeline.clientWidth) {
    const active = timeline.children[current].getBoundingClientRect();
    const track = timeline.getBoundingClientRect();
    if (active.left < track.left || active.right > track.right) {
      timeline.scrollLeft += active.left - track.left + (active.width - track.width) / 2;
    }
  }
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
    $('#term-select').innerHTML = terms.map(term => `<option value="${term.id}">${termRange(term)}</option>`).join('');
    $('#yearbook-timeline').innerHTML = terms.map((term,index) => `<button type="button" data-index="${index}" aria-label="${termLabel(term)}">${termRange(term)}</button>`).join('');
    const selectTerm = (index, focusTerm = false) => {
      if (index === current || !terms[index]) return;
      current = index;
      selectedYear = null;
      render();
      if (focusTerm) $('#yearbook-term-title').focus();
    };
    document.querySelectorAll('#yearbook-timeline button').forEach(button => {
      button.onclick = () => selectTerm(Number(button.dataset.index));
    });
    $('#term-select').onchange = event => selectTerm(event.currentTarget.selectedIndex);
    $('#year-select').onchange = event => {
      selectedYear = Number(event.currentTarget.value) || null;
      render();
    };
    $('#timeline-previous').onclick = () => selectTerm(current - 1);
    $('#timeline-next').onclick = () => selectTerm(current + 1);
    $('#previous-term').onclick = () => selectTerm(current - 1, true);
    $('#next-term').onclick = () => selectTerm(current + 1, true);
    render();
  } catch {
    $('#yearbook-book').innerHTML = `<p class="yb-empty" role="alert">${t('Không thể tải kỷ yếu. Vui lòng thử lại sau.', 'Could not load the yearbook. Try again later.')}</p>`;
  }
}
init();
