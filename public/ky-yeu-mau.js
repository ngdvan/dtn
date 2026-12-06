const english=localStorage.getItem('seee-language')==='en';
if(english){
  document.documentElement.lang='en';
  for(const element of document.querySelectorAll('[data-en]'))element.textContent=element.dataset.en;
  for(const element of document.querySelectorAll('[data-en-label]'))element.setAttribute('aria-label',element.dataset.enLabel);
}
const sampleRoles=english?['Group Chair','Deputy Group Chair','Committee Member']:['Trưởng ban','Phó ban','Ủy viên'];
const sampleGroups=[
  {name:'BAN THƯ KÝ HỘI SINH VIÊN',members:['Hoàng Đức Nam','Nguyễn Hà Chi','Trần Anh Minh','Lê Thu Hương','Phạm Quang Huy']},
  {name:'BAN CHẤP HÀNH ĐOÀN THANH NIÊN',members:['Nguyễn Hải Linh','Phạm Minh Phúc','Đỗ Thu Ngân','Vũ Khánh An','Trần Gia Bảo','Lê Minh Châu','Nguyễn Đức Duy','Phạm Hà Giang','Đinh Quốc Hưng','Bùi Mai Lan','Vũ Tuấn Long','Hoàng Khánh Ly','Nguyễn Hoàng Nam','Trần Minh Phương','Lê Anh Tuấn']}
];
const initials=name=>name.split(' ').slice(-2).map(part=>part[0]).join('');
const sampleYear=document.getElementById('sample-year');
function renderSampleGroups(){
  const groups=sampleYear.selectedIndex===2?sampleGroups.map(group=>({...group,members:group.members.slice(1)})):sampleGroups;
  document.getElementById('sample-groups').innerHTML=groups.map(group=>`<article class="yb-group"><h2>${group.name}</h2><div class="yb-group-members">${group.members.map((name,index)=>`<article class="yb-group-member"><div class="yb-portrait sample-portrait"><span>${initials(name)}</span></div><b>${name}</b><small>${sampleRoles[Math.min(index,2)]}</small></article>`).join('')}</div></article>`).join('');
}
sampleYear.onchange=renderSampleGroups;
renderSampleGroups();
