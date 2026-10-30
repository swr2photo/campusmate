// CampusMate Real UI Interactive Controller

const PROFILES = [
  {
    name: 'เจน',
    age: '20',
    faculty: 'คณะวิทยาศาสตร์',
    year: 'ปี 2',
    bio: 'หาเพื่อนติวแคล 2 ช่วงเย็น และหาตี้กินหมูกระทะหลังมอค่า ทักมาคุยกันได้นะ ✌️',
    photo: '/f7-preview/images/jane.jpg',
    tags: ['📚 ติวสอบแคล 2', '🍲 ชาบูหลังมอ', '🎲 บอร์ดเกม'],
    spotify: 'Cruel Summer · Taylor Swift',
    score: '94%',
  },
  {
    name: 'พีท',
    age: '21',
    faculty: 'คณะวิศวกรรมศาสตร์',
    year: 'ปี 3',
    bio: 'วิ่งสระน้ำ ม.อ. ทุกเย็น ชวนได้ครับ กำลังหาเพื่อนลงแข่ง Hackathon ประจำปีนี้ 💻',
    photo: '/f7-preview/images/pete.png',
    tags: ['🏃 วิ่งสระน้ำ', '💻 Hackathon', '🏋️ ฟิตเนส'],
    spotify: 'Starboy · The Weeknd',
    score: '89%',
  },
  {
    name: 'แพรว',
    age: '19',
    faculty: 'คณะแพทยศาสตร์',
    year: 'ปี 1',
    bio: 'หาร้านกาแฟเงียบๆ อ่านหนังสือ ใครมีที่แนะนำรอบ ม.อ. แชร์กันได้นะคะ ☕',
    photo: '/f7-preview/images/praew.jpg',
    tags: ['☕ คาเฟ่รอบมอ', '📖 อ่านหนังสือ', '🩺 การแพทย์'],
    spotify: 'Golden Hour · JVKE',
    score: '92%',
  },
];

let profileIdx = 0;

function renderProfile(idx) {
  const p = PROFILES[idx % PROFILES.length];
  const card = document.getElementById('active-card');
  if (!card) return;

  const photo = document.getElementById('card-photo');
  const name = document.getElementById('card-name');
  const age = document.getElementById('card-age');
  const faculty = document.getElementById('card-faculty');
  const year = document.getElementById('card-year');
  const bio = document.getElementById('card-bio');
  const tags = document.getElementById('card-tags');

  if (photo) {
    if (photo.tagName === 'IMG') {
      photo.src = p.photo;
    } else {
      photo.style.backgroundImage = `url('${p.photo}')`;
    }
  }
  if (name) name.innerText = p.name;
  if (age) age.innerText = p.age;
  if (faculty) faculty.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M4 10v7h3v-7H4zm6 0v7h3v-7h-3zm6 0v7h3v-7h-3zM2 22h19v-3H2v3zm10-20L2 6v2h19V6l-9-4z"/></svg> ${p.faculty}`;
  if (year) year.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3L1 9l11 6 9-4.91V17h2V9L12 3z"/></svg> ${p.year}`;
  if (bio) bio.innerText = p.bio;

  if (tags) {
    tags.innerHTML = p.tags.map(t => `<span class="card-tag">${t}</span>`).join('');
  }

  card.style.transform = 'scale(1) translateX(0) rotate(0deg)';
  card.style.opacity = '1';
}

function actionProfile(action) {
  const card = document.getElementById('active-card');
  if (!card) return;

  const p = PROFILES[profileIdx % PROFILES.length];

  if (action === 'like') {
    card.style.transform = 'translateX(130%) rotate(18deg)';
    card.style.opacity = '0';
    showToast(`❤️ ส่งถูกใจหา ${p.name} แล้ว!`);
  } else if (action === 'star') {
    card.style.transform = 'translateY(-120%) scale(1.05)';
    card.style.opacity = '0';
    showToast(`✨ ส่ง Super Like หา ${p.name} แล้ว!`);
  } else {
    card.style.transform = 'translateX(-130%) rotate(-18deg)';
    card.style.opacity = '0';
    showToast(`ข้ามโปรไฟล์`);
  }

  profileIdx++;
  setTimeout(() => {
    renderProfile(profileIdx);
  }, 260);
}

function rewindProfile() {
  if (profileIdx > 0) {
    profileIdx--;
    renderProfile(profileIdx);
    showToast('ย้อนกลับโปรไฟล์ก่อนหน้า');
  } else {
    showToast('นี่คือโปรไฟล์แรกแล้ว');
  }
}

function switchTab(tabId, btn) {
  // Hide all screens
  const screens = document.querySelectorAll('.tab-screen');
  screens.forEach(s => s.classList.remove('active'));

  // Show target screen
  const target = document.getElementById(`tab-${tabId}`);
  if (target) target.classList.add('active');

  // Update tab buttons
  const btns = document.querySelectorAll('.tab-btn');
  btns.forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
}

function filterActivity(pill, type) {
  const pills = document.querySelectorAll('.activity-pill');
  pills.forEach(p => p.classList.remove('active'));
  pill.classList.add('active');
  showToast(`กรองหมวดหมู่: ${pill.innerText.trim()}`);
}

function toggleJoin(btn, title) {
  if (btn.classList.contains('joined')) {
    btn.classList.remove('joined');
    btn.innerText = 'ขอเข้าร่วม';
    showToast(`ยกเลิกคำขอ ${title} แล้ว`);
  } else {
    btn.classList.add('joined');
    btn.innerText = 'ขอเข้าร่วมแล้ว ✓';
    showToast(`🎉 ส่งคำขอเข้าร่วม ${title} สำเร็จ`);
  }
}

function openChat(name) {
  showToast(`เปิดห้องแชตกับ ${name}`);
}

let toastTimer = null;
function showToast(msg) {
  const toast = document.getElementById('cm-toast');
  if (!toast) return;
  toast.innerText = msg;
  toast.classList.add('active');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('active');
  }, 2000);
}

// Window attachments
window.actionProfile = actionProfile;
window.rewindProfile = rewindProfile;
window.switchTab = switchTab;
window.filterActivity = filterActivity;
window.toggleJoin = toggleJoin;
window.openChat = openChat;
window.showToast = showToast;
