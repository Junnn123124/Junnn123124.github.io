'use strict';

(function () {
  const STATE = {
    vaultsDoc: null,
    selectedProfileMeta: null,
    unlockedProfile: null,
    unlockedRole: null,
    visitorLabel: '',
    regionOrder: [],
    disabledRegions: new Set(),
    checklistDone: {},
    customExpenses: [],
    activeTab: 'tab-sales',
    saleRegFilter: 'ALL',
    subFilter: 'ALL',
    rentFilter: 'ALL',
    failedPinCount: 0,
    lockedUntilMs: 0,
    liveServerBase: null,
    decryptedAuditLogs: []
  };

  function $(id) {
    return document.getElementById(id);
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToB64(bytes) {
    let bin = '';
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
    return btoa(bin);
  }

  function formatManwon(val) {
    const v = Math.round(Number(val) || 0);
    if (v === 0) return '0원';
    const sign = v < 0 ? '-' : '';
    const abs = Math.abs(v);
    const eok = Math.floor(abs / 10000);
    const rem = abs % 10000;
    if (eok > 0 && rem > 0) return `${sign}${eok}억 ${rem.toLocaleString()}만 원`;
    if (eok > 0) return `${sign}${eok}억 원`;
    return `${sign}${rem.toLocaleString()}만 원`;
  }

  function formatManwonDetailed(val) {
    const num = Number(val) || 0;
    if (Math.abs(num) < 0.05) return '0원';
    if (Math.abs(num) < 10000) {
      const won = Math.round(num * 10000);
      return `${num.toFixed(1).replace(/\.0$/, '')}만 원 (${won.toLocaleString()}원)`;
    }
    return formatManwon(num);
  }

  function storageKey(suffix) {
    const pid = (STATE.unlockedProfile && STATE.unlockedProfile.profileId) || 'guest';
    return `re_family_v1_${pid}_${suffix}`;
  }

  function saveProfilePrefs() {
    if (!STATE.unlockedProfile) return;
    try {
      localStorage.setItem(
        storageKey('prefs'),
        JSON.stringify({
          regionOrder: STATE.regionOrder,
          disabledRegions: Array.from(STATE.disabledRegions),
          checklistDone: STATE.checklistDone,
          customExpenses: STATE.customExpenses
        })
      );
    } catch (e) {}
  }

  function loadProfilePrefs(profile) {
    const allRegKeys = (profile.dataset.regions || []).map((r) => r.key);
    let order = Array.isArray(profile.defaultRegionOrder) ? profile.defaultRegionOrder.slice() : allRegKeys.slice();
    for (const rk of allRegKeys) {
      if (!order.includes(rk)) order.push(rk);
    }
    let disabled = new Set();
    if (typeof profile.enabledRegionCountDefault === 'number') {
      order.slice(profile.enabledRegionCountDefault).forEach((k) => disabled.add(k));
    }
    let checklistDone = {};
    let customExpenses = [];

    try {
      const raw = localStorage.getItem(`re_family_v1_${profile.profileId}_prefs`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.regionOrder) && parsed.regionOrder.length > 0) {
          const clean = parsed.regionOrder.filter((k) => allRegKeys.includes(k));
          for (const rk of allRegKeys) {
            if (!clean.includes(rk)) clean.push(rk);
          }
          order = clean;
        }
        if (Array.isArray(parsed.disabledRegions)) {
          disabled = new Set(parsed.disabledRegions.filter((k) => allRegKeys.includes(k)));
        }
        if (parsed.checklistDone && typeof parsed.checklistDone === 'object') {
          checklistDone = parsed.checklistDone;
        }
        if (Array.isArray(parsed.customExpenses)) {
          customExpenses = parsed.customExpenses.slice(0, 12);
        }
      }
    } catch (e) {}

    STATE.regionOrder = order;
    STATE.disabledRegions = disabled;
    STATE.checklistDone = checklistDone;
    STATE.customExpenses = customExpenses;
  }

  /* ========================================================================
     1. WEBCRYPTO PBKDF2-SHA256 (210,000) + AES-256-GCM VAULT UNLOCK
     ======================================================================== */
  async function tryUnlockVaultWithPin(vaultObj, pinText) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('이 브라우저는 WebCrypto 보안 암호화를 지원하지 않습니다. HTTPS 보안 주소로 접속해 주세요.');
    }
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const baseKey = await window.crypto.subtle.importKey('raw', enc.encode(pinText), 'PBKDF2', false, ['deriveKey']);

    for (const slot of vaultObj.keySlots || []) {
      try {
        const salt = b64ToBytes(slot.saltB64);
        const wrapIv = b64ToBytes(slot.ivB64);
        const wrapped = b64ToBytes(slot.wrappedB64);
        const kek = await window.crypto.subtle.deriveKey(
          {
            name: 'PBKDF2',
            salt,
            iterations: Number(slot.iterations) || 210000,
            hash: 'SHA-256'
          },
          baseKey,
          { name: 'AES-GCM', length: 256 },
          false,
          ['decrypt']
        );
        const unwrappedBuf = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: wrapIv }, kek, wrapped);
        const unwrappedBytes = new Uint8Array(unwrappedBuf);
        if (unwrappedBytes.length < 34) continue;
        const contentKeyRaw = unwrappedBytes.slice(0, 32);
        const rolePart = dec.decode(unwrappedBytes.slice(33)); // skip '|'

        const contentKey = await window.crypto.subtle.importKey(
          'raw',
          contentKeyRaw,
          { name: 'AES-GCM', length: 256 },
          false,
          ['decrypt']
        );
        const payloadIv = b64ToBytes(vaultObj.payloadIvB64);
        const payloadCt = b64ToBytes(vaultObj.payloadCtB64);
        const plainBuf = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: payloadIv }, contentKey, payloadCt);
        const profileData = JSON.parse(dec.decode(plainBuf));
        return { ok: true, profileData, role: rolePart };
      } catch (e) {
        // Slot did not match this PIN; continue
      }
    }
    return { ok: false };
  }

  /* ========================================================================
     2. 24/7 HYBRID RSA-OAEP-2048 + AES-256-GCM LOGIN AUDIT LOGGER
     ======================================================================== */
  function detectDeviceSummary() {
    const ua = navigator.userAgent || '';
    let device = 'PC/기타';
    if (/iPhone/i.test(ua)) device = 'iPhone';
    else if (/iPad/i.test(ua)) device = 'iPad';
    else if (/Android/i.test(ua)) device = /SM-|Galaxy/i.test(ua) ? 'Android (갤럭시)' : 'Android 스마트폰';
    else if (/Macintosh/i.test(ua)) device = 'Mac';
    else if (/Windows/i.test(ua)) device = 'Windows PC';

    let browser = '브라우저';
    if (/KAKAOTALK/i.test(ua)) browser = '카카오톡 인앱브라우저';
    else if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/SamsungBrowser/i.test(ua)) browser = '삼성 인터넷';
    else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
    else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

    return `${device} · ${browser}`;
  }

  async function probeClientNetworkInfo() {
    // 1. Fast Cloudflare trace (works 24/7 globally over HTTPS without API key)
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 2500);
      const res = await fetch('https://www.cloudflare.com/cdn-cgi/trace', {
        signal: ctrl.signal,
        cache: 'no-store'
      });
      clearTimeout(tid);
      if (res.ok) {
        const txt = await res.text();
        const kv = {};
        txt.split('\n').forEach((line) => {
          const idx = line.indexOf('=');
          if (idx > 0) kv[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
        });
        if (kv.ip) {
          return { ip: kv.ip, loc: kv.loc ? `국가:${kv.loc} (${kv.colo || 'Edge'})` : '확인됨' };
        }
      }
    } catch (e) {}

    return { ip: '클라이언트 보호IP', loc: 'HTTPS 고정링크 접속' };
  }

  async function encryptAuditRecordRsaHybrid(auditRecord, rsaPublicKeySpkiB64) {
    const spkiBytes = b64ToBytes(rsaPublicKeySpkiB64);
    const rsaPub = await window.crypto.subtle.importKey(
      'spki',
      spkiBytes,
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['encrypt']
    );
    const aesRaw = window.crypto.getRandomValues(new Uint8Array(32));
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const aesKey = await window.crypto.subtle.importKey('raw', aesRaw, { name: 'AES-GCM', length: 256 }, false, [
      'encrypt'
    ]);
    const plainBytes = new TextEncoder().encode(JSON.stringify(auditRecord));
    const ctBuf = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, plainBytes);
    const wrappedKeyBuf = await window.crypto.subtle.encrypt({ name: 'RSA-OAEP' }, rsaPub, aesRaw);

    return {
      v: 1,
      k: bytesToB64(new Uint8Array(wrappedKeyBuf)),
      iv: bytesToB64(iv),
      ct: bytesToB64(new Uint8Array(ctBuf))
    };
  }

  async function decryptAuditEnvelopeRsaHybrid(envelope, rsaPrivateKeyPkcs8B64) {
    const pkcs8Bytes = b64ToBytes(rsaPrivateKeyPkcs8B64);
    const rsaPriv = await window.crypto.subtle.importKey(
      'pkcs8',
      pkcs8Bytes,
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['decrypt']
    );
    const aesRawBuf = await window.crypto.subtle.decrypt({ name: 'RSA-OAEP' }, rsaPriv, b64ToBytes(envelope.k));
    const aesKey = await window.crypto.subtle.importKey('raw', aesRawBuf, { name: 'AES-GCM', length: 256 }, false, [
      'decrypt'
    ]);
    const plainBuf = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(envelope.iv) },
      aesKey,
      b64ToBytes(envelope.ct)
    );
    return JSON.parse(new TextDecoder().decode(plainBuf));
  }

  async function dispatchLoginAuditBeacon(profile, roleTag, visitorName) {
    if (!profile || !profile.auditConfig) return;
    const ac = profile.auditConfig;
    const net = await probeClientNetworkInfo();
    const isSameOriginServer = window.location.pathname.startsWith('/family-estate') && !/github\.io$/i.test(window.location.hostname);

    const eventObj = {
      eventId: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      loginAt: new Date().toISOString(),
      profileId: profile.profileId,
      profileName:
        profile.profileId === 'family1'
          ? '가족 1 (인천 신생아·신혼)'
          : profile.profileId === 'family2'
          ? '가족 2 (경기 중년부부)'
          : '내 전용 (관리자)',
      visitorName: visitorName || (roleTag.includes('MASTER') ? '준호님(마스터점검)' : '가족 구성원'),
      authRole:
        roleTag === 'OWNER_MASTER_PREVIEW'
          ? '관리자 마스터키 점검'
          : roleTag === 'OWNER_ADMIN'
          ? '관리자 본인 인증'
          : '프로필 전용 PIN 로그인',
      device: detectDeviceSummary(),
      ip: net.ip,
      location: net.loc,
      hostMode: isSameOriginServer ? '⚡ 로컬/터널 실시간 서버' : '☁️ 고정링크 클라우드(PC OFF 대응)'
    };

    try {
      const envelope = await encryptAuditRecordRsaHybrid(eventObj, ac.rsaPublicKeySpkiB64);

      // 1) Always write to 24/7 Cloud Audit Stream (works even when user's PC is completely turned OFF!)
      if (ac.auditTopic) {
        fetch(`https://ntfy.sh/${encodeURIComponent(ac.auditTopic)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            Title: 'RE-Family-Audit-Encrypted',
            Cache: 'yes'
          },
          body: JSON.stringify(envelope)
        }).catch(() => {});
      }

      // 2) Also write directly to local/tunnel server if currently reachable
      const targetEndpoints = [];
      if (isSameOriginServer) {
        targetEndpoints.push('/api/family/audit');
      } else if (ac.liveTunnelHint) {
        targetEndpoints.push(`${ac.liveTunnelHint}/api/family/audit`);
      }
      for (const ep of targetEndpoints) {
        fetch(ep, {
          method: 'POST',
          mode: 'cors',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ envelope })
        })
          .then((r) => {
            if (r.ok) {
              const pill = $('connStatusPill');
              if (pill) pill.textContent = '⚡ 고정링크 + 실시간 서버 동기화됨';
            }
          })
          .catch(() => {});
      }
    } catch (e) {}
  }

  async function loadAndDecryptAdminAuditLogs() {
    const p = STATE.unlockedProfile;
    if (!p || !p.auditConfig || !p.auditConfig.isAdmin || !p.auditConfig.rsaPrivateKeyPkcs8B64) return;
    const ac = p.auditConfig;
    const tbody = $('auditLogsTbody');
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:var(--text-muted);">클라우드 및 서버 감사 로그를 RSA-2048 개인키로 복호화 중...</td></tr>';
    }

    const byId = new Map();
    if (Array.isArray(ac.archivedLogs)) {
      for (const item of ac.archivedLogs) {
        if (item && item.eventId) byId.set(item.eventId, item);
      }
    }

    // Pull local server archived logs if on local/tunnel server
    const isSameOriginServer = !/github\.io$/i.test(window.location.hostname);
    if (isSameOriginServer) {
      try {
        const lr = await fetch('/api/family/logs', { cache: 'no-store' });
        if (lr.ok) {
          const lj = await lr.json();
          if (lj && Array.isArray(lj.logs)) {
            for (const item of lj.logs) {
              if (item && item.eventId) byId.set(item.eventId, item);
            }
          }
        }
      } catch (e) {}
    }

    // Pull 24/7 Cloud Audit Queue (captures every login that occurred while PC was turned OFF!)
    if (ac.auditTopic) {
      try {
        const res = await fetch(`https://ntfy.sh/${encodeURIComponent(ac.auditTopic)}/json?poll=1`, {
          cache: 'no-store'
        });
        if (res.ok) {
          const text = await res.text();
          const lines = text.split('\n').filter(Boolean);
          for (const line of lines) {
            try {
              const outer = JSON.parse(line);
              if (!outer || !outer.message) continue;
              const env = JSON.parse(outer.message);
              if (env && env.k && env.iv && env.ct) {
                const dec = await decryptAuditEnvelopeRsaHybrid(env, ac.rsaPrivateKeyPkcs8B64);
                if (dec && dec.eventId) {
                  byId.set(dec.eventId, dec);
                }
              }
            } catch (e) {}
          }
        }
      } catch (e) {}
    }

    const list = Array.from(byId.values()).sort((a, b) => String(b.loginAt || '').localeCompare(String(a.loginAt || '')));
    STATE.decryptedAuditLogs = list;
    renderAdminAuditTable(list);
  }

  function renderAdminAuditTable(logs) {
    const kpi = $('auditKpiGrid');
    const tbody = $('auditLogsTbody');
    if (!kpi || !tbody) return;

    const fam1Cnt = logs.filter((x) => x.profileId === 'family1').length;
    const fam2Cnt = logs.filter((x) => x.profileId === 'family2').length;
    const ownerCnt = logs.filter((x) => x.profileId === 'owner').length;
    const latestStr = logs[0]
      ? new Date(logs[0].loginAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
      : '기록 없음';

    kpi.innerHTML = `
      <div class="kpi-box"><div class="kpi-label">총 누적 로그인 기록</div><div class="kpi-val">${logs.length}건</div><div class="kpi-sub">PC 꺼짐 시간대 포함</div></div>
      <div class="kpi-box"><div class="kpi-label">가족 1 섹션 접속</div><div class="kpi-val" style="color:#38bdf8;">${fam1Cnt}회</div><div class="kpi-sub">인천 신생아·신혼</div></div>
      <div class="kpi-box"><div class="kpi-label">가족 2 섹션 접속</div><div class="kpi-val" style="color:#34d399;">${fam2Cnt}회</div><div class="kpi-sub">경기 중년부부</div></div>
      <div class="kpi-box"><div class="kpi-label">내 전용 접속 / 최근시각</div><div class="kpi-val">${ownerCnt}회</div><div class="kpi-sub">${esc(latestStr)}</div></div>
    `;

    if (logs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:var(--text-muted);">아직 기록된 로그인 접속 내역이 없습니다.</td></tr>';
      return;
    }

    tbody.innerHTML = logs
      .map((lg) => {
        const kst = new Date(lg.loginAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
        const badgeCls = lg.profileId === 'family1' ? 'info' : lg.profileId === 'family2' ? 'primary' : 'urgent';
        return `
          <tr>
            <td style="white-space:nowrap;">${esc(kst)}</td>
            <td><span class="tag-pill ${badgeCls}">${esc(lg.profileName)}</span></td>
            <td><b>${esc(lg.visitorName)}</b></td>
            <td>${esc(lg.authRole)}</td>
            <td>${esc(lg.device)}</td>
            <td><code>${esc(lg.ip)}</code> <span style="color:var(--text-muted); font-size:12px;">${esc(lg.location || '')}</span></td>
            <td>${esc(lg.hostMode)}</td>
          </tr>
        `;
      })
      .join('');
  }

  /* ========================================================================
     3. ZERO-GUESS STATUTORY & MORTGAGE CALCULATION ENGINE
     ======================================================================== */
  // 주택도시기금 신생아 특례 디딤돌 공식 소득구간 × 만기(10/15/20/30년) 기본 특례금리표 (5년 고정)
  function lookupNewbornDidimdolBaseRate(annualIncomeManwon, termYears) {
    const idx = termYears <= 10 ? 0 : termYears <= 15 ? 1 : termYears <= 20 ? 2 : 3;
    const inc = Number(annualIncomeManwon) || 0;
    if (inc <= 0) {
      return {
        eligible: true,
        incomeUnconfirmed: true,
        bracketLabel: '연소득 미입력(임시 중간구간 6,000만~8,500만 기준 표시 — 소득 입력 시 정밀 확정)',
        baseRatePct: [2.65, 2.75, 2.85, 2.90][idx]
      };
    }
    if (inc <= 2000) {
      return { eligible: true, incomeUnconfirmed: false, bracketLabel: '부부합산 2,000만 원 이하 구간', baseRatePct: [1.80, 1.90, 2.00, 2.05][idx] };
    }
    if (inc <= 4000) {
      return { eligible: true, incomeUnconfirmed: false, bracketLabel: '2,000만 원 초과 – 4,000만 원 이하 구간', baseRatePct: [2.05, 2.15, 2.25, 2.35][idx] };
    }
    if (inc <= 6000) {
      return { eligible: true, incomeUnconfirmed: false, bracketLabel: '4,000만 원 초과 – 6,000만 원 이하 구간', baseRatePct: [2.35, 2.45, 2.55, 2.65][idx] };
    }
    if (inc <= 8500) {
      return { eligible: true, incomeUnconfirmed: false, bracketLabel: '6,000만 원 초과 – 8,500만 원 이하 구간', baseRatePct: [2.65, 2.75, 2.85, 2.90][idx] };
    }
    if (inc <= 13000) {
      return { eligible: true, incomeUnconfirmed: false, bracketLabel: '8,500만 원 초과 – 1억 3,000만 원 이하 구간', baseRatePct: [3.00, 3.10, 3.20, 3.30][idx] };
    }
    if (inc <= 15000) {
      return { eligible: true, incomeUnconfirmed: false, dualEarnerRequired: true, bracketLabel: '1.3억 초과 – 1.5억 이하 (맞벌이 특례 구간 · 각 1.3억 이하 필수)', baseRatePct: [3.50, 3.60, 3.70, 3.80][idx] };
    }
    if (inc <= 17500) {
      return { eligible: true, incomeUnconfirmed: false, dualEarnerRequired: true, bracketLabel: '1.5억 초과 – 1.75억 이하 (맞벌이 특례 구간 · 각 1.3억 이하 필수)', baseRatePct: [3.85, 3.95, 4.05, 4.15][idx] };
    }
    if (inc <= 20000) {
      return { eligible: true, incomeUnconfirmed: false, dualEarnerRequired: true, bracketLabel: '1.75억 초과 – 2.0억 이하 (맞벌이 특례 상한 구간 · 각 1.3억 이하 필수)', baseRatePct: [4.20, 4.30, 4.40, 4.50][idx] };
    }
    return {
      eligible: false,
      reason: '부부합산 연소득 2억 원 초과로 신생아 특례 디딤돌 소득 요건(맞벌이 최대 2억)을 초과합니다.',
      baseRatePct: 0
    };
  }

  function computeMaxPrincipalByDtiOrDsr(annualIncomeManwon, existingDebtManwon, evalRatePct, termYears, ratioLimitPct) {
    const inc = Number(annualIncomeManwon) || 0;
    if (inc <= 0) return { unconfirmed: true, maxLoanManwon: Infinity, availAnnualManwon: 0 };
    const availAnnual = Math.max(0, inc * (ratioLimitPct / 100) - (Number(existingDebtManwon) || 0));
    if (availAnnual <= 0) return { unconfirmed: false, maxLoanManwon: 0, availAnnualManwon: 0 };
    const availMonthly = availAnnual / 12;
    const n = Math.max(12, Math.round(termYears * 12));
    const r = Math.max(0.00001, evalRatePct / 100 / 12);
    const factor = Math.pow(1 + r, n);
    const maxP = Math.floor(availMonthly * ((factor - 1) / (r * factor)));
    return { unconfirmed: false, maxLoanManwon: Math.max(0, maxP), availAnnualManwon: Math.round(availAnnual) };
  }

  function computeStatutoryTaxesAndCosts(priceManwon, exclusiveM2, taxMode, dealMode) {
    const P = Math.max(0, Number(priceManwon) || 0);
    const m2 = Number(exclusiveM2) || 84;
    const isOver85 = m2 > 85.0;

    // 1. 취득세 (지방세법 제11조 및 제13조의2)
    let baseAcqRatePct = 1.0;
    let formulaDesc = '';
    if (taxMode === 'REG_2HOME') {
      baseAcqRatePct = 8.0;
      formulaDesc = '지방세법 제13조의2(조정대상지역 2주택 중과): 기본 취득세율 8.0%';
    } else if (taxMode === 'MULTI_3_OR_CORP') {
      baseAcqRatePct = 12.0;
      formulaDesc = '지방세법 제13조의2(조정 3주택 이상 또는 법인 주택 유상취득 중과): 취득세율 12.0% (비조정 3주택은 8.0%)';
    } else {
      if (P <= 60000) {
        baseAcqRatePct = 1.0;
        formulaDesc = '지방세법 제11조제1항제8호(6억 원 이하 유상거래): 취득세율 1.0%';
      } else if (P <= 90000) {
        const pEok = P / 10000;
        baseAcqRatePct = Number(((pEok * 2) / 3 - 3).toFixed(4));
        formulaDesc = `지방세법 제11조제1항제8호(6억 초과~9억 이하 비례세율): (${pEok.toFixed(2)}억 × 2/3 - 3) = ${baseAcqRatePct}%`;
      } else {
        baseAcqRatePct = 3.0;
        formulaDesc = '지방세법 제11조제1항제8호(9억 원 초과 유상거래): 취득세율 3.0%';
      }
    }

    const rawAcqTaxManwon = (P * baseAcqRatePct) / 100;
    let exemptionManwon = 0;
    let exemptionNote = '감면 미적용';

    if (taxMode === 'NEWBORN_CHILDBIRTH') {
      if (P <= 120000) {
        exemptionManwon = Math.min(rawAcqTaxManwon, 500);
        exemptionNote = `지방세특례제한법 제36조의5(출산·양육 주택 감면, 12억 이하): 산출 취득세에서 ${exemptionManwon.toFixed(1)}만 원(한도 500만 원) 공제`;
      } else {
        exemptionNote = '주택 취득가액 12억 원 초과로 출산·양육 취득세 감면(제36조의5) 제외';
      }
    } else if (taxMode === 'FIRST_TIME') {
      if (P <= 120000) {
        exemptionManwon = Math.min(rawAcqTaxManwon, 200);
        exemptionNote = `지방세특례제한법 제36조의3(생애최초 주택 감면, 12억 이하): 산출 취득세에서 ${exemptionManwon.toFixed(1)}만 원(한도 200만 원) 공제`;
      } else {
        exemptionNote = '주택 취득가액 12억 원 초과로 생애최초 취득세 감면(제36조의3) 제외';
      }
    }

    const netAcqTaxManwon = Math.max(0, rawAcqTaxManwon - exemptionManwon);

    // 지방교육세 & 농어촌특별세
    let localEduTaxManwon = 0;
    let ruralTaxManwon = 0;
    if (taxMode === 'REG_2HOME') {
      localEduTaxManwon = (P * 0.4) / 100;
      ruralTaxManwon = isOver85 ? (P * 0.6) / 100 : 0;
    } else if (taxMode === 'MULTI_3_OR_CORP') {
      localEduTaxManwon = (P * 0.4) / 100;
      ruralTaxManwon = isOver85 ? (P * 1.0) / 100 : 0;
    } else {
      localEduTaxManwon = netAcqTaxManwon * 0.1;
      // 생애최초 감면 대상이 아닌 전용 85㎡ 초과 시 농특세 0.2%
      ruralTaxManwon = isOver85 && taxMode !== 'FIRST_TIME' ? (P * 0.2) / 100 : 0;
    }

    const totalTaxManwon = Number((netAcqTaxManwon + localEduTaxManwon + ruralTaxManwon).toFixed(1));

    // 2. 공인중개사 중개보수 (공인중개사법 시행규칙 매매 상한요율 — 분양/청약은 0원!)
    let brokerRatePct = 0;
    let brokerBaseManwon = 0;
    let brokerVatManwon = 0;
    let brokerDesc = '';

    if (dealMode === 'SUBSCRIPTION') {
      brokerDesc = '신규 청약·분양계약은 시행사 직계약이므로 공인중개사 중개보수가 발생하지 않습니다 (0원).';
    } else {
      if (P < 5000) {
        brokerRatePct = 0.6;
        brokerBaseManwon = Math.min(25, (P * 0.6) / 100);
      } else if (P < 20000) {
        brokerRatePct = 0.5;
        brokerBaseManwon = Math.min(80, (P * 0.5) / 100);
      } else if (P < 90000) {
        brokerRatePct = 0.4;
        brokerBaseManwon = (P * 0.4) / 100;
      } else if (P < 120000) {
        brokerRatePct = 0.5;
        brokerBaseManwon = (P * 0.5) / 100;
      } else if (P < 150000) {
        brokerRatePct = 0.6;
        brokerBaseManwon = (P * 0.6) / 100;
      } else {
        brokerRatePct = 0.7;
        brokerBaseManwon = (P * 0.7) / 100;
      }
      brokerVatManwon = brokerBaseManwon * 0.1;
      brokerDesc = `공인중개사법 시행규칙 상한요율 ${brokerRatePct}% 적용: 상한 보수 ${brokerBaseManwon.toFixed(1)}만 원 + 일반과세 부가가치세(10%) ${brokerVatManwon.toFixed(1)}만 원 (간이과세 중개소 이용 시 부가세 감액 가능 · 상한 이내 협의 가능)`;
    }
    const totalBrokerManwon = Number((brokerBaseManwon + brokerVatManwon).toFixed(1));

    // 3. 전자수입인지세 (인지세법 제3조제1항제1호 법정 고정 금액) + 등기/채권 예비비
    let stampTaxManwon = 0;
    if (P > 100000) stampTaxManwon = 35;
    else if (P > 10000) stampTaxManwon = 15;
    else stampTaxManwon = 0;

    // 법무사 대행/셀프등기 및 국민주택채권 즉시매도 할인 추정 예비비 (정확히 미확정 항목임을 명시)
    const regLegalReserveManwon = Number((P <= 60000 ? 75 : 115).toFixed(1));

    return {
      baseAcqRatePct,
      formulaDesc,
      rawAcqTaxManwon: Number(rawAcqTaxManwon.toFixed(1)),
      exemptionManwon: Number(exemptionManwon.toFixed(1)),
      exemptionNote,
      netAcqTaxManwon: Number(netAcqTaxManwon.toFixed(1)),
      localEduTaxManwon: Number(localEduTaxManwon.toFixed(1)),
      ruralTaxManwon: Number(ruralTaxManwon.toFixed(1)),
      totalTaxManwon,
      brokerRatePct,
      brokerBaseManwon: Number(brokerBaseManwon.toFixed(1)),
      brokerVatManwon: Number(brokerVatManwon.toFixed(1)),
      totalBrokerManwon,
      brokerDesc,
      stampTaxManwon,
      regLegalReserveManwon,
      totalAcqExtrasManwon: Number((totalTaxManwon + totalBrokerManwon + stampTaxManwon + regLegalReserveManwon).toFixed(1))
    };
  }

  function runFullZeroGuessCalculation(inputs) {
    const P = Math.max(0, Number(inputs.priceManwon) || 0);
    const m2 = Math.max(10, Number(inputs.exclusiveM2) || 84);
    const ownCash = Math.max(0, Number(inputs.ownCashManwon) || 0);
    const annualIncome = Math.max(0, Number(inputs.annualIncomeManwon) || 0);
    const existDebt = Math.max(0, Number(inputs.existingAnnualDebtManwon) || 0);
    const termYears = Number(inputs.loanTermYears) || 30;
    const regionMeta =
      (STATE.unlockedProfile.dataset.regions || []).find((r) => r.key === inputs.regionKey) || {
        key: inputs.regionKey,
        shortLabel: inputs.regionKey,
        label: inputs.regionKey,
        regulatedDefault: true,
        regulationNote: ''
      };
    const isRegulated = Boolean(regionMeta.regulatedDefault);

    let appliedRatePct = Number(inputs.bankRatePct) || 4.2;
    let rateExplanation = '';
    let maxAllowedLoanManwon = 0;
    let limitBottleneckNote = '';
    let limitBreakdownBullets = [];
    let warnings = [];

    if (inputs.loanProduct === 'NO_LOAN' || inputs.loanProduct === 'FAM2_KEEP_NO_LOAN') {
      appliedRatePct = 0;
      maxAllowedLoanManwon = 0;
      if (inputs.loanProduct === 'FAM2_KEEP_NO_LOAN') {
        rateExplanation = '2025.6.27 가계부채 관리방안(수도권 다주택자 구입목적 주담대 제한)에 따라 기존 지분(1/4) + 경기 빌라 2건 유지 시 LTV 0% (대출 0원) 적용';
        limitBottleneckNote = '수도권 2주택(공유지분 포함) 보유 유지 시 주택구입용 주담대 불가 (LTV 0%)';
        limitBreakdownBullets.push('법적 근거: 금융위원회·관계부처 합동 「수도권 중심 가계부채 관리 강화방안(2025.6.27)」 다주택자 수도권 주택구입 목적 주담대 차단');
      } else {
        rateExplanation = '무대출 순수 자기자본 매수로 이자 0원';
        limitBottleneckNote = '사용자 선택: 무대출 현금 매수';
      }
    } else if (inputs.loanProduct === 'NEWBORN_DIDIMDOL') {
      if (P > 90000 || m2 > 85.0) {
        appliedRatePct = 0;
        maxAllowedLoanManwon = 0;
        const why = P > 90000 ? `주택가격 ${formatManwon(P)} > 상한 9억 원` : `전용면적 ${m2}㎡ > 상한 85㎡`;
        rateExplanation = `신생아 특례 디딤돌 대상 주택 기준(${why}) 초과로 적용 불가 (시중은행 주담대로 변경해 확인하세요)`;
        limitBottleneckNote = `대상주택 요건 미충족 (${why}) → 한도 0원`;
        warnings.push(`선택하신 매물은 ${why}이므로 신생아 특례 디딤돌(9억 이하·85㎡ 이하 전용) 이용이 불가합니다.`);
      } else {
        const lk = lookupNewbornDidimdolBaseRate(annualIncome, termYears);
        if (!lk.eligible) {
          appliedRatePct = 0;
          maxAllowedLoanManwon = 0;
          rateExplanation = lk.reason;
          limitBottleneckNote = lk.reason;
          warnings.push(lk.reason);
        } else {
          const prefSub = Number(inputs.didimdolPrefSubPct) || 0;
          const prefChild = Number(inputs.didimdolExtraChildrenPct) || 0;
          const prefE = inputs.didimdolEContract ? 0.1 : 0;
          const prefNew = inputs.didimdolNewBuild ? 0.1 : 0;
          const totalPref = Number((prefSub + prefChild + prefE + prefNew).toFixed(2));
          const rawFinalRate = Number((lk.baseRatePct - totalPref).toFixed(2));
          appliedRatePct = Math.max(1.2, rawFinalRate);

          rateExplanation = `주택도시기금 신생아 특례 디딤돌 고시금리 [${lk.bracketLabel} · ${termYears}년 만기] 기본 연 ${lk.baseRatePct.toFixed(2)}% - 선택 우대금리 합계 ${totalPref.toFixed(2)}%p = 연 ${appliedRatePct.toFixed(2)}% (최저하한 연 1.20% 적용, 기본 5년간 특례 고정금리)`;
          if (lk.incomeUnconfirmed) {
            warnings.push('부부합산 세전 연소득이 0(미입력)으로 되어 있어 임시 중간 소득구간 금리로 표시 중입니다. 정확한 소득 입력 시 실제 구간 금리가 확정됩니다.');
          }
          if (lk.dualEarnerRequired) {
            warnings.push('연소득 1.3억 초과~2억 이하 구간은 반드시 "맞벌이(부부 각자 연소득 1.3억 이하)" 및 "순자산 5.11억 이하"를 동시에 충족해야 합니다.');
          }

          const ltvPct = 70; // 수도권 기준 LTV 70%
          const ltvCap = Math.floor((P * ltvPct) / 100);
          const fundAbsCap = 40000; // 2025.6.27 이후 신생아 특례 디딤돌 현행 최대한도 4억
          const dtiRes = computeMaxPrincipalByDtiOrDsr(annualIncome, existDebt, appliedRatePct, termYears, 60);

          maxAllowedLoanManwon = Math.min(ltvCap, fundAbsCap, dtiRes.maxLoanManwon);
          limitBreakdownBullets = [
            `① LTV 한도 (수도권 70%): ${formatManwon(P)} × 70% = ${formatManwon(ltvCap)}`,
            `② 주택도시기금 신생아 특례 디딤돌 절대 한도 (2025.6.27 이후 현행 기준): 최대 4억 원 (40,000만 원)`,
            dtiRes.unconfirmed
              ? '③ DTI 60% 한도: 연소득 미입력(0) 상태이므로 DTI 상한 계산 보류 (연소득 입력 시 즉시 반영)'
              : `③ DTI 60% 소득 역산 한도 (연 가용상환액 ${formatManwon(dtiRes.availAnnualManwon)} · 금리 ${appliedRatePct.toFixed(2)}%): ${formatManwon(dtiRes.maxLoanManwon)}`
          ];
          limitBottleneckNote = `위 3가지 법정 상한 중 가장 작은 값인 ${formatManwon(maxAllowedLoanManwon)} 적용`;
        }
      }
    } else if (inputs.loanProduct === 'BOGEUMJARI') {
      if (P > 60000 || (annualIncome > 7000 && annualIncome > 0)) {
        maxAllowedLoanManwon = 0;
        appliedRatePct = Number(inputs.bankRatePct) || 4.05;
        const why = P > 60000 ? '주택가격 6억 원 초과' : '부부합산 소득 7,000만 원 초과(신혼/다자녀 특례 외 일반 기준)';
        rateExplanation = `일반 보금자리론 요건(${why}) 초과로 한도 0원`;
        limitBottleneckNote = why;
        warnings.push(`보금자리론 기본 요건(${why})을 초과합니다. 시중은행 주담대로 전환하여 확인해 보세요.`);
      } else {
        appliedRatePct = Number(inputs.bankRatePct) || 4.05;
        const ltvPct = isRegulated ? 55 : 70;
        const ltvCap = Math.floor((P * ltvPct) / 100);
        const prodCap = 36000; // 일반 3.6억 (생애최초 4.2억)
        const dtiPct = isRegulated ? 50 : 60;
        const dtiRes = computeMaxPrincipalByDtiOrDsr(annualIncome, existDebt, appliedRatePct, termYears, dtiPct);
        maxAllowedLoanManwon = Math.min(ltvCap, prodCap, dtiRes.maxLoanManwon);
        rateExplanation = `한국주택금융공사(HF) 보금자리론 사용자 입력 예상 약정금리 연 ${appliedRatePct.toFixed(2)}% 적용 (실제 실행월 HF 고시금리 확인 필수)`;
        limitBreakdownBullets = [
          `① LTV 한도 (${ltvPct}%): ${formatManwon(ltvCap)}`,
          `② 일반 보금자리론 상품 한도: 3억 6,000만 원`,
          dtiRes.unconfirmed ? `③ DTI ${dtiPct}% 한도: 연소득 미입력` : `③ DTI ${dtiPct}% 한도: ${formatManwon(dtiRes.maxLoanManwon)}`
        ];
        limitBottleneckNote = `보금자리론 최종 한도 ${formatManwon(maxAllowedLoanManwon)}`;
      }
    } else {
      // 시중은행 주담대 (BANK_MORTGAGE | BANK_FIRST_TIME | FAM2_DISPOSAL_BANK)
      appliedRatePct = Number(inputs.bankRatePct) || 4.25;
      const isFirstTime = inputs.loanProduct === 'BANK_FIRST_TIME';
      const ltvPct = isFirstTime ? 70 : isRegulated ? 40 : 70;
      const ltvCap = Math.floor((P * ltvPct) / 100);
      const priceTierCap = P <= 150000 ? 60000 : P <= 250000 ? 40000 : 20000;
      const stressEvalRatePct = Number((appliedRatePct + 3.0).toFixed(2));
      const dsrRes = computeMaxPrincipalByDtiOrDsr(annualIncome, existDebt, stressEvalRatePct, termYears, 40);

      maxAllowedLoanManwon = Math.min(ltvCap, priceTierCap, dsrRes.maxLoanManwon);

      rateExplanation = `사용자 입력 시중은행 예상 약정금리 연 ${appliedRatePct.toFixed(2)}%로 실제 월 이자를 계산하며, 대출한도(DSR 40%) 심사 시에만 스트레스 DSR 3단계 가산금리(+3.00%p → 심사금리 연 ${stressEvalRatePct.toFixed(2)}%)를 적용했습니다.`;
      if (dsrRes.unconfirmed) {
        warnings.push('연소득이 0(미입력)이어서 스트레스 DSR 40% 소득 한도가 반영되지 않았습니다. 연소득을 입력하셔야 실제 은행 승인 가능 한도가 정확히 계산됩니다.');
      }
      if (inputs.loanProduct === 'FAM2_DISPOSAL_BANK') {
        warnings.push('가족 2 처분조건 시나리오: 현재 2주택(서울 지분 1/4 + 경기 빌라) 상태에서는 최소 1건 선처분 + 나머지 1건 처분조건 약정(또는 2건 모두 매각) 및 6개월 내 전입 요건을 충족해야 이 대출 한도가 승인됩니다.');
      }
      limitBreakdownBullets = [
        `① 지역 LTV 한도 (${regionMeta.shortLabel} ${isRegulated ? '규제기준' : '비규제기준'}${isFirstTime ? '·생애최초' : ''} LTV ${ltvPct}%): ${formatManwon(P)} × ${ltvPct}% = ${formatManwon(ltvCap)}`,
        `② 2025.10.15 대책 수도권·규제 시가 구간별 주담대 상한 (${P <= 150000 ? '15억 이하 최대 6억' : P <= 250000 ? '15~25억 이하 최대 4억' : '25억 초과 최대 2억'}): ${formatManwon(priceTierCap)}`,
        dsrRes.unconfirmed
          ? `③ 스트레스 DSR 3단계(DSR 40%, 심사금리 ${stressEvalRatePct.toFixed(2)}%): 연소득 미입력으로 보류`
          : `③ 스트레스 DSR 3단계 한도 (연 가용 원리금 ${formatManwon(dsrRes.availAnnualManwon)} · 심사금리 ${stressEvalRatePct.toFixed(2)}% · ${termYears}년): ${formatManwon(dsrRes.maxLoanManwon)}`
      ];
      limitBottleneckNote = `위 3가지 금융규제 상한 중 최소값인 ${formatManwon(maxAllowedLoanManwon)} 적용`;
    }

    const customCap = Math.max(0, Number(inputs.customLoanOverride) || 0);
    const actualLoanManwon = customCap > 0 ? Math.min(maxAllowedLoanManwon, customCap, P) : Math.min(maxAllowedLoanManwon, P);

    // 월 이자 및 원금 상환액 정밀 계산 (원리금균등 vs 원금균등)
    const nMonths = Math.max(12, Math.round(termYears * 12));
    const monthlyRate = appliedRatePct > 0 ? appliedRatePct / 100 / 12 : 0;
    let firstMonthInterestManwon = 0;
    let firstMonthPrincipalManwon = 0;
    let firstMonthPaymentManwon = 0;
    let avg5YrMonthlyInterestManwon = 0;

    if (actualLoanManwon > 0 && monthlyRate > 0) {
      firstMonthInterestManwon = actualLoanManwon * monthlyRate;
      if (inputs.repayMethod === 'EQUAL_PRINCIPAL') {
        firstMonthPrincipalManwon = actualLoanManwon / nMonths;
        firstMonthPaymentManwon = firstMonthPrincipalManwon + firstMonthInterestManwon;
        // 5년(60개월) 평균 월 이자
        const balAfter60 = Math.max(0, actualLoanManwon - firstMonthPrincipalManwon * 59);
        avg5YrMonthlyInterestManwon = ((actualLoanManwon + balAfter60) / 2) * monthlyRate;
      } else {
        const factor = Math.pow(1 + monthlyRate, nMonths);
        firstMonthPaymentManwon = (actualLoanManwon * (monthlyRate * factor)) / (factor - 1);
        firstMonthPrincipalManwon = firstMonthPaymentManwon - firstMonthInterestManwon;
        // 60개월 누적 이자 평균
        let bal = actualLoanManwon;
        let intSum = 0;
        const mCnt = Math.min(60, nMonths);
        for (let m = 0; m < mCnt; m++) {
          const mi = bal * monthlyRate;
          intSum += mi;
          bal = Math.max(0, bal - (firstMonthPaymentManwon - mi));
        }
        avg5YrMonthlyInterestManwon = intSum / mCnt;
      }
    } else if (actualLoanManwon > 0) {
      firstMonthPrincipalManwon = actualLoanManwon / nMonths;
      firstMonthPaymentManwon = firstMonthPrincipalManwon;
    }

    const taxes = computeStatutoryTaxesAndCosts(P, m2, inputs.taxMode, inputs.dealMode);
    const grandTotalNeededManwon = Number((P + taxes.totalAcqExtrasManwon).toFixed(1));
    const requiredOwnCashManwon = Number((P - actualLoanManwon + taxes.totalAcqExtrasManwon).toFixed(1));
    const cashSurplusOrShortfallManwon = Number((ownCash - requiredOwnCashManwon).toFixed(1));

    // 인천시 아이(i)+ 집드림 1.0 대출이자 지원 적격 판정 (은행 이자와 섞지 않고 별도 투명 안내)
    const incheonSubsidyEligible =
      inputs.regionKey === 'incheon' &&
      P <= 60000 &&
      m2 <= 85.0 &&
      actualLoanManwon > 0 &&
      (annualIncome <= 13000 || annualIncome === 0);
    const coveredPrincipal = Math.min(actualLoanManwon, 30000);
    const estIncheonMonthlyMin = Number(((coveredPrincipal * 0.004) / 12).toFixed(1));
    const estIncheonMonthlyMax = Number(Math.min(25, (coveredPrincipal * 0.008) / 12).toFixed(1));

    return {
      priceManwon: P,
      exclusiveM2: m2,
      ownCashManwon: ownCash,
      regionMeta,
      isRegulated,
      appliedRatePct,
      rateExplanation,
      maxAllowedLoanManwon,
      actualLoanManwon,
      limitBottleneckNote,
      limitBreakdownBullets,
      nMonths,
      firstMonthInterestManwon: Number(firstMonthInterestManwon.toFixed(1)),
      firstMonthPrincipalManwon: Number(firstMonthPrincipalManwon.toFixed(1)),
      firstMonthPaymentManwon: Number(firstMonthPaymentManwon.toFixed(1)),
      avg5YrMonthlyInterestManwon: Number(avg5YrMonthlyInterestManwon.toFixed(1)),
      taxes,
      grandTotalNeededManwon,
      requiredOwnCashManwon,
      cashSurplusOrShortfallManwon,
      incheonSubsidy: {
        eligible: incheonSubsidyEligible,
        coveredPrincipal,
        estMonthlyMin: estIncheonMonthlyMin,
        estMonthlyMax: estIncheonMonthlyMax
      },
      warnings
    };
  }

  function readCurrentCalculatorInputs() {
    return {
      dealMode: $('calcDealMode').value,
      regionKey: $('calcRegionKey').value,
      priceManwon: Number($('calcPriceManwon').value) || 0,
      exclusiveM2: Number($('calcExclusiveM2').value) || 84,
      ownCashManwon: Number($('calcOwnCashManwon').value) || 0,
      annualIncomeManwon: Number($('calcAnnualIncomeManwon').value) || 0,
      existingAnnualDebtManwon: Number($('calcExistingDebtManwon').value) || 0,
      loanProduct: $('calcLoanProduct').value,
      bankRatePct: Number($('calcBankRatePct').value) || 4.2,
      customLoanOverride: Number($('calcCustomLoanOverride').value) || 0,
      didimdolPrefSubPct: Number($('didimdolSubPrefSelect').value) || 0,
      didimdolExtraChildrenPct: Number($('didimdolExtraChildren').value) || 0,
      didimdolEContract: $('didimdolEContractCheck').checked,
      didimdolNewBuild: $('didimdolNewBuildCheck').checked,
      loanTermYears: Number($('calcLoanTermYears').value) || 30,
      repayMethod: $('calcRepayMethod').value,
      taxMode: $('calcTaxMode').value
    };
  }

  function solveMaxPurchasePriceForRegion(regionKey, baseInputs) {
    let bestPrice = 0;
    let bestCalc = null;
    for (let testP = 10000; testP <= 200000; testP += 200) {
      const res = runFullZeroGuessCalculation(
        Object.assign({}, baseInputs, {
          regionKey,
          priceManwon: testP,
          exclusiveM2: baseInputs.exclusiveM2 <= 85 ? baseInputs.exclusiveM2 : 84,
          customLoanOverride: 0
        })
      );
      if (res.requiredOwnCashManwon <= baseInputs.ownCashManwon) {
        bestPrice = testP;
        bestCalc = res;
      }
    }
    return { maxPriceManwon: bestPrice, calc: bestCalc };
  }

  /* ========================================================================
     4. UI RENDERING FUNCTIONS
     ======================================================================== */
  function renderProfileGate() {
    const grid = $('profileGrid');
    if (!grid || !STATE.vaultsDoc) return;
    const metas = STATE.vaultsDoc.publicProfilesMeta || [];
    grid.innerHTML = metas
      .map(
        (m) => `
      <div class="profile-card" tabindex="0" role="button" data-pid="${esc(m.id)}" style="--card-accent: ${esc(m.accent)};">
        <div class="profile-avatar" style="--card-accent: ${esc(m.accent)};">${esc(m.avatarText)}</div>
        <div class="profile-name">${esc(m.name)}</div>
        <span class="profile-tag">${esc(m.tag)}</span>
        <div class="profile-desc">${esc(m.desc)}</div>
        <div class="profile-lock-pill">🔒 간단 비밀번호 입력</div>
      </div>
    `
      )
      .join('');

    const builtKst = STATE.vaultsDoc.builtAt
      ? new Date(STATE.vaultsDoc.builtAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
      : '';
    $('vaultBuildMeta').textContent = `암호화 알고리즘: PBKDF2-SHA256(210,000회) + AES-256-GCM · 최신 데이터 빌드: ${builtKst}`;

    grid.querySelectorAll('.profile-card').forEach((card) => {
      const openFn = () => openPinModal(card.getAttribute('data-pid'));
      card.addEventListener('click', openFn);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openFn();
        }
      });
    });
  }

  function openPinModal(profileId) {
    const meta = (STATE.vaultsDoc.publicProfilesMeta || []).find((m) => m.id === profileId);
    if (!meta) return;
    STATE.selectedProfileMeta = meta;
    $('modalProfileTag').textContent = meta.tag;
    $('modalProfileName').textContent = `${meta.name} 입장`;
    $('modalProfileDesc').textContent = '전달받으신 해당 섹션의 간단 비밀번호를 입력해 주세요.';
    $('pinErrorBox').textContent = '';
    $('profilePinInput').value = '';
    $('profilePinInput').type = 'password';
    $('togglePinVisBtn').textContent = '보기';

    try {
      const savedName = localStorage.getItem(`re_family_nick_${profileId}`) || '';
      $('visitorLabelInput').value = savedName;
    } catch (e) {}

    $('pinModalBackdrop').classList.remove('hidden');
    setTimeout(() => $('profilePinInput').focus(), 60);
  }

  function closePinModal() {
    $('pinModalBackdrop').classList.add('hidden');
  }

  function getActiveRankedRegions() {
    return STATE.regionOrder.filter((rk) => !STATE.disabledRegions.has(rk));
  }

  function getRegionRankNumber(regKey) {
    const active = getActiveRankedRegions();
    const idx = active.indexOf(regKey);
    return idx >= 0 ? idx + 1 : 99;
  }

  function renderNoticeAndChecklist() {
    const p = STATE.unlockedProfile;
    const container = $('noticeCardsContainer');
    container.innerHTML = (p.notices || [])
      .map(
        (n) => `
      <article class="notice-card ${esc(n.tagType || 'info')}">
        <div class="notice-meta">
          <span class="tag-pill ${esc(n.tagType || 'info')}">${esc(n.tag)}</span>
          <span style="color:var(--text-muted);">${esc(n.date)}</span>
        </div>
        <h3>${esc(n.title)}</h3>
        <ul class="notice-points">
          ${(n.points || []).map((pt) => `<li>${esc(pt)}</li>`).join('')}
        </ul>
      </article>
    `
      )
      .join('');

    const chkWrap = $('requiredChecklistWrap');
    const chkGrid = $('checklistGrid');
    if (Array.isArray(p.requiredInfoChecklist) && p.requiredInfoChecklist.length > 0) {
      chkWrap.classList.remove('hidden');
      chkGrid.innerHTML = p.requiredInfoChecklist
        .map((txt, idx) => {
          const isDone = Boolean(STATE.checklistDone[idx]);
          return `
            <label class="check-item ${isDone ? 'done' : ''}">
              <input type="checkbox" data-chkidx="${idx}" ${isDone ? 'checked' : ''} />
              <span>${esc(txt)}</span>
            </label>
          `;
        })
        .join('');
      chkGrid.querySelectorAll('input[type="checkbox"]').forEach((box) => {
        box.addEventListener('change', () => {
          const i = box.getAttribute('data-chkidx');
          STATE.checklistDone[i] = box.checked;
          box.closest('.check-item').classList.toggle('done', box.checked);
          saveProfilePrefs();
        });
      });
    } else {
      chkWrap.classList.add('hidden');
    }
  }

  function renderRegionRankEditor() {
    const p = STATE.unlockedProfile;
    const regMap = new Map((p.dataset.regions || []).map((r) => [r.key, r]));
    const counts = (p.dataset.summary && p.dataset.summary.regionCounts) || {};

    // Quick preset bar (for Family 2 dual presets!)
    const presetBar = $('quickPresetsBar');
    if (Array.isArray(p.regionPresetsQuick) && p.regionPresetsQuick.length > 0) {
      presetBar.classList.remove('hidden');
      presetBar.innerHTML = p.regionPresetsQuick
        .map(
          (pr) =>
            `<button type="button" class="btn btn-ghost btn-sm" data-presetid="${esc(pr.id)}">⚡ ${esc(pr.label)}</button>`
        )
        .join('');
      presetBar.querySelectorAll('button[data-presetid]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = p.regionPresetsQuick.find((x) => x.id === btn.getAttribute('data-presetid'));
          if (found) {
            STATE.regionOrder = found.order.slice();
            STATE.disabledRegions.clear();
            saveProfilePrefs();
            refreshAllViews();
          }
        });
      });
    } else {
      presetBar.classList.add('hidden');
    }

    let activeCounter = 0;
    const listEl = $('regionRankList');
    listEl.innerHTML = STATE.regionOrder
      .map((rk, idx) => {
        const meta = regMap.get(rk);
        if (!meta) return '';
        const isOff = STATE.disabledRegions.has(rk);
        if (!isOff) activeCounter += 1;
        const rankText = isOff ? '제외됨' : `${activeCounter}순위`;
        const rankCls = !isOff && activeCounter <= 3 ? `top${activeCounter}` : '';
        const rc = counts[rk] || { sales: 0, subscriptions: 0, rentals: 0 };

        return `
          <div class="region-rank-card ${isOff ? 'disabled-reg' : ''}">
            <div class="rank-badge ${rankCls}">${rankText}</div>
            <div class="rank-info">
              <div class="rank-name">${esc(meta.shortLabel)} <span style="font-size:11.5px; font-weight:500; color:var(--text-muted);">${meta.regulatedDefault ? '(규제 LTV40%)' : '(비규제 LTV70%)'}</span></div>
              <div class="rank-counts">실매물 ${rc.sales}건 · 청약 ${rc.subscriptions}건 · 임대 ${rc.rentals}건</div>
            </div>
            <div class="rank-btns">
              <button type="button" class="rank-btn" data-act="up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''} title="순위 올리기">▲</button>
              <button type="button" class="rank-btn" data-act="down" data-idx="${idx}" ${idx === STATE.regionOrder.length - 1 ? 'disabled' : ''} title="순위 내리기">▼</button>
              <button type="button" class="rank-btn" data-act="toggle" data-rk="${esc(rk)}">${isOff ? '켜기' : '끄기'}</button>
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('.rank-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-act');
        if (act === 'up' || act === 'down') {
          const i = Number(btn.getAttribute('data-idx'));
          const j = act === 'up' ? i - 1 : i + 1;
          if (j >= 0 && j < STATE.regionOrder.length) {
            const tmp = STATE.regionOrder[i];
            STATE.regionOrder[i] = STATE.regionOrder[j];
            STATE.regionOrder[j] = tmp;
            saveProfilePrefs();
            refreshAllViews();
          }
        } else if (act === 'toggle') {
          const rk = btn.getAttribute('data-rk');
          if (STATE.disabledRegions.has(rk)) {
            STATE.disabledRegions.delete(rk);
          } else if (getActiveRankedRegions().length > 1) {
            STATE.disabledRegions.add(rk);
          }
          saveProfilePrefs();
          refreshAllViews();
        }
      });
    });
  }

  function populateCalculatorDefaults() {
    const p = STATE.unlockedProfile;
    const d = p.calculatorDefaults || {};
    const regSelect = $('calcRegionKey');
    regSelect.innerHTML = (p.dataset.regions || [])
      .map((r) => `<option value="${esc(r.key)}">${esc(r.label)}</option>`)
      .join('');

    $('calcDealMode').value = d.dealMode || 'SALE';
    regSelect.value = d.regionKey || STATE.regionOrder[0] || 'incheon';
    $('calcPriceManwon').value = d.priceManwon || 50000;
    $('calcExclusiveM2').value = d.exclusiveM2 || 84;
    $('calcOwnCashManwon').value = d.ownCashManwon || 20000;
    $('calcAnnualIncomeManwon').value = d.annualIncomeManwon ?? 7500;
    $('calcExistingDebtManwon').value = d.existingAnnualDebtManwon || 0;
    $('calcLoanProduct').value = d.loanProduct || 'BANK_MORTGAGE';
    $('calcBankRatePct').value = d.bankRatePct || 4.2;
    $('calcCustomLoanOverride').value = 0;
    $('didimdolSubPrefSelect').value = String(d.didimdolPrefSubPct ?? 0);
    $('didimdolExtraChildren').value = '0';
    $('didimdolEContractCheck').checked = Boolean(d.didimdolPrefEContract);
    $('didimdolNewBuildCheck').checked = Boolean(d.didimdolPrefNewBuild);
    $('calcLoanTermYears').value = String(d.loanTermYears || 30);
    $('calcRepayMethod').value = d.repayMethod || 'ANNUITY';
    $('calcTaxMode').value = d.taxMode || 'BASIC_1HOME';

    // Default checked state for Didimdol filter on Family 1
    $('onlyDidimdolCheck').checked = p.profileId === 'family1';
    $('onlyAffordableCheck').checked = false;

    renderMonthlyExpenseInputs(d.monthlyItems || {});
  }

  const BASE_MONTHLY_FIELDS = [
    { key: 'mgmtFee', label: '③ 아파트 공용관리비 (경비·청소·승강기 등)', defaultVal: 20 },
    { key: 'utilities', label: '④ 세대 전기 · 수도 · 도시가스/난방비', defaultVal: 14 },
    { key: 'repairReserve', label: '⑤ 장기수선충당금 (소유자 부담분)', defaultVal: 3 },
    { key: 'propertyTaxMonthly', label: '⑥ 보유세(재산세·도시지역분) 월 환산 예상액', defaultVal: 4.5 },
    { key: 'internetParkingEtc', label: '⑦ 통신(인터넷/TV) · 추가주차 · 생활예비비', defaultVal: 6 }
  ];

  function renderMonthlyExpenseInputs(defaultsObj) {
    const wrap = $('monthlyExpenseRows');
    const fixedHtml = `
      <div class="monthly-row" style="border-color:rgba(14,165,233,0.4);">
        <span><b>① 월 은행 대출 이자금</b> (1회차 기준 · 자동계산)</span>
        <input type="number" id="autoRowInterest" readonly tabindex="-1" style="background:#0f172a; color:#7dd3fc; font-weight:700;" />
        <span style="font-size:11.5px; color:var(--text-muted);">만 원</span>
      </div>
      <div class="monthly-row" style="border-color:rgba(16,185,129,0.4);">
        <span><b>② 월 대출 원금 상환액</b> (내 자산 적립분 · 자동계산)</span>
        <input type="number" id="autoRowPrincipal" readonly tabindex="-1" style="background:#0f172a; color:#6ee7b7; font-weight:700;" />
        <span style="font-size:11.5px; color:var(--text-muted);">만 원</span>
      </div>
    ` +
      BASE_MONTHLY_FIELDS.map((f) => {
        const val = defaultsObj[f.key] !== undefined ? defaultsObj[f.key] : f.defaultVal;
        return `
          <div class="monthly-row">
            <label for="mexp_${f.key}">${esc(f.label)}</label>
            <input type="number" id="mexp_${f.key}" data-mexp="${f.key}" value="${val}" min="0" max="500" step="0.5" />
            <span style="font-size:11.5px; color:var(--text-muted);">만 원</span>
          </div>
        `;
      }).join('') +
      STATE.customExpenses
        .map(
          (ce, idx) => `
          <div class="monthly-row">
            <span>➕ ${esc(ce.name)}</span>
            <input type="number" data-customidx="${idx}" value="${Number(ce.val) || 0}" min="0" max="1000" step="0.5" />
            <button type="button" class="rank-btn" data-delcustom="${idx}" title="삭제">✕</button>
          </div>
        `
        )
        .join('');

    wrap.innerHTML = fixedHtml;
    wrap.querySelectorAll('input[data-mexp], input[data-customidx]').forEach((inp) => {
      inp.addEventListener('input', () => {
        if (inp.hasAttribute('data-customidx')) {
          const i = Number(inp.getAttribute('data-customidx'));
          if (STATE.customExpenses[i]) {
            STATE.customExpenses[i].val = Number(inp.value) || 0;
            saveProfilePrefs();
          }
        }
        renderCalculatorResults();
      });
    });
    wrap.querySelectorAll('button[data-delcustom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-delcustom'));
        STATE.customExpenses.splice(i, 1);
        saveProfilePrefs();
        renderMonthlyExpenseInputs(readBaseMonthlyFieldValues());
        renderCalculatorResults();
      });
    });
  }

  function readBaseMonthlyFieldValues() {
    const out = {};
    for (const f of BASE_MONTHLY_FIELDS) {
      const el = $(`mexp_${f.key}`);
      out[f.key] = el ? Math.max(0, Number(el.value) || 0) : f.defaultVal;
    }
    return out;
  }

  function renderCalculatorResults() {
    const inputs = readCurrentCalculatorInputs();
    const isDidimdol = inputs.loanProduct === 'NEWBORN_DIDIMDOL';
    $('didimdolPrefBox').classList.toggle('hidden', !isDidimdol);
    $('manualRateGroup').classList.toggle('hidden', isDidimdol || inputs.loanProduct === 'NO_LOAN' || inputs.loanProduct === 'FAM2_KEEP_NO_LOAN');

    const res = runFullZeroGuessCalculation(inputs);

    // Populate auto interest & principal rows
    if ($('autoRowInterest')) $('autoRowInterest').value = res.firstMonthInterestManwon.toFixed(1);
    if ($('autoRowPrincipal')) $('autoRowPrincipal').value = res.firstMonthPrincipalManwon.toFixed(1);

    const baseMonthly = readBaseMonthlyFieldValues();
    const nonLoanMonthlySum =
      Object.values(baseMonthly).reduce((a, b) => a + b, 0) +
      STATE.customExpenses.reduce((a, c) => a + (Number(c.val) || 0), 0);
    const totalMonthlyOutflow = Number((res.firstMonthPaymentManwon + nonLoanMonthlySum).toFixed(1));

    // Verdict Banner
    const banner = $('calcVerdictBanner');
    let bannerHtml = '';
    if (res.cashSurplusOrShortfallManwon >= 0) {
      banner.className = 'alert-banner ok';
      bannerHtml = `🟢 <b>매수 자금 충족!</b> 총 필요자금 <b>${formatManwon(res.grandTotalNeededManwon)}</b> 중 대출 <b>${formatManwon(res.actualLoanManwon)}</b> + 내 필요현금 <b>${formatManwon(res.requiredOwnCashManwon)}</b>으로, 보유 자기자본(${formatManwon(res.ownCashManwon)}) 대비 <b>${formatManwon(res.cashSurplusOrShortfallManwon)} 여유</b>가 남습니다.`;
    } else {
      banner.className = 'alert-banner danger';
      bannerHtml = `🔴 <b>자기자본 부족 주의!</b> 대출 최대한도(<b>${formatManwon(res.actualLoanManwon)}</b>)를 제외한 실필요 현금이 <b>${formatManwon(res.requiredOwnCashManwon)}</b>이므로, 현재 입력하신 자기자본(${formatManwon(res.ownCashManwon)}) 대비 <b>${formatManwon(Math.abs(res.cashSurplusOrShortfallManwon))}이 추가로 필요</b>합니다.`;
    }
    if (res.warnings.length > 0) {
      bannerHtml += `<div style="margin-top:6px; font-size:12px; opacity:0.95;">⚠️ ${res.warnings.map(esc).join('<br/>⚠️ ')}</div>`;
    }
    banner.innerHTML = bannerHtml;

    // Ratio Bar
    const total = Math.max(1, res.grandTotalNeededManwon);
    const loanPct = Number(((res.actualLoanManwon / total) * 100).toFixed(1));
    const coveredEquity = Math.min(res.ownCashManwon, res.requiredOwnCashManwon);
    const equityPct = Number(((coveredEquity / total) * 100).toFixed(1));
    const shortManwon = Math.max(0, res.requiredOwnCashManwon - res.ownCashManwon);
    const shortPct = Number(((shortManwon / total) * 100).toFixed(1));
    const priceLtvActual = res.priceManwon > 0 ? ((res.actualLoanManwon / res.priceManwon) * 100).toFixed(1) : '0.0';

    $('resTotalCostText').textContent = formatManwon(res.grandTotalNeededManwon);
    $('resRatioBar').innerHTML = `
      <div class="ratio-seg-equity" style="width:${equityPct}%;" title="내 자기자본 투입 ${equityPct}%"></div>
      <div class="ratio-seg-loan" style="width:${loanPct}%;" title="대출 조달 ${loanPct}%"></div>
      ${shortPct > 0 ? `<div class="ratio-seg-short" style="width:${shortPct}%;" title="부족 자금 ${shortPct}%"></div>` : ''}
    `;
    $('resRatioLegend').innerHTML = `
      <span>🟩 내 현금 투입: <b>${formatManwon(coveredEquity)} (${equityPct}%)</b></span>
      <span>🟦 은행 대출금: <b>${formatManwon(res.actualLoanManwon)} (총비용의 ${loanPct}% · 매매가의 ${priceLtvActual}%)</b></span>
      ${shortManwon > 0 ? `<span style="color:#fca5a5;">🟥 부족 현금: <b>${formatManwon(shortManwon)} (${shortPct}%)</b></span>` : ''}
    `;

    // 4 KPI Cards
    $('resLoanAmount').textContent = `${formatManwon(res.actualLoanManwon)} (${priceLtvActual}%)`;
    $('resLoanSub').textContent = `법정 최대한도: ${formatManwon(res.maxAllowedLoanManwon)}`;
    $('resReqCash').textContent = formatManwon(res.requiredOwnCashManwon);
    $('resCashDiff').textContent =
      res.cashSurplusOrShortfallManwon >= 0
        ? `보유현금 대비 +${formatManwon(res.cashSurplusOrShortfallManwon)} 여유`
        : `보유현금 대비 ${formatManwon(res.cashSurplusOrShortfallManwon)} 부족`;
    $('resFirstMonthInterest').textContent =
      res.actualLoanManwon > 0
        ? `연 ${res.appliedRatePct.toFixed(2)}% · 월 ${res.firstMonthInterestManwon.toFixed(1)}만`
        : '무대출 · 이자 0원';
    $('resMonthlyPrincipalAndInt').textContent =
      res.actualLoanManwon > 0
        ? `월 원리금 합계 ${res.firstMonthPaymentManwon.toFixed(1)}만 (첫달 원금 ${res.firstMonthPrincipalManwon.toFixed(1)}만 · 5년평균이자 ${res.avg5YrMonthlyInterestManwon.toFixed(1)}만)`
        : '원리금 상환 없음';
    $('resTotalMonthlyOutflow').textContent = `월 ${totalMonthlyOutflow.toFixed(1)}만 원`;
    $('resTotalMonthlyBreakdown').textContent = `원리금 ${res.firstMonthPaymentManwon.toFixed(1)}만 + 관리·공과·세금·기타 ${nonLoanMonthlySum.toFixed(1)}만`;

    // Incheon 1.0 Interest Subsidy Box
    const incBox = $('incheonSubsidyNotice');
    if (res.incheonSubsidy.eligible) {
      incBox.classList.remove('hidden');
      incBox.innerHTML = `
        💡 <b>[인천시 아이(i)+ 집드림 '1.0 대출' 추가 이자지원 중복 가능 대상]</b><br/>
        인천시 소재 · 6억 이하 · 전용 85㎡ 이하 · 부부소득 1.3억 이하(2025년 이후 출생 자녀) 충족 시, 위 은행 약정이자와 별도로 인천주거포털 공고 신청을 통해 대출잔액 3억 한도(${formatManwon(res.incheonSubsidy.coveredPrincipal)}) 기준 <b>연 0.4%~0.8%p(1자녀 기준 월 약 ${res.incheonSubsidy.estMonthlyMin}~${res.incheonSubsidy.estMonthlyMax}만 원, 최대 5년간)</b> 이자 환급 지원이 가능합니다. (※ 예산·공고 일정에 따르므로 위 기본 은행이자에서는 임의 차감하지 않고 정직하게 별도 표기했습니다.)
      `;
    } else {
      incBox.classList.add('hidden');
    }

    // Subscription Stage Table (10% / 60% / 30%)
    const subBox = $('subscriptionScheduleBox');
    if (inputs.dealMode === 'SUBSCRIPTION') {
      subBox.classList.remove('hidden');
      const down10 = Math.round(res.priceManwon * 0.1);
      const mid60 = Math.round(res.priceManwon * 0.6);
      const bal30 = res.priceManwon - down10 - mid60;
      const netAtMoveIn = Math.max(0, mid60 + bal30 - res.actualLoanManwon) + res.taxes.totalAcqExtrasManwon;
      subBox.innerHTML = `
        <div class="table-wrap" style="margin-bottom:0;">
          <table class="data-table">
            <thead>
              <tr><th>청약 분양 납부 단계</th><th>분양가 비율 · 금액</th><th>자금 조달 구조 (실무 기준)</th></tr>
            </thead>
            <tbody>
              <tr><td><b>1단계: 계약금 (당첨 후 약 1개월 내)</b></td><td>10% · <b>${formatManwon(down10)}</b></td><td>순수 자기자본 납부 필수 (보유현금 ${formatManwon(res.ownCashManwon)} 중 우선 투입)</td></tr>
              <tr><td><b>2단계: 중도금 (공사기간 6회 분할)</b></td><td>60% · <b>${formatManwon(mid60)}</b></td><td>통상 시공사 집단대출(이자후불제 또는 무이자 — 단지별 모집공고문 확인 필수)</td></tr>
              <tr><td><b>3단계: 입주 잔금 + 취득세·등기</b></td><td>30%(${formatManwon(bal30)}) + 부대비용(${formatManwon(res.taxes.totalAcqExtrasManwon)})</td><td>주담대/디딤돌(<b>${formatManwon(res.actualLoanManwon)}</b>)로 중도금 상환 후 <b>입주 시 추가 현금 약 ${formatManwon(netAtMoveIn)}</b> 납부</td></tr>
            </tbody>
          </table>
        </div>
      `;
    } else {
      subBox.classList.add('hidden');
    }

    // Acquisition Breakdown Table
    $('acqBreakdownTbody').innerHTML = `
      <tr><td>주택 매매가(또는 분양가)</td><td><b>${formatManwon(res.priceManwon)}</b></td><td>전용 ${res.exclusiveM2}㎡ · ${esc(res.regionMeta.shortLabel)}</td></tr>
      <tr><td>취득세 + 지방교육세 + 농특세 (감면 반영 후)</td><td><b>${formatManwonDetailed(res.taxes.totalTaxManwon)}</b></td><td>산출취득세 ${res.taxes.rawAcqTaxManwon}만 - 감면 ${res.taxes.exemptionManwon}만 + 부가세 ${(res.taxes.localEduTaxManwon + res.taxes.ruralTaxManwon).toFixed(1)}만</td></tr>
      <tr><td>공인중개사 중개보수 (상한 + VAT 10%)</td><td><b>${formatManwonDetailed(res.taxes.totalBrokerManwon)}</b></td><td>${inputs.dealMode === 'SUBSCRIPTION' ? '분양 직계약 0원' : `법정 상한요율 ${res.taxes.brokerRatePct}% 기준`}</td></tr>
      <tr><td>정부 전자수입인지세 (인지세법 고정액)</td><td><b>${formatManwonDetailed(res.taxes.stampTaxManwon)}</b></td><td>${res.priceManwon > 10000 && res.priceManwon <= 100000 ? '1억 초과~10억 이하 법정 15만 원' : res.priceManwon > 100000 ? '10억 초과 법정 35만 원' : '1억 이하 비과세'}</td></tr>
      <tr><td>등기신청수수료 · 법무사 · 국민주택채권 할인 예비비</td><td><b>${formatManwonDetailed(res.taxes.regLegalReserveManwon)}</b></td><td>⚠️ 미확정 추정예비비 (당일 채권할인율·셀프등기 시 절감)</td></tr>
    `;

    // 5 Click-to-Expand Zero-Guess Memos
    $('basisMemosContainer').innerHTML = `
      <details class="basis-memo">
        <summary>📌 [메모 1] 왜 대출금리가 연 ${res.appliedRatePct.toFixed(2)}%로 적용되었나요? (금리 근거 보기)</summary>
        <div class="basis-body">
          <p><b>적용 결과:</b> <code>연 ${res.appliedRatePct.toFixed(2)}%</code> (월 이율 <code>${(res.appliedRatePct / 12).toFixed(4)}%</code>)</p>
          <ul>
            <li><b>금리 결정 근거:</b> ${esc(res.rateExplanation)}</li>
            <li><b>거짓·추측 방지 원칙:</b> 신생아 특례 디딤돌은 국토교통부 주택도시기금(기금e든든) 공식 소득×만기 고시표와 체크하신 우대항목만 반영했으며, 시중은행 주담대는 은행·신용점수·코픽스(COFIX)/금융채 일자별로 다르므로 임의로 낮추지 않고 입력하신 약정금리를 그대로 사용했습니다.</li>
            <li><b>스트레스 금리 분리 원칙:</b> 스트레스 DSR 3단계 가산금리(<code>+3.00%p</code>)는 금융당국 규정상 <b>최대 대출한도를 줄이는 심사 수식에만</b> 사용되며, 매달 은행에 내는 실제 이자금에는 가산되지 않습니다.</li>
          </ul>
        </div>
      </details>

      <details class="basis-memo">
        <summary>📌 [메모 2] 왜 최대 대출한도가 ${formatManwon(res.maxAllowedLoanManwon)}인가요? (LTV·DSR 규제 근거)</summary>
        <div class="basis-body">
          <p><b>최종 한도 판정:</b> <code>${esc(res.limitBottleneckNote)}</code></p>
          <ul>
            ${res.limitBreakdownBullets.map((b) => `<li>${esc(b)}</li>`).join('') || '<li>대출 미사용 모드입니다.</li>'}
            <li><b>지역 규제 메모:</b> ${esc(res.regionMeta.regulationNote || '')}</li>
          </ul>
        </div>
      </details>

      <details class="basis-memo">
        <summary>📌 [메모 3] 취득세 ${formatManwonDetailed(res.taxes.totalTaxManwon)}은 어떤 법령 수식으로 계산되었나요?</summary>
        <div class="basis-body">
          <ul>
            <li><b>기본 취득세율 근거:</b> ${esc(res.taxes.formulaDesc)} → 감면 전 취득세 <code>${res.taxes.rawAcqTaxManwon}만 원</code></li>
            <li><b>법정 세액감면 반영:</b> ${esc(res.taxes.exemptionNote)} → 감면 후 취득세 <code>${res.taxes.netAcqTaxManwon}만 원</code></li>
            <li><b>지방교육세 및 농어촌특별세:</b> 지방교육세 <code>${res.taxes.localEduTaxManwon}만 원</code> + 농어촌특별세(${res.exclusiveM2 > 85 ? '전용 85㎡ 초과 과세' : '전용 85㎡ 이하 비과세'}) <code>${res.taxes.ruralTaxManwon}만 원</code></li>
          </ul>
        </div>
      </details>

      <details class="basis-memo">
        <summary>📌 [메모 4] 중개보수(${formatManwonDetailed(res.taxes.totalBrokerManwon)}) 및 인지세·등기비 산출 근거</summary>
        <div class="basis-body">
          <ul>
            <li><b>중개보수 근거:</b> ${esc(res.taxes.brokerDesc)}</li>
            <li><b>전자수입인지세(확정 법정액):</b> 「인지세법」 제3조제1항제1호 부동산 소유권 이전 증서 기준 <code>${res.taxes.stampTaxManwon}만 원</code> (1억 초과~10억 이하 15만 원 고정. ※ 주담대 약정 금액이 5,000만 원 초과 시 대출 인지세 7만 원[은행 50%·본인 3.5만 원]이 추가될 수 있습니다.)</li>
            <li><b>등기·채권 예비비(${res.taxes.regLegalReserveManwon}만 원 — 미확정 항목 고지):</b> 국민주택채권 매입액은 매매가가 아니라 아직 공개되지 않은 개별 호실의 <b>시가표준액(공시가격)</b>과 잔금 당일 채권할인율에 의해 결정되므로 추측하여 확정값처럼 적지 않고 보수적 예비비로 분리 표기했습니다.</li>
          </ul>
        </div>
      </details>

      <details class="basis-memo">
        <summary>📌 [메모 5] 첫 달 이자(${res.firstMonthInterestManwon.toFixed(1)}만 원) 및 월 총비용(${totalMonthlyOutflow.toFixed(1)}만 원) 수학 공식</summary>
        <div class="basis-body">
          <ul>
            <li><b>첫 달 은행 이자 산식:</b> <code>대출원금 ${res.actualLoanManwon.toLocaleString()}만 원 × (연 ${res.appliedRatePct.toFixed(2)}% ÷ 12개월) = 월 ${res.firstMonthInterestManwon.toFixed(2)}만 원</code></li>
            <li><b>상환방식(${inputs.repayMethod === 'EQUAL_PRINCIPAL' ? '원금균등분할' : '원리금균등분할'} · ${res.nMonths}개월):</b> 첫 달 원금 상환액 <code>${res.firstMonthPrincipalManwon.toFixed(2)}만 원</code> + 첫 달 이자 <code>${res.firstMonthInterestManwon.toFixed(2)}만 원</code> = 월 원리금 <code>${res.firstMonthPaymentManwon.toFixed(2)}만 원</code> (초기 5년 월평균 이자는 약 <code>${res.avg5YrMonthlyInterestManwon.toFixed(1)}만 원</code>)</li>
            <li><b>비대출 월 주거·생활비 합산:</b> 직접 입력/수정하신 관리비·공과금·장기수선충당금·재산세 월할·기타 항목 합계 <code>${nonLoanMonthlySum.toFixed(1)}만 원</code>을 더하여 총 <code>월 ${totalMonthlyOutflow.toFixed(1)}만 원</code>이 산출되었습니다.</li>
          </ul>
        </div>
      </details>
    `;

    // Also keep Sales Tab Regional Affordability Table synchronized with current calculator profile!
    renderSalesTab(inputs);
  }

  function renderSalesTab(calcInputs) {
    const p = STATE.unlockedProfile;
    const inputs = calcInputs || readCurrentCalculatorInputs();
    const regMap = new Map((p.dataset.regions || []).map((r) => [r.key, r]));
    const activeRegs = getActiveRankedRegions();
    const allListings = p.dataset.saleListings || [];

    // 1. Summary Banner & Regional Max Affordability Table
    const prodSelect = $('calcLoanProduct');
    const prodLabel = prodSelect.options[prodSelect.selectedIndex]
      ? prodSelect.options[prodSelect.selectedIndex].text
      : inputs.loanProduct;

    $('regionalAffordSummaryBanner').innerHTML = `
      💰 <b>현재 적용 자금 기준:</b> 가용 자기자본 <b>${formatManwon(inputs.ownCashManwon)}</b> · 부부합산 연소득 <b>${inputs.annualIncomeManwon > 0 ? formatManwon(inputs.annualIncomeManwon) : '미입력(DSR 미반영)'}</b> · 대출방식 <b>[${esc(prodLabel)}]</b> 기준 희망지역별 매수 가능 상한액입니다.
    `;

    const maxByReg = new Map();
    const rowsHtml = activeRegs
      .map((rk, i) => {
        const meta = regMap.get(rk);
        if (!meta) return '';
        const solved = solveMaxPurchasePriceForRegion(rk, inputs);
        maxByReg.set(rk, solved.maxPriceManwon);
        const regSales = allListings.filter((x) => x.regionKey === rk);
        const withinCnt = regSales.filter((x) => x.priceManwon <= solved.maxPriceManwon + 2000).length;

        return `
          <tr>
            <td><span class="rank-badge ${i < 3 ? 'top' + (i + 1) : ''}">${i + 1}순위</span></td>
            <td><b>${esc(meta.shortLabel)}</b> <span style="color:var(--text-muted); font-size:12px;">${esc(meta.label.replace(/^[^\(]+/, ''))}</span></td>
            <td>${meta.regulatedDefault ? '🟠 규제기준(시중 LTV 40%)' : '🟢 비규제(시중 LTV 70%)'}</td>
            <td><b style="color:#38bdf8; font-size:14.5px;">${solved.maxPriceManwon > 0 ? '최대 ' + formatManwon(solved.maxPriceManwon) : '자본/요건 확인'}</b></td>
            <td>${solved.calc ? formatManwon(solved.calc.actualLoanManwon) : '-'}</td>
            <td>${solved.calc ? formatManwon(solved.calc.requiredOwnCashManwon) : '-'}</td>
            <td>총 ${regSales.length}건 중 <b style="color:#34d399;">예산권 ${withinCnt}건</b></td>
          </tr>
        `;
      })
      .join('');
    $('regionalAffordTbody').innerHTML = rowsHtml;

    // 2. Region Filter Chips in Sales Tab
    const fltBar = $('salesFilterBar');
    fltBar.innerHTML =
      `<button type="button" class="chip-btn ${STATE.saleRegFilter === 'ALL' ? 'active' : ''}" data-reg="ALL">내 희망지역 전체(${activeRegs.length}개 권역)</button>` +
      activeRegs
        .map((rk, i) => {
          const meta = regMap.get(rk);
          const cnt = allListings.filter((x) => x.regionKey === rk).length;
          return `<button type="button" class="chip-btn ${STATE.saleRegFilter === rk ? 'active' : ''}" data-reg="${esc(rk)}">${i + 1}순위 ${esc(meta ? meta.shortLabel : rk)} (${cnt})</button>`;
        })
        .join('');

    fltBar.querySelectorAll('button[data-reg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.saleRegFilter = btn.getAttribute('data-reg');
        renderSalesTab(inputs);
      });
    });

    // 3. Filter & Sort Listings
    const onlyAfford = $('onlyAffordableCheck').checked;
    const onlyDidimdol = $('onlyDidimdolCheck').checked;
    const sortMode = $('saleSortSelect').value;

    let filtered = allListings.filter((item) => {
      if (!activeRegs.includes(item.regionKey)) return false;
      if (STATE.saleRegFilter !== 'ALL' && item.regionKey !== STATE.saleRegFilter) return false;
      if (onlyDidimdol && !item.newbornDidimdolEligible) return false;
      if (onlyAfford) {
        const cap = maxByReg.get(item.regionKey) || 0;
        if (item.priceManwon > cap + 2000) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sortMode === 'PRICE_ASC') return a.priceManwon - b.priceManwon;
      if (sortMode === 'PRICE_DESC') return b.priceManwon - a.priceManwon;
      const ra = getRegionRankNumber(a.regionKey);
      const rb = getRegionRankNumber(b.regionKey);
      if (ra !== rb) return ra - rb;
      return a.priceManwon - b.priceManwon;
    });

    $('cntSalesTab').textContent = String(filtered.length);

    const grid = $('salesCardsGrid');
    if (filtered.length === 0) {
      grid.innerHTML = `<div class="section-box" style="grid-column:1/-1; text-align:center; color:var(--text-muted);">현재 필터 조건에 맞는 매물이 없습니다. [내 예산 이내 매물만 보기] 체크를 해제하거나 정밀 계산기에서 자기자본·대출 조건을 조정해 보세요.</div>`;
      return;
    }

    grid.innerHTML = filtered
      .slice(0, 120)
      .map((item) => {
        const rank = getRegionRankNumber(item.regionKey);
        const sim = runFullZeroGuessCalculation(
          Object.assign({}, inputs, {
            dealMode: 'SALE',
            regionKey: item.regionKey,
            priceManwon: item.priceManwon,
            exclusiveM2: item.exclusiveM2 || 84,
            customLoanOverride: 0
          })
        );
        const diff = sim.cashSurplusOrShortfallManwon;
        const affordTag =
          diff >= 0
            ? `<span class="tag-pill primary">🟢 내 자금 매수가능 (여유 ${formatManwon(diff)})</span>`
            : diff >= -2000
            ? `<span class="tag-pill info">🟡 네고·조율 사정권 (부족 ${formatManwon(Math.abs(diff))})</span>`
            : `<span class="tag-pill urgent">⚪ 추가자본 ${formatManwon(Math.abs(diff))} 필요</span>`;

        return `
          <article class="item-card">
            <div class="item-card-top">
              <span class="rank-badge ${rank <= 3 ? 'top' + rank : ''}">${rank}순위 ${esc(item.regionShort)}</span>
              <span style="font-size:12px; color:var(--text-muted);">${esc(item.platform)} · ${item.houseType === 'VILLA' ? '연립/빌라' : '아파트'}</span>
            </div>
            <div class="item-title">${esc(item.complexName)}</div>
            <div class="item-sub">${esc(item.address)} ${item.dongFloor ? '· ' + esc(item.dongFloor) : ''} · 전용 ${item.exclusiveM2}㎡(${item.pyeong}평) ${item.builtYear ? '· ' + esc(item.builtYear) : ''}</div>
            <div style="display:flex; align-items:baseline; justify-content:space-between; flex-wrap:wrap; gap:6px;">
              <div class="price-highlight">매매 ${esc(item.priceLabel)}</div>
              ${affordTag}
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:5px;">
              ${item.newbornDidimdolEligible ? '<span class="tag-pill info">👶 신생아특례 디딤돌 적격(9억·85㎡↓)</span>' : ''}
              ${item.incheon1PctEligible ? '<span class="tag-pill primary">💎 인천 1.0 이자지원 중복대상(6억↓)</span>' : ''}
            </div>
            <div class="elig-box">
              <div><b>대출 예상:</b> ${formatManwon(sim.actualLoanManwon)} (연 ${sim.appliedRatePct.toFixed(2)}%)</div>
              <div><b>취득세·복비 포함 실필요현금:</b> <b>${formatManwon(sim.requiredOwnCashManwon)}</b></div>
              <div><b>월 원리금(첫 달):</b> ${sim.firstMonthPaymentManwon.toFixed(1)}만 원 (이자 ${sim.firstMonthInterestManwon.toFixed(1)}만)</div>
            </div>
            <div class="card-actions">
              <button type="button" class="btn btn-accent btn-sm" data-loadcalc="${esc(item.id)}">🧮 이 매물로 계산기·근거 열기</button>
              <a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">실매물 원문 ↗</a>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('button[data-loadcalc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = allListings.find((x) => x.id === btn.getAttribute('data-loadcalc'));
        if (!target) return;
        $('calcDealMode').value = 'SALE';
        $('calcRegionKey').value = target.regionKey;
        $('calcPriceManwon').value = target.priceManwon;
        $('calcExclusiveM2').value = target.exclusiveM2 || 84;
        $('calcCustomLoanOverride').value = 0;
        switchTab('tab-calc');
        renderCalculatorResults();
        $('tab-calc').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  function renderSubscriptionsTab() {
    const p = STATE.unlockedProfile;
    const pid = p.profileId;
    const subs = (p.dataset.subscriptions || []).slice();

    const filtered = subs.filter((s) => {
      const profInfo = pid === 'family1' ? s.family1 : pid === 'family2' ? s.family2 : s.owner;
      if (STATE.subFilter === 'ELIGIBLE') {
        if (pid === 'family2') return s.family2 && (s.family2.status === 'ELIGIBLE_NOW' || s.family2.status === 'CONDITIONAL_LOTTERY');
        if (pid === 'family1') return s.family1 && s.family1.status !== 'RESTRICTED_CITY';
        return true;
      }
      if (STATE.subFilter === 'ARBITRARY') return Boolean(s.tags && s.tags.isArbitrary);
      if (STATE.subFilter === 'MAIN_LOTTERY') return Boolean(s.tags && (s.tags.isPublicSale || s.tags.isPrivateMain));
      if (STATE.subFilter === 'POST_JUPJUP') return Boolean(s.tags && (s.tags.isPostUnranked || s.tags.isCancelResupply));
      return Boolean(profInfo);
    });

    filtered.sort((a, b) => {
      const ra = getRegionRankNumber(a.regionKey);
      const rb = getRegionRankNumber(b.regionKey);
      if (ra !== rb) return ra - rb;
      return String(b.postedDate || '').localeCompare(String(a.postedDate || ''));
    });

    $('cntSubsTab').textContent = String(subs.length);

    const grid = $('subsCardsGrid');
    if (filtered.length === 0) {
      grid.innerHTML = `<div class="section-box" style="grid-column:1/-1; text-align:center; color:var(--text-muted);">해당 필터에 해당하는 청약 공고가 없습니다.</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((s) => {
        const rank = getRegionRankNumber(s.regionKey);
        const rankTag =
          rank < 99
            ? `<span class="rank-badge ${rank <= 3 ? 'top' + rank : ''}">내 ${rank}순위 권역 (${esc(s.region)})</span>`
            : `<span class="rank-badge">기타 수도권 (${esc(s.region)})</span>`;
        const pInfo =
          pid === 'family1'
            ? s.family1
            : pid === 'family2'
            ? s.family2
            : { badge: s.owner && s.owner.badge, detail: '2027-01-15 화성 동탄 단독세대주 전입 기준 판독' };

        return `
          <article class="item-card">
            <div class="item-card-top">
              ${rankTag}
              <span class="tag-pill info">${esc(s.supplyType)}</span>
            </div>
            <div class="item-title">${esc(s.title)}</div>
            <div class="item-sub">${esc(s.org)} ${s.builder ? '· ' + esc(s.builder) : ''}</div>
            <div style="font-size:13px; color:#fde68a;">
              📅 공고일: <b>${esc(s.postedDate)}</b> · 청약접수: <b>${esc(s.applyPeriod)}</b>
            </div>
            <div class="elig-box">
              <div class="elig-badge">${esc(pInfo ? pInfo.badge : '')}</div>
              <div class="elig-detail">${esc(pInfo ? pInfo.detail : '')}</div>
            </div>
            <div class="card-actions">
              <a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">청약홈/LH 공고문 확인 ↗</a>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderRentalsTab() {
    const p = STATE.unlockedProfile;
    const activeRegs = getActiveRankedRegions();
    const rentals = (p.dataset.publicRentals || []).slice();

    const filtered = rentals.filter((r) => {
      if (STATE.rentFilter === 'NEWBORN') return Boolean(r.isNewbornFit);
      if (STATE.rentFilter === 'MY_REGIONS') return activeRegs.includes(r.regionKey);
      return true;
    });

    filtered.sort((a, b) => {
      if (a.id === 'IH-INCHEON-1000WON-OFFICIAL' && p.profileId === 'family1') return -1;
      if (b.id === 'IH-INCHEON-1000WON-OFFICIAL' && p.profileId === 'family1') return 1;
      const ra = getRegionRankNumber(a.regionKey);
      const rb = getRegionRankNumber(b.regionKey);
      if (ra !== rb) return ra - rb;
      return (b.isNewbornFit ? 1 : 0) - (a.isNewbornFit ? 1 : 0);
    });

    $('cntRentalsTab').textContent = String(rentals.length);

    const grid = $('rentalsCardsGrid');
    grid.innerHTML = filtered
      .map((r) => {
        const rank = getRegionRankNumber(r.regionKey);
        const rankTag =
          rank < 99
            ? `<span class="rank-badge ${rank <= 3 ? 'top' + rank : ''}">내 ${rank}순위 (${esc(r.region)})</span>`
            : `<span class="rank-badge">수도권 (${esc(r.region)})</span>`;

        const noteText =
          p.profileId === 'family2'
            ? '⚠️ 참고: 공공임대(행복·매입·국민임대)는 세대원 전원 무주택 요건이 필수이므로 현재 지분·빌라 보유 상태에서는 지원 대상이 아닙니다.'
            : r.fam1Note;

        return `
          <article class="item-card">
            <div class="item-card-top">
              ${rankTag}
              <span class="tag-pill primary">${esc(r.category)}</span>
            </div>
            <div class="item-title">${esc(r.title)}</div>
            <div class="item-sub">${esc(r.org)} · 상태: ${esc(r.status || '공고중')}</div>
            <div style="font-size:13px; color:#7dd3fc;">
              📅 게시: ${esc(r.postedDate || '-')} · 마감/일정: <b>${esc(r.closeDate || '공고문 참조')}</b>
            </div>
            <div class="elig-box">
              <div class="elig-detail" style="color:var(--text-sub);">${esc(noteText)}</div>
            </div>
            <div class="card-actions">
              <a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">공고 원문 바로가기 ↗</a>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function switchTab(tabId) {
    STATE.activeTab = tabId;
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tab') === tabId);
    });
    document.querySelectorAll('.tab-pane').forEach((pane) => {
      pane.classList.toggle('hidden', pane.id !== tabId);
    });
    if (tabId === 'tab-admin-logs') {
      loadAndDecryptAdminAuditLogs();
    }
  }

  function refreshAllViews() {
    renderRegionRankEditor();
    renderSubscriptionsTab();
    renderRentalsTab();
    renderCalculatorResults();
  }

  function enterUnlockedWorkspace(profileData, roleTag, visitorLabel) {
    STATE.unlockedProfile = profileData;
    STATE.unlockedRole = roleTag;
    STATE.visitorLabel = visitorLabel;

    loadProfilePrefs(profileData);

    const meta = STATE.selectedProfileMeta || { avatarText: 'MY', accent: '#0ea5e9' };
    $('wsAvatar').textContent = meta.avatarText;
    $('wsAvatar').style.background = `linear-gradient(135deg, ${meta.accent}, #1e293b)`;
    $('wsTitle').textContent = profileData.profileTitle;
    $('wsSubtitle').textContent = profileData.subtitle;

    const isAdmin = Boolean(profileData.auditConfig && profileData.auditConfig.isAdmin);
    $('adminLogsTabBtn').classList.toggle('hidden', !isAdmin);

    $('gateScreen').classList.add('hidden');
    closePinModal();
    $('workspaceScreen').classList.remove('hidden');

    renderNoticeAndChecklist();
    populateCalculatorDefaults();
    refreshAllViews();
    switchTab('tab-sales');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    // Dispatch encrypted login audit log asynchronously
    dispatchLoginAuditBeacon(profileData, roleTag, visitorLabel);
  }

  function lockAndReturnToGate() {
    STATE.unlockedProfile = null;
    STATE.unlockedRole = null;
    STATE.decryptedAuditLogs = [];
    $('workspaceScreen').classList.add('hidden');
    $('gateScreen').classList.remove('hidden');
  }

  /* ========================================================================
     5. EVENT WIRING & INITIALIZATION
     ======================================================================== */
  async function initPortal() {
    try {
      const res = await fetch('./vaults.json', { cache: 'no-store' });
      if (!res.ok) throw new Error(`볼트 파일 로드 실패 (HTTP ${res.status})`);
      STATE.vaultsDoc = await res.json();
      renderProfileGate();
    } catch (e) {
      $('vaultBuildMeta').textContent = `오류: ${e.message}`;
    }

    $('closeModalBtn').addEventListener('click', closePinModal);
    $('pinModalBackdrop').addEventListener('click', (e) => {
      if (e.target === $('pinModalBackdrop')) closePinModal();
    });

    $('togglePinVisBtn').addEventListener('click', () => {
      const inp = $('profilePinInput');
      const toText = inp.type === 'password';
      inp.type = toText ? 'text' : 'password';
      $('togglePinVisBtn').textContent = toText ? '숨김' : '보기';
    });

    $('pinUnlockForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const now = Date.now();
      if (STATE.lockedUntilMs > now) {
        const sec = Math.ceil((STATE.lockedUntilMs - now) / 1000);
        $('pinErrorBox').textContent = `비밀번호 연속 오류 보호 중입니다. ${sec}초 후 다시 시도해 주세요.`;
        return;
      }

      const meta = STATE.selectedProfileMeta;
      if (!meta || !STATE.vaultsDoc || !STATE.vaultsDoc.vaults[meta.id]) return;

      const pin = $('profilePinInput').value.trim();
      const nick = $('visitorLabelInput').value.trim();
      if (!pin) return;

      const btn = $('unlockSubmitBtn');
      btn.disabled = true;
      btn.textContent = '🔐 암호화 키 검증 및 복호화 중...';
      $('pinErrorBox').textContent = '';

      try {
        const res = await tryUnlockVaultWithPin(STATE.vaultsDoc.vaults[meta.id], pin);
        if (!res.ok) {
          STATE.failedPinCount += 1;
          if (STATE.failedPinCount >= 5) {
            STATE.lockedUntilMs = Date.now() + 30000;
            STATE.failedPinCount = 0;
            $('pinErrorBox').textContent = '비밀번호 5회 불일치로 30초간 잠금되었습니다.';
          } else {
            $('pinErrorBox').textContent = `비밀번호가 일치하지 않습니다. (남은 시도 ${5 - STATE.failedPinCount}회)`;
          }
          return;
        }
        STATE.failedPinCount = 0;
        if (nick) {
          try {
            localStorage.setItem(`re_family_nick_${meta.id}`, nick);
          } catch (err) {}
        }
        enterUnlockedWorkspace(res.profileData, res.role, nick);
      } catch (err) {
        $('pinErrorBox').textContent = err.message || '복호화 중 오류가 발생했습니다.';
      } finally {
        btn.disabled = false;
        btn.textContent = '🔓 암호화 해제 및 입장하기';
      }
    });

    $('switchProfileBtn').addEventListener('click', lockAndReturnToGate);
    $('jumpCalcBtn').addEventListener('click', () => {
      switchTab('tab-calc');
      $('tab-calc').scrollIntoView({ behavior: 'smooth' });
    });
    $('editBudgetInCalcBtn').addEventListener('click', () => {
      switchTab('tab-calc');
      $('tab-calc').scrollIntoView({ behavior: 'smooth' });
    });

    $('toggleNoticeBodyBtn').addEventListener('click', () => {
      $('noticeBodyWrap').classList.toggle('hidden');
    });

    $('resetRegionOrderBtn').addEventListener('click', () => {
      if (!STATE.unlockedProfile) return;
      STATE.regionOrder = (STATE.unlockedProfile.defaultRegionOrder || []).slice();
      STATE.disabledRegions.clear();
      if (typeof STATE.unlockedProfile.enabledRegionCountDefault === 'number') {
        STATE.regionOrder.slice(STATE.unlockedProfile.enabledRegionCountDefault).forEach((k) => STATE.disabledRegions.add(k));
      }
      saveProfilePrefs();
      refreshAllViews();
    });

    // Main Tabs
    document.querySelectorAll('#mainTabsNav .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    // Sub filters
    document.querySelectorAll('#subsFilterBar .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.subFilter = btn.getAttribute('data-subflt');
        document.querySelectorAll('#subsFilterBar .chip-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderSubscriptionsTab();
      });
    });

    // Rental filters
    document.querySelectorAll('#rentalsFilterBar .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.rentFilter = btn.getAttribute('data-rentflt');
        document.querySelectorAll('#rentalsFilterBar .chip-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderRentalsTab();
      });
    });

    // Sales filters
    $('onlyAffordableCheck').addEventListener('change', () => renderSalesTab());
    $('onlyDidimdolCheck').addEventListener('change', () => renderSalesTab());
    $('saleSortSelect').addEventListener('change', () => renderSalesTab());

    // Calculator live input listeners
    [
      'calcDealMode',
      'calcRegionKey',
      'calcPriceManwon',
      'calcExclusiveM2',
      'calcOwnCashManwon',
      'calcAnnualIncomeManwon',
      'calcExistingDebtManwon',
      'calcLoanProduct',
      'calcBankRatePct',
      'calcCustomLoanOverride',
      'didimdolSubPrefSelect',
      'didimdolExtraChildren',
      'didimdolEContractCheck',
      'didimdolNewBuildCheck',
      'calcLoanTermYears',
      'calcRepayMethod',
      'calcTaxMode'
    ].forEach((id) => {
      const el = $(id);
      if (el) {
        el.addEventListener('input', renderCalculatorResults);
        el.addEventListener('change', renderCalculatorResults);
      }
    });

    $('addCustomExpenseBtn').addEventListener('click', () => {
      const name = $('newExpenseNameInput').value.trim();
      const val = Number($('newExpenseValInput').value) || 0;
      if (!name) return;
      STATE.customExpenses.push({ name: name.slice(0, 36), val: Math.max(0, val) });
      $('newExpenseNameInput').value = '';
      $('newExpenseValInput').value = '';
      saveProfilePrefs();
      renderMonthlyExpenseInputs(readBaseMonthlyFieldValues());
      renderCalculatorResults();
    });

    // Admin Audit Log actions
    $('refreshAuditLogsBtn').addEventListener('click', loadAndDecryptAdminAuditLogs);
    $('exportAuditCsvBtn').addEventListener('click', () => {
      const rows = [
        ['접속시각(KST)', '프로필섹션', '접속자표시명', '인증구분', '기기브라우저', '접속IP', '위치', '동작경로']
      ];
      for (const lg of STATE.decryptedAuditLogs) {
        rows.push([
          new Date(lg.loginAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }),
          lg.profileName,
          lg.visitorName,
          lg.authRole,
          lg.device,
          lg.ip,
          lg.location || '',
          lg.hostMode
        ]);
      }
      const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `가족부동산포털_접속로그_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
    });
  }

  document.addEventListener('DOMContentLoaded', initPortal);
})();
