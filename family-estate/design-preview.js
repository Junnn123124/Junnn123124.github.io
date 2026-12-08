'use strict';

(function () {
  const DESIGNS = [
    {
      num: '01',
      name: '버건디 페이퍼 에디토리얼',
      recommendTag: '★ 강력 추천 (기존 영업리포트 품격 계승)',
      desc: '따뜻한 한지 미색 배경과 순백 카드 위에 격식 있는 버건디 포인트 단 1색만 절제해 쓴 보고서형 스타일',
      bg: '#F7F5F0',
      surface: '#FFFDF9',
      surface2: '#EFECE4',
      border: '#DED8CA',
      ink: '#1D1B18',
      muted: '#665F54',
      accent: '#7A1F2B',
      accentSoft: 'rgba(122, 31, 43, 0.10)',
      radius: '6px'
    },
    {
      num: '02',
      name: '토스·핀테크 클린 로열블루',
      recommendTag: '★ 숫자·계산기 가독성 1위',
      desc: '밝은 쿨그레이 배경과 순백 카드, 선명한 다크 슬레이트 글씨에 신뢰감 있는 로열 블루 포인트만 사용한 한국형 금융 UI',
      bg: '#F3F5F8',
      surface: '#FFFFFF',
      surface2: '#F8FAFC',
      border: '#E2E8F0',
      ink: '#191F28',
      muted: '#64748B',
      accent: '#1B64DA',
      accentSoft: 'rgba(27, 100, 218, 0.10)',
      radius: '10px'
    },
    {
      num: '03',
      name: '프라이빗 뱅킹 딥 포레스트',
      recommendTag: '★ 부동산·자산관리 선호 1위',
      desc: '차분한 아이보리 세이지 캔버스와 화이트 카드 위에 프라이빗 뱅킹 딥 그린 단 1색으로 안정감을 준 스타일',
      bg: '#F4F6F3',
      surface: '#FFFFFF',
      surface2: '#EEF2EC',
      border: '#D8E0D5',
      ink: '#1A231E',
      muted: '#5B6960',
      accent: '#1B5E43',
      accentSoft: 'rgba(27, 94, 67, 0.10)',
      radius: '8px'
    },
    {
      num: '04',
      name: '스위스 아키텍처 테라코타',
      recommendTag: '건축·잡지형 직선 그리드',
      desc: '스톤 오프화이트와 블랙 잉크의 또렷한 대비 위에 건축 도면 스탬프 같은 번트 테라코타 오렌지 포인트 스타일',
      bg: '#F2F1ED',
      surface: '#FAF9F6',
      surface2: '#EAE8E1',
      border: '#D6D3C9',
      ink: '#18181B',
      muted: '#57534E',
      accent: '#C2410C',
      accentSoft: 'rgba(194, 65, 12, 0.10)',
      radius: '4px'
    },
    {
      num: '05',
      name: '서울 모던 옥스포드 네이비',
      recommendTag: '공공·법령 데이터 정통파',
      desc: '청약홈·법령 조문 판독에 가장 단정하고 권위 있게 어울리는 알라바스터 화이트 + 옥스포드 네이비 단색 포인트',
      bg: '#F1F4F9',
      surface: '#FFFFFF',
      surface2: '#E8EEF5',
      border: '#CBD5E1',
      ink: '#0F172A',
      muted: '#475569',
      accent: '#1E3A8A',
      accentSoft: 'rgba(30, 58, 138, 0.10)',
      radius: '6px'
    },
    {
      num: '06',
      name: '노르딕 샌드 & 에스프레소 브론즈',
      recommendTag: '눈이 가장 편안한 웜톤',
      desc: '형광 백색 눈부심을 없앤 샌드 베이지·소프트 크림 베이스에 브론즈 브라운 포인트를 더해 중년 가족도 편안한 스타일',
      bg: '#F4EFE6',
      surface: '#FCFBF8',
      surface2: '#ECE5D8',
      border: '#DCD2C0',
      ink: '#26211D',
      muted: '#6E6359',
      accent: '#8C5327',
      accentSoft: 'rgba(140, 83, 39, 0.11)',
      radius: '8px'
    },
    {
      num: '07',
      name: '모노크롬 오닉스 & 딥 틸(청록)',
      recommendTag: '실무 대시보드 고밀도형',
      desc: '미스트 그레이·순백·오닉스 무채색 3단 구성 위에 차분한 청록(Deep Teal) 포인트 하나만 사용한 깔끔한 실무형',
      bg: '#F3F4F6',
      surface: '#FFFFFF',
      surface2: '#F8FAFC',
      border: '#E5E7EB',
      ink: '#111827',
      muted: '#6B7280',
      accent: '#0F766E',
      accentSoft: 'rgba(15, 118, 110, 0.10)',
      radius: '8px'
    },
    {
      num: '08',
      name: '경제지 페이퍼 & 스틸 인디고',
      recommendTag: '금융 리포트·신문 지면 감성',
      desc: '파이낸셜 경제지 느낌의 옅은 웜 페이퍼 배경과 밝은 카드 위에 스틸 인디고 블루로 핵심 수치만 잡아주는 스타일',
      bg: '#F8F2EA',
      surface: '#FFFDFB',
      surface2: '#F1E9DF',
      border: '#E2D6C8',
      ink: '#1F242D',
      muted: '#68625B',
      accent: '#2B4C7E',
      accentSoft: 'rgba(43, 76, 126, 0.10)',
      radius: '5px'
    },
    {
      num: '09',
      name: '미니멀 린넨 & 인주 레드(단청)',
      recommendTag: '초절제 무채색 + 1점 강조',
      desc: '색을 거의 쓰지 않은 린넨 화이트와 먹색 본문 조합에 계약서 도장 인주처럼 핵심 버튼·1순위만 붉게 찍는 스타일',
      bg: '#F6F5F2',
      surface: '#FFFFFF',
      surface2: '#EFECE6',
      border: '#DFDDD6',
      ink: '#171717',
      muted: '#666666',
      accent: '#B91C1C',
      accentSoft: 'rgba(185, 28, 28, 0.09)',
      radius: '4px'
    },
    {
      num: '10',
      name: '프렌치 실버 펄 & 딥 플럼',
      recommendTag: '모던 라운지 스타일',
      desc: '흔한 AI 네온 보라가 아닌 차분한 실버 그레이·순백 베이스 위의 고급 와인빛 딥 플럼 단색 포인트 스타일',
      bg: '#F3F4F6',
      surface: '#FFFFFF',
      surface2: '#EEF0F4',
      border: '#DCE0E8',
      ink: '#1E1E24',
      muted: '#646473',
      accent: '#5B2346',
      accentSoft: 'rgba(91, 35, 70, 0.10)',
      radius: '8px'
    }
  ];

  function applyDesign(d) {
    const r = document.documentElement.style;
    r.setProperty('--d-bg', d.bg);
    r.setProperty('--d-surface', d.surface);
    r.setProperty('--d-surface-2', d.surface2);
    r.setProperty('--d-border', d.border);
    r.setProperty('--d-ink', d.ink);
    r.setProperty('--d-muted', d.muted);
    r.setProperty('--d-accent', d.accent);
    r.setProperty('--d-accent-soft', d.accentSoft);
    r.setProperty('--d-radius', d.radius);

    document.getElementById('activeDesignTitle').textContent = `[디자인 ${d.num}] ${d.name} — ${d.recommendTag}`;
    document.getElementById('activeDesignDesc').textContent = d.desc;

    document.getElementById('activeSwatches').innerHTML = [
      { label: '대표1(배경)', hex: d.bg },
      { label: '대표2(카드표면)', hex: d.surface },
      { label: '대표3(본문잉크)', hex: d.ink },
      { label: '포인트(단 1색)', hex: d.accent }
    ]
      .map(
        (s) => `
        <div class="swatch-chip">
          <span class="swatch-box" style="background:${s.hex};"></span>
          <span><b>${s.label}</b> <code>${s.hex}</code></span>
        </div>
      `
      )
      .join('');

    document.querySelectorAll('.t-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-num') === d.num);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    const bar = document.getElementById('themePillsBar');
    bar.innerHTML = DESIGNS.map(
      (d) => `
      <button type="button" class="t-pill" data-num="${d.num}">
        <span class="dot" style="background:${d.accent};"></span>
        <span>${d.num}. ${d.name}</span>
      </button>
    `
    ).join('');

    bar.querySelectorAll('.t-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = DESIGNS.find((x) => x.num === btn.getAttribute('data-num'));
        if (found) applyDesign(found);
      });
    });

    const allGrid = document.getElementById('allTenGrid');
    allGrid.innerHTML = DESIGNS.map(
      (d) => `
      <div class="mini-theme-card" data-cardnum="${d.num}">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <b style="font-size:13.5px;">${d.num}. ${d.name}</b>
          <span style="font-size:11px; color:${d.accent}; font-weight:700;">미리보기 ↑</span>
        </div>
        <div style="display:flex; gap:5px; margin-bottom:7px;">
          <span class="swatch-box" style="background:${d.bg};" title="배경 ${d.bg}"></span>
          <span class="swatch-box" style="background:${d.surface};" title="카드 ${d.surface}"></span>
          <span class="swatch-box" style="background:${d.ink};" title="본문 ${d.ink}"></span>
          <span class="swatch-box" style="background:${d.accent}; width:34px;" title="포인트 ${d.accent}"></span>
        </div>
        <div style="font-size:12px; color:#4b5563; line-height:1.45;">${d.desc}</div>
      </div>
    `
    ).join('');

    allGrid.querySelectorAll('.mini-theme-card').forEach((card) => {
      card.addEventListener('click', () => {
        const found = DESIGNS.find((x) => x.num === card.getAttribute('data-cardnum'));
        if (found) {
          applyDesign(found);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    });

    applyDesign(DESIGNS[0]);
  });
})();
