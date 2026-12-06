const english=localStorage.getItem('seee-language')==='en';
if(english){
  document.documentElement.lang='en';
  for(const element of document.querySelectorAll('[data-en]'))element.textContent=element.dataset.en;
  for(const element of document.querySelectorAll('[data-en-label]'))element.setAttribute('aria-label',element.dataset.enLabel);
}
const sampleRoles=english?['Group Chair','Deputy Group Chair','Committee Member']:['Trưởng ban','Phó ban','Ủy viên'];
const sampleGroups=[
  {target:'sample-association-roster',heading:'h3',name:english?'Student Association Secretariat':'Ban Thư ký Hội Sinh viên',members:['Hoàng Đức Nam','Nguyễn Hà Chi','Trần Anh Minh','Lê Thu Hương','Phạm Quang Huy']},
  {target:'sample-youth-roster',heading:'h2',name:english?'Youth Union Executive Committee':'Ban Chấp hành Đoàn Thanh niên',members:['Nguyễn Hải Linh','Phạm Minh Phúc','Đỗ Thu Ngân','Vũ Khánh An','Trần Gia Bảo','Lê Minh Châu','Nguyễn Đức Duy','Phạm Hà Giang','Đinh Quốc Hưng','Bùi Mai Lan','Vũ Tuấn Long','Hoàng Khánh Ly','Nguyễn Hoàng Nam','Trần Minh Phương','Lê Anh Tuấn']}
];
const initials=name=>name.split(' ').slice(-2).map(part=>part[0]).join('');
const sampleYear=document.getElementById('sample-year');
const associationOfficer=document.getElementById('sample-dual-office').cloneNode(true);
associationOfficer.removeAttribute('id');
document.getElementById('sample-association-officers').append(associationOfficer);
function renderSampleGroups(){
  const groups=sampleYear.selectedIndex===2?sampleGroups.map(group=>({...group,members:group.members.slice(1)})):sampleGroups;
  for (const group of groups) document.getElementById(group.target).innerHTML=`<article class="yb-group yb-reveal"><${group.heading}>${group.name}</${group.heading}><div class="yb-group-members">${group.members.map((name,index)=>`<article class="yb-group-member"><div class="yb-portrait sample-portrait"><span>${initials(name)}</span></div><b>${name}</b><small>${sampleRoles[Math.min(index,2)]}</small></article>`).join('')}</div></article>`;
}
sampleYear.onchange=renderSampleGroups;
renderSampleGroups();
