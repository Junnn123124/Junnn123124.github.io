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
    condState: null,
    activeScenarioId: '',
    customExpenses: [],
    compareList: [],
    compareTrayCollapsed: false,
    activeTab: 'tab-sales',
    saleRegFilter: 'ALL',
    subFilter: 'ALL',
    rentFilter: 'ALL',
    failedPinCount: 0,
    lockedUntilMs: 0,
    decryptedAuditLogs: [],
    floatingCalc: {
      viewState: 'folded', // 'folded' | 'expanded' | 'closed'
      mode: 'SUBSCRIPTION', // 'SUBSCRIPTION' | 'SALE' | 'RENTAL'
      activeCardId: '',
      itemTitle: '',
      itemSub: '',
      regionKey: 'dongtan',
      regulatedOverride: null,
      exclusiveM2: 84,
      priceConfirmed: true,
      priceSourceNote: '',
      officialUrl: '',
      priceTypes: [],
      selectedTypeIdx: 0,
      livingMonthlyOverride: null,
      rentalTypes: [],
      rentDepositManwon: 5000,
      rentOwnCashManwon: 5000,
      rentMonthlyManwon: 15,
      rentLoanRatePct: 2.5,
      rentLivingManwon: 22,
      customPos: null
    }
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

  function safeHttpUrl(rawUrl) {
    const s = String(rawUrl ?? '').trim();
    if (!s) return '#';
    try {
      const u = new URL(s, window.location.origin);
      if (u.protocol === 'https:' || u.protocol === 'http:') {
        return u.href;
      }
    } catch (e) {}
    return '#';
  }

  const PIN_GUARD_STORAGE_KEY = 're_family_pin_guard_v1';
  function readPersistentPinGuard() {
    try {
      const raw = localStorage.getItem(PIN_GUARD_STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        return {
          failedCount: Math.max(0, Number(p.failedCount) || 0),
          streakLevel: Math.max(0, Number(p.streakLevel) || 0),
          lockedUntilMs: Math.max(0, Number(p.lockedUntilMs) || 0)
        };
      }
    } catch (e) {}
    return { failedCount: 0, streakLevel: 0, lockedUntilMs: 0 };
  }

  function writePersistentPinGuard(guardObj) {
    try {
      localStorage.setItem(PIN_GUARD_STORAGE_KEY, JSON.stringify(guardObj));
    } catch (e) {}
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
    return `re_family_v2_${pid}_${suffix}`;
  }

  function getDefaultConditionsForProfile(pid) {
    if (pid === 'family1') {
      return {
        annualIncomeManwon: 7800,
        earnerType: 'UNKNOWN', // DUAL_UNDER_130M | SINGLE | UNKNOWN
        leaseDepositReturnManwon: 7000,
        savingsCashManwon: 10000,
        leaseLoanPayoffManwon: 0,
        otherAnnualDebtManwon: 0,
        netAssetStatus: 'UNKNOWN', // UNDER_511M | OVER_511M | UNKNOWN
        subAccountSpec: 'UNKNOWN', // Y2_DEP250 | Y2_DEP1000 | Y1_DEP250 | UNDER_DEP250 | UNKNOWN
        firstTimeStatus: 'UNKNOWN', // FIRST_TIME | PRIOR_HISTORY | UNKNOWN
        babyBirthYm: '2026-04',
        incheonResidency: 'OVER_2Y' // OVER_2Y | UNDER_2Y
      };
    }
    if (pid === 'family2') {
      return {
        seoulSharePubPrice: 'UNKNOWN', // UNKNOWN | UNDER_100M | 100M_TO_160M | OVER_160M
        seoulShareArea: 'UNKNOWN', // UNKNOWN | UNDER_60 | OVER_60
        seoulShareZone: 'UNKNOWN', // UNKNOWN | NON_REDEV | REDEV_ZONE
        seoulShareOrigin: 'UNKNOWN', // UNKNOWN | PURCHASE_GIFT | INHERITANCE
        seoulSharePlan: 'DISPOSE_6M', // DISPOSE_6M | SELL_FIRST | KEEP
        seoulShareNetCashManwon: 5000,
        ggVillaPubPrice: 'UNDER_100M', // UNDER_100M | 100M_TO_160M | UNKNOWN
        ggVillaArea: 'UNDER_60', // UNDER_60 | OVER_60 | UNKNOWN
        ggVillaZone: 'UNKNOWN', // UNKNOWN | NON_REDEV | REDEV_ZONE
        ggVillaPlan: 'SELL_FIRST', // SELL_FIRST | DISPOSE_6M | KEEP
        ggVillaNetCashManwon: 7000,
        smallLandType: 'UNKNOWN', // UNKNOWN | ATTACHED_TO_VILLA | SEPARATE_NON_HOUSE
        baseAvailCashManwon: 20000,
        cashSourceType: 'UNKNOWN', // UNKNOWN | PERSONAL | CORP_MIXED
        subBankbookStatus: 'UNKNOWN', // UNKNOWN | NONE | RANK1_READY | NEW_OPEN_RANK2
        annualIncomeManwon: 7500,
        existingAnnualDebtManwon: 0
      };
    }
    return {
      moveInStatus: 'SCHEDULED_2027_01_15',
      ownCashManwon: 15000,
      annualIncomeManwon: 4800,
      subAccountReady: 'READY_1ST'
    };
  }

  function saveProfilePrefs() {
    if (!STATE.unlockedProfile) return;
    try {
      localStorage.setItem(
        storageKey('prefs'),
        JSON.stringify({
          regionOrder: STATE.regionOrder,
          disabledRegions: Array.from(STATE.disabledRegions),
          condState: STATE.condState,
          customExpenses: STATE.customExpenses,
          compareList: STATE.compareList.slice(0, 25),
          compareTrayCollapsed: Boolean(STATE.compareTrayCollapsed)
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
    let condState = getDefaultConditionsForProfile(profile.profileId);
    let customExpenses = [];
    let compareList = [];
    let compareTrayCollapsed = false;

    try {
      const raw = localStorage.getItem(`re_family_v2_${profile.profileId}_prefs`);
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
        if (parsed.condState && typeof parsed.condState === 'object' && !Array.isArray(parsed.condState)) {
          for (const allowedKey of Object.keys(condState)) {
            if (Object.prototype.hasOwnProperty.call(parsed.condState, allowedKey)) {
              const incoming = parsed.condState[allowedKey];
              if (typeof incoming === 'number' || typeof incoming === 'string' || typeof incoming === 'boolean') {
                condState[allowedKey] = incoming;
              }
            }
          }
        }
        if (Array.isArray(parsed.customExpenses)) {
          customExpenses = parsed.customExpenses.slice(0, 12);
        }
        if (Array.isArray(parsed.compareList)) {
          compareList = parsed.compareList.filter((x) => x && x.cmpKey && x.title).slice(0, 25);
        }
        if (typeof parsed.compareTrayCollapsed === 'boolean') {
          compareTrayCollapsed = parsed.compareTrayCollapsed;
        }
      }
    } catch (e) {}

    STATE.regionOrder = order;
    STATE.disabledRegions = disabled;
    STATE.condState = condState;
    STATE.customExpenses = customExpenses;
    STATE.compareList = compareList;
    STATE.compareTrayCollapsed = compareTrayCollapsed;
  }

  /* ========================================================================
     1. WEBCRYPTO PBKDF2-SHA256 (210,000) + AES-256-GCM VAULT UNLOCK & REWRAP
     ======================================================================== */
  function getEffectiveVaultObject(profileId) {
    try {
      const localOverride = localStorage.getItem(`re_family_vault_override_v1_${profileId}`);
      if (localOverride) {
        const parsed = JSON.parse(localOverride);
        const serverBuiltMs = Date.parse((STATE.vaultsDoc && STATE.vaultsDoc.builtAt) || '') || 0;
        const localBuiltMs = Date.parse(parsed.overriddenAt || '') || 0;
        if (parsed.vault && localBuiltMs > serverBuiltMs) {
          return parsed.vault;
        }
      }
    } catch (e) {}
    return STATE.vaultsDoc && STATE.vaultsDoc.vaults ? STATE.vaultsDoc.vaults[profileId] : null;
  }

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
        const rolePart = dec.decode(unwrappedBytes.slice(33));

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
      } catch (e) {}
    }
    return { ok: false };
  }

  async function browserReencryptVaultWithNewPin(profileDataObj, newPin, roleTag) {
    const enc = new TextEncoder();
    const contentKeyRaw = window.crypto.getRandomValues(new Uint8Array(32));
    const payloadIv = window.crypto.getRandomValues(new Uint8Array(12));
    const contentKey = await window.crypto.subtle.importKey('raw', contentKeyRaw, { name: 'AES-GCM', length: 256 }, false, [
      'encrypt'
    ]);
    const payloadCt = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: payloadIv },
      contentKey,
      enc.encode(JSON.stringify(profileDataObj))
    );

    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const wrapIv = window.crypto.getRandomValues(new Uint8Array(12));
    const baseKey = await window.crypto.subtle.importKey('raw', enc.encode(newPin), 'PBKDF2', false, ['deriveKey']);
    const kek = await window.crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );
    const roleBytes = enc.encode('|' + roleTag);
    const slotPlain = new Uint8Array(32 + roleBytes.length);
    slotPlain.set(contentKeyRaw, 0);
    slotPlain.set(roleBytes, 32);
    const wrapped = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv: wrapIv }, kek, slotPlain);

    return {
      alg: 'PBKDF2-SHA256-600000+AES-256-GCM',
      keySlots: [
        {
          saltB64: bytesToB64(salt),
          ivB64: bytesToB64(wrapIv),
          wrappedB64: bytesToB64(new Uint8Array(wrapped)),
          iterations: 600000
        }
      ],
      payloadIvB64: bytesToB64(payloadIv),
      payloadCtB64: bytesToB64(new Uint8Array(payloadCt))
    };
  }

  /* ========================================================================
     2. 24/7 HYBRID RSA-2048 AUDIT LOGGER + OWNER-ONLY PRIVATE NTFY PUSH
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
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 2400);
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

  function resolveServerApiUrl(pathSuffix) {
    const isSameOriginServer = !/github\.io$/i.test(window.location.hostname);
    if (isSameOriginServer) return pathSuffix;
    const ac = STATE.unlockedProfile && STATE.unlockedProfile.auditConfig;
    if (ac && ac.liveTunnelHint) return `${ac.liveTunnelHint}${pathSuffix}`;
    return null;
  }

  async function dispatchLoginAuditBeacon(profile, roleTag, visitorName) {
    if (!profile || !profile.auditConfig) return;
    const ac = profile.auditConfig;
    const net = await probeClientNetworkInfo();
    const isSameOriginServer = !/github\.io$/i.test(window.location.hostname);

    const baseEvent = {
      eventId: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      loginAt: new Date().toISOString(),
      profileId: profile.profileId,
      auditGrant: ac.auditGrant || '',
      profileName:
        profile.profileId === 'family1'
          ? 'jjs (인천 신생아·신혼)'
          : profile.profileId === 'family2'
          ? 'so, ih (경기 실거주·매매)'
          : 'jjh (관리자)',
      visitorName: visitorName || (roleTag.includes('MASTER') ? 'jjh(마스터점검)' : '가족 구성원'),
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

    let serverRelayedNtfy = false;
    const apiAuditUrl = resolveServerApiUrl('/api/family/audit');

    if (apiAuditUrl) {
      try {
        const envForServer = await encryptAuditRecordRsaHybrid(
          Object.assign({}, baseEvent, { pushedDirectNtfy: false }),
          ac.rsaPublicKeySpkiB64
        );
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 2600);
        const sr = await fetch(apiAuditUrl, {
          method: 'POST',
          mode: 'cors',
          signal: ctrl.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ envelope: envForServer })
        });
        clearTimeout(tid);
        if (sr.ok) {
          serverRelayedNtfy = true;
          const pill = $('connStatusPill');
          if (pill) pill.textContent = '⚡ 고정링크 + 실시간 서버 연동됨';
        }
      } catch (e) {}
    }

    // Only Admin vault carries ownerAlertTopic; family1/family2 vaults never expose owner's private NTFY topic!
    let pushedOwnerDirect = false;
    if (!serverRelayedNtfy && ac.isAdmin && ac.ownerAlertTopic) {
      try {
        const kstStr = new Date(baseEvent.loginAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
        const nr = await fetch('https://ntfy.sh/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({
            topic: ac.ownerAlertTopic,
            title: `🔑 [관리자 로그인 · PC꺼짐모드] ${baseEvent.profileName}`,
            message: [
              `• 접속자: ${baseEvent.visitorName} (${baseEvent.authRole})`,
              `• 접속시각: ${kstStr}`,
              `• 접속기기: ${baseEvent.device}`,
              `• 네트워크: ${baseEvent.ip} (${baseEvent.location || '확인됨'})`
            ].join('\n'),
            priority: 4,
            tags: ['key', 'house']
          })
        });
        pushedOwnerDirect = nr.ok;
      } catch (e) {}
    }

    // Always write RSA-OAEP-2048 encrypted audit record to 24/7 Cloud Audit Queue (unreadable without RSA-2048 private key)
    if (ac.auditTopic) {
      try {
        const cloudEnv = await encryptAuditRecordRsaHybrid(
          Object.assign({}, baseEvent, { pushedDirectNtfy: Boolean(serverRelayedNtfy || pushedOwnerDirect) }),
          ac.rsaPublicKeySpkiB64
        );
        fetch(`https://ntfy.sh/${encodeURIComponent(ac.auditTopic)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            Title: 'RE-Family-Audit-Encrypted',
            Cache: 'yes'
          },
          body: JSON.stringify(cloudEnv)
        }).catch(() => {});
      } catch (e) {}
    }
  }

  async function loadAndDecryptAdminAuditLogs() {
    const p = STATE.unlockedProfile;
    if (!p || !p.auditConfig || !p.auditConfig.isAdmin || !p.auditConfig.rsaPrivateKeyPkcs8B64) return;
    const ac = p.auditConfig;

    // Populate Admin NTFY Controls
    if ($('adminNtfyTopicInput')) {
      $('adminNtfyTopicInput').value = ac.ownerPrivateNtfyTopic || ac.ownerAlertTopic || '';
      $('adminNtfyEnableCheck').checked = ac.ownerNtfyLoginPushEnabled !== false;
    }

    const tbody = $('auditLogsTbody');
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:var(--text-muted);">클라우드 및 서버 감사 로그를 RSA-2048 개인키로 복호화 중...</td></tr>';
    }

    const byId = new Map();
    if (Array.isArray(ac.archivedLogs)) {
      for (const item of ac.archivedLogs) {
        if (item && item.eventId && item.loginAt) byId.set(item.eventId, item);
      }
    }

    const isSameOriginServer = !/github\.io$/i.test(window.location.hostname);
    if (isSameOriginServer) {
      try {
        const lr = await fetch('/api/family/logs', { cache: 'no-store' });
        if (lr.ok) {
          const lj = await lr.json();
          if (lj && Array.isArray(lj.logs)) {
            for (const item of lj.logs) {
              if (item && item.eventId && item.loginAt) byId.set(item.eventId, item);
            }
          }
        }
      } catch (e) {}
    }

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
                if (dec && dec.eventId && dec.loginAt && dec.kind !== 'PIN_CHANGE_SYNC') {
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
      <div class="kpi-box"><div class="kpi-label">jjs 섹션 접속</div><div class="kpi-val accent-num">${fam1Cnt}회</div><div class="kpi-sub">인천 신생아·신혼</div></div>
      <div class="kpi-box"><div class="kpi-label">so, ih 섹션 접속</div><div class="kpi-val accent-num">${fam2Cnt}회</div><div class="kpi-sub">경기 중년부부</div></div>
      <div class="kpi-box"><div class="kpi-label">jjh 접속 / 최근시각</div><div class="kpi-val">${ownerCnt}회</div><div class="kpi-sub">${esc(latestStr)}</div></div>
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
     3. LIVE INTERACTIVE FAMILY CONDITION ENGINE & 3-WAY LEGAL EVALUATION
     ======================================================================== */
  function evaluateFamily1Conditions(c) {
    const netOwnCash = Math.max(
      0,
      (Number(c.leaseDepositReturnManwon) || 0) +
        (Number(c.savingsCashManwon) || 0) -
        (Number(c.leaseLoanPayoffManwon) || 0)
    );
    const inc = Number(c.annualIncomeManwon) || 0;

    // Birth month check (24 months window & 2025+ Incheon 1.0 check)
    let monthsOld = null;
    let birthYear = null;
    if (/^\d{4}-\d{2}$/.test(String(c.babyBirthYm || ''))) {
      const [y, m] = c.babyBirthYm.split('-').map(Number);
      birthYear = y;
      const now = new Date();
      monthsOld = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m);
    }
    const within2YearsNewborn = monthsOld === null ? true : monthsOld <= 24;
    const after2025Birth = birthYear === null ? null : birthYear >= 2025;

    // 1) LOAN LEGAL EVALUATION
    let loanStatus = 'status-ok';
    let loanVerdict = '';
    let loanSummary = '';
    let recLoanProduct = 'NEWBORN_DIDIMDOL';

    const incomeCapManwon = c.earnerType === 'DUAL_UNDER_130M' ? 20000 : 13000;
    const assetOver = c.netAssetStatus === 'OVER_511M';
    const incomeOver = inc > 0 && inc > incomeCapManwon;

    if (!within2YearsNewborn || assetOver || incomeOver) {
      recLoanProduct = c.firstTimeStatus === 'FIRST_TIME' ? 'BANK_FIRST_TIME' : 'BANK_MORTGAGE';
      loanStatus = 'status-warn';
      const reasons = [];
      if (!within2YearsNewborn) reasons.push('출생 후 24개월 경과');
      if (assetOver) reasons.push('순자산 5.11억 원 초과');
      if (incomeOver) reasons.push(`연소득 ${formatManwon(inc)} > 기준상한 ${formatManwon(incomeCapManwon)}`);
      loanVerdict = `신생아 특례 디딤돌 요건 초과 (${reasons.join(' · ')}) → 시중은행 주담대 전환`;
      loanSummary = `디딤돌 대신 시중은행 주담대(${c.firstTimeStatus === 'FIRST_TIME' ? '생애최초 LTV 70%' : '비규제 LTV 70% / 규제 LTV 40%'}, 스트레스 DSR 3단계 +3.0%p)를 적용해 매수 가능 물건지를 계산합니다.`;
    } else {
      const unknowns = [];
      if (inc <= 0) unknowns.push('연소득');
      if (c.earnerType === 'UNKNOWN' && inc > 13000) unknowns.push('맞벌이 여부');
      if (c.netAssetStatus === 'UNKNOWN') unknowns.push('순자산 5.11억 이하 여부');
      loanStatus = unknowns.length > 0 ? 'status-warn' : 'status-ok';
      loanVerdict =
        unknowns.length > 0
          ? `신생아 특례 디딤돌 유력 (확인 필요: ${unknowns.join(', ')})`
          : '🟢 신생아 특례 디딤돌 적격 (9억·85㎡↓ 최대 4억 · LTV 70%)';
      loanSummary = `순수 가용 자기자본 ${formatManwon(netOwnCash)} + 신생아 디딤돌(최대 4억, 연 1.80%~4.50% 구간금리) 조합이 가능합니다.${unknowns.length > 0 ? ` 단, 현재 [${unknowns.join(', ')}] 항목이 '모름/미입력' 상태이므로 서류 확인 전까지 확정 단정하지 않습니다.` : ''}`;
    }

    // 2) SUBSCRIPTION LEGAL EVALUATION
    let subStatus = 'status-ok';
    let subVerdict = '';
    let subSummary = '';
    if (c.subAccountSpec === 'UNDER_DEP250') {
      subStatus = 'status-warn';
      subVerdict = '⚠️ 민영 추첨제 예치금 부족 (공고일 전 250만 원 채우면 해금 / 무순위 줍줍은 즉시 가능)';
      subSummary =
        '민영주택 청약은 입주자모집공고일 당일까지 인천 거주 기준 최소 250만 원(85㎡ 이하)이 통장에 예치되어야 1순위가 됩니다. 반면 무순위 사후접수(줍줍)는 통장 예치금과 무관하게 지금 즉시 추첨 가능합니다!';
    } else if (c.subAccountSpec === 'UNKNOWN') {
      subStatus = 'status-warn';
      subVerdict = '🟡 무주택·신생아 자격 충족 (통장 가입기간·예치금 확인 필요)';
      subSummary =
        'LH/행복주택 거주로 무주택세대구성원 자격은 100% 충족하여 무순위 사후접수(계양 카이브 유보라·청라 아크원 푸르지오)는 즉시 지원 가능하며, 본청약(신생아특공·민영 추첨제)은 청약홈에서 통장 예치금(인천 거주 85㎡ 이하 250만 원 이상 여부)만 확인하면 확정됩니다.';
    } else {
      const areaNote = c.subAccountSpec === 'Y2_DEP1000' ? '전 면적(중대형 추첨 포함)' : '전용 85㎡ 이하';
      subVerdict = `🟢 신생아·신혼 특공${c.firstTimeStatus === 'FIRST_TIME' ? ' + 생애최초 특공' : ''} + 민영 추첨제(${areaNote}) + 무순위 줍줍 전면 가능!`;
      subSummary = `${c.incheonResidency === 'OVER_2Y' ? '인천 2년+ 당해 1순위 우선공급 및 ' : ''}수도권 전 지역(하남·서울·성남·광명·김포) ${areaNote} 민영 추첨제·특공 지원 요건을 충족합니다.`;
    }

    // 3) TAX & SUBSIDY LEGAL EVALUATION
    const taxStatus = 'status-ok';
    const taxVerdict = within2YearsNewborn
      ? '🟢 출산·양육 취득세 최대 500만 원 감면 + 인천 6억↓ 1.0 이자지원 연계'
      : '🟢 생애최초/일반 취득세 적용';
    const taxSummary = `12억 이하 1주택 매수 시 「지방세특례제한법」 제36조의5에 따라 산출 취득세 최대 500만 원 공제가 적용됩니다. ${
      after2025Birth === true && (inc <= 13000 || inc === 0)
        ? '또한 2025년 이후 출생아 조건에 해당하여 인천시 6억 이하·85㎡ 이하 매수 시 [인천 i+ 1.0 대출 이자지원] 중복 신청이 가능합니다.'
        : after2025Birth === null
        ? '(신생아 출생연월이 2025년 이후인지 확인되면 인천시 1.0 이자지원 중복 여부도 확정됩니다.)'
        : ''
    }`;

    return {
      netOwnCashManwon: netOwnCash,
      annualIncomeManwon: inc,
      existingDebtManwon: Number(c.otherAnnualDebtManwon) || 0,
      recLoanProduct,
      recTaxMode: within2YearsNewborn ? 'NEWBORN_CHILDBIRTH' : c.firstTimeStatus === 'FIRST_TIME' ? 'FIRST_TIME' : 'BASIC_1HOME',
      cards: [
        {
          domain: '① 은행·기금 대출 법적 판단 (주택도시기금 / 금융위 감독규정)',
          status: loanStatus,
          verdict: loanVerdict,
          summary: loanSummary,
          basisHtml: `
            <ul>
              <li><b>신생아 특례 디딤돌 근거:</b> 국토교통부 주택도시기금 구입자금 규정 — 대출접수일 기준 2년 내 출산(2023.1.1 이후 출생), 무주택 세대주, 대상주택 <b>9억 원 이하 · 전용 85㎡ 이하</b>, 순자산 <b>5.11억 원 이하</b>, 소득 외벌이 1.3억(맞벌이 각 1.3억 이하 조건 합산 2.0억) 이하 시 <b>수도권 LTV 70% · 최대한도 4억 원</b>(2025.6.27 대책 이후 조정 한도).</li>
              <li><b>기존 임대보증금 정산 근거:</b> 현재 LH/행복주택 퇴거 시 반환보증금(${formatManwon(c.leaseDepositReturnManwon)})에서 기존 보증금대출 상환액(${formatManwon(c.leaseLoanPayoffManwon)})을 뺀 순회수금에 보유 예금(${formatManwon(c.savingsCashManwon)})을 더한 <b>${formatManwon(netOwnCash)}</b>을 실제 자기자본으로 반영했습니다.</li>
            </ul>
          `
        },
        {
          domain: '② 아파트 청약 법적 판단 (주택공급에 관한 규칙)',
          status: subStatus,
          verdict: subVerdict,
          summary: subSummary,
          basisHtml: `
            <ul>
              <li><b>임대주택 거주 무주택 근거:</b> 「주택공급에 관한 규칙」 제2조제4호 및 제53조 — LH 매입/국민임대·행복주택 임차인은 주택 소유자가 아니므로 완벽한 <b>무주택세대구성원</b>입니다.</li>
              <li><b>민영 추첨제 예치금 거주지 기준 원칙:</b> 「주택공급에 관한 규칙」 제9조제3항 및 [별표 2] — 청약통장 예치기준금액은 분양 아파트가 있는 지역(서울 300만 등)이 아니라 <b>모집공고일 현재 청약자의 주민등록 거주지(인천광역시: 전용 85㎡ 이하 250만 원, 102㎡ 이하 400만 원, 135㎡ 이하 700만 원, 전면적 1,000만 원)</b>로 판정합니다!</li>
              <li><b>신생아 특공·우선공급 근거:</b> 동 규칙 제35조·제40조·제41조·제43조 — 모집공고일 현재 2세 미만 자녀가 있으면 공공분양 뉴:홈 신생아 특공 및 민영 신혼·생애최초 특공 내 신생아 우선공급/추첨(30%) + 일반공급 추첨제에 중복·단계별 도전이 가능합니다.</li>
            </ul>
          `
        },
        {
          domain: '③ 세법(취득세) · 지자체 이자지원 판단 (지방세특례제한법)',
          status: taxStatus,
          verdict: taxVerdict,
          summary: taxSummary,
          basisHtml: `
            <ul>
              <li><b>출산·양육 취득세 감면 근거:</b> 「지방세특례제한법」 제36조의5 (2028.12.31까지 시행) — 출산일 후 5년 이내 취득가액 12억 원 이하 1가구 1주택 취득 시 산출 취득세 <b>500만 원 이하 전액 면제, 500만 원 초과 시 500만 원 공제</b> (생애최초 제36조의3의 200만 원 공제와 중복은 불가하므로 더 큰 500만 원 감면 적용).</li>
              <li><b>인천시 아이(i)+ 집드림 1.0 대출 근거:</b> 인천광역시 공식 공고 기준 — 2025년 이후 출생 자녀 가구가 인천시 내 전용 85㎡ 이하·실거래가 6억 원 이하 주택 매수 시 부부합산 소득 1.3억 이하 요건 하에 정부 신생아 특례 디딤돌과 <b>중복 연계</b>하여 대출잔액 3억 한도 내 이자 지원(연 최대 300만 원, 5년).</li>
            </ul>
          `
        }
      ],
      scenarios: [
        {
          id: 'F1_SCEN_DIDIMDOL',
          badge: '매매 1순위 추천',
          title: '상황 1: 신생아 특례 디딤돌(최대 4억) 활용 실거주 아파트 매매',
          desc: `내 가용자본(${formatManwon(netOwnCash)}) + 저금리 디딤돌(LTV 70%, 최대 4억) + 취득세 500만 감면으로 매수 가능한 9억·85㎡ 이하 실매물을 희망순위대로 검색합니다.`,
          actionTab: 'tab-sales',
          loanProduct: 'NEWBORN_DIDIMDOL',
          onlyAffordable: true,
          onlyDidimdol: true
        },
        {
          id: 'F1_SCEN_BANK',
          badge: '매매 대안 비교',
          title: '상황 2: 시중은행 주담대(생애최초/일반 LTV 70%) 활용 아파트 매매',
          desc: '소득·순자산 기준 초과 시 또는 9억/85㎡ 초과 아파트까지 넓혀 볼 때 시중은행 주담대(스트레스 DSR 3단계 반영) 기준으로 검색합니다.',
          actionTab: 'tab-sales',
          loanProduct: c.firstTimeStatus === 'FIRST_TIME' ? 'BANK_FIRST_TIME' : 'BANK_MORTGAGE',
          onlyAffordable: true,
          onlyDidimdol: false
        },
        {
          id: 'F1_SCEN_LOTTERY',
          badge: '청약 추첨·줍줍',
          title: '상황 3: 신생아·신혼 특공 + 민영 추첨제 + 무순위 줍줍(계양·청라 등)',
          desc: '현재 내 통장·거주지 조건으로 바로 넣을 수 있는 본청약 추첨·특공 공고와 통장 차감 없는 무순위 사후접수 공고를 확인합니다.',
          actionTab: 'tab-subs',
          subFilter: 'ELIGIBLE'
        },
        {
          id: 'F1_SCEN_RENTAL',
          badge: '주거비 최소화',
          title: '상황 4: 신생아 1순위 매입임대 · 행복주택 넓은 평형 전환 · 천원주택',
          desc: '목돈을 아끼면서 넓은 평형으로 갈아탈 수 있는 LH 신생아 매입임대(12/16 마감 등), SH 미리내집, 인천 천원주택 공고를 확인합니다.',
          actionTab: 'tab-rentals',
          rentFilter: 'NEWBORN'
        }
      ]
    };
  }

  function evaluateFamily2Conditions(c) {
    // 1. Effective cash based on selected pre-sale disposal actions
    let netOwnCash = Number(c.baseAvailCashManwon) || 20000;
    if (c.seoulSharePlan === 'SELL_FIRST') netOwnCash += Number(c.seoulShareNetCashManwon) || 0;
    if (c.ggVillaPlan === 'SELL_FIRST') netOwnCash += Number(c.ggVillaNetCashManwon) || 0;

    // 2. Count homes BEFORE purchase & AFTER 6-month disposal commitment for BANK LOAN rules
    const seoulKeptAtBuy = c.seoulSharePlan !== 'SELL_FIRST';
    const ggKeptAtBuy = c.ggVillaPlan !== 'SELL_FIRST';
    const homesAtBuyForBank = (seoulKeptAtBuy ? 1 : 0) + (ggKeptAtBuy ? 1 : 0);

    const seoulRemainAfter6m = c.seoulSharePlan === 'KEEP';
    const ggRemainAfter6m = c.ggVillaPlan === 'KEEP';
    const homesAfter6mForBank = (seoulRemainAfter6m ? 1 : 0) + (ggRemainAfter6m ? 1 : 0);

    // BANK LOAN VERDICT (6.27 & 10.15 Rules — completely independent from Subscription & Tax small-home exemptions!)
    let loanAllowed = false;
    let loanStatus = 'status-danger';
    let loanVerdict = '';
    let loanSummary = '';
    let recLoanProduct = 'FAM2_KEEP_NO_LOAN';

    if (homesAtBuyForBank >= 2) {
      loanAllowed = false;
      recLoanProduct = 'FAM2_KEEP_NO_LOAN';
      loanStatus = 'status-danger';
      loanVerdict = '🔴 [은행 대출 불가 · LTV 0%] 매수 시점 등기상 2주택(서울 지분 + 경기 빌라) 보유 상태';
      loanSummary =
        '은행 주담대 심사(2025.6.27 대책)에서는 청약법의 소형·저가 특례나 세법의 1억 이하 제외가 적용되지 않고 등기상 지분도 1주택으로 봅니다! 대출이 반드시 필요하므로 두 건 중 최소 1건을 [매수 전 선매각]하고 나머지 1건을 [6개월 내 처분조건]으로 바꾸셔야 주담대(규제 40% / 비규제 70%)가 열립니다.';
    } else if (homesAtBuyForBank === 1 && homesAfter6mForBank === 0) {
      loanAllowed = true;
      recLoanProduct = 'FAM2_DISPOSAL_BANK';
      loanStatus = 'status-ok';
      loanVerdict = '🟢 [처분조건부 1주택 주담대 해금!] 규제 LTV 40% · 비규제 LTV 70% 대출 가능';
      loanSummary = `1건을 선매각하여 1주택 상태에서 매수하고 남은 1건을 6개월 내 처분 약정하므로 수도권 주담대가 정상 승인됩니다! 합산 가용자기자본 ${formatManwon(netOwnCash)} + 은행 대출 레버리지로 실거주 아파트 매수가 가능합니다.`;
    } else if (homesAtBuyForBank === 0) {
      loanAllowed = true;
      recLoanProduct = 'BANK_MORTGAGE';
      loanStatus = 'status-ok';
      loanVerdict = '🟢 [완전 무주택 주담대 해금!] 규제 LTV 40% · 비규제 LTV 70% (스트레스 DSR 3단계)';
      loanSummary = `기존 지분과 경기 빌라를 모두 매수 전 정리하여 완전 무주택자로 주담대를 받으며, 합산 자기자본 ${formatManwon(netOwnCash)}을 온전히 투입할 수 있습니다.`;
    } else {
      // 1 home at buy, but plan = KEEP -> becomes 2-homeowner without disposal!
      loanAllowed = false;
      recLoanProduct = 'FAM2_KEEP_NO_LOAN';
      loanStatus = 'status-danger';
      loanVerdict = '🔴 [은행 대출 불가 · LTV 0%] 남은 1주택을 처분하지 않고 계속 보유(추가 매수) 시 다주택 차단';
      loanSummary =
        '6·27 대책상 수도권에서 기존 1주택을 처분하지 않고 추가 주택을 구입하면 비처분 다주택 취득이 되어 주택구입용 주담대가 불가합니다. 남은 1건을 [매수 후 6개월 내 처분조건]으로 전환하면 즉시 대출이 열립니다.';
    }

    if (c.cashSourceType === 'CORP_MIXED') {
      loanSummary += ' ⚠️ 주의: 법인 자금을 개인 주택 매수에 직접 쓰면 가지급금·배당세 및 자금조달계획서 소명 문제가 생기므로 세무사를 통해 적법한 급여/배당/상환 처리 후 개인 자금화해야 합니다.';
    }

    // SUBSCRIPTION LEGAL VERDICT (주택공급에 관한 규칙 제53조 — separate from Bank Loan!)
    // Inheritance share exception: 제53조제1호 (상속으로 주택의 공유지분을 취득한 사실이 판명되어 부적격 통보 후 3개월 내 처분 시 무주택)
    const seoulCountInSub =
      !seoulKeptAtBuy ? 0 : c.seoulShareOrigin === 'INHERITANCE' ? 0 : 1;
    const ggCountInSubRaw = !ggKeptAtBuy ? 0 : 1;
    const totalRawHomesForSub = seoulCountInSub + ggCountInSubRaw;

    // Check 제53조제9호 소형·저가주택 무주택 간주 특례 (ONLY applies for 민영 일반공급 when totalRawHomesForSub === 1!)
    let smallLowPriceExemptInPrivateSub = false;
    let smallLowPriceUnknown = false;
    if (totalRawHomesForSub === 1) {
      if (seoulCountInSub === 1) {
        if (
          (c.seoulSharePubPrice === 'UNDER_100M' || c.seoulSharePubPrice === '100M_TO_160M') &&
          c.seoulShareArea === 'UNDER_60'
        ) {
          smallLowPriceExemptInPrivateSub = true;
        } else if (c.seoulSharePubPrice === 'UNKNOWN' || c.seoulShareArea === 'UNKNOWN') {
          smallLowPriceUnknown = true;
        }
      } else if (ggCountInSubRaw === 1) {
        if (
          (c.ggVillaPubPrice === 'UNDER_100M' || c.ggVillaPubPrice === '100M_TO_160M') &&
          c.ggVillaArea === 'UNDER_60'
        ) {
          smallLowPriceExemptInPrivateSub = true;
        } else if (c.ggVillaPubPrice === 'UNKNOWN' || c.ggVillaArea === 'UNKNOWN') {
          smallLowPriceUnknown = true;
        }
      }
    }

    let subStatus = 'status-warn';
    let subVerdict = '';
    let subSummary = '';
    let canApplyPrivateMainLottery = false;
    let canApplyPostUnranked = false;

    if (totalRawHomesForSub === 0) {
      canApplyPostUnranked = true;
      canApplyPrivateMainLottery = c.subBankbookStatus === 'RANK1_READY' || c.subBankbookStatus === 'NEW_OPEN_RANK2';
      subStatus = 'status-ok';
      subVerdict = '🟢 [청약법상 완전 무주택!] 무순위 사후접수(줍줍) + 임의공급 + 민영 추첨제 가능';
      subSummary =
        c.subBankbookStatus === 'RANK1_READY'
          ? '청약법상 무주택세대구성원 + 1순위 통장 보유로 무순위 사후접수(줍줍)와 민영 일반공급 1순위 무주택 우선추첨(75%) 모두 지원 가능합니다!'
          : '청약법상 무주택 요건이 해결되어 통장 없이도 [무순위 사후접수(줍줍)]와 [임의공급] 모두 가능하며, 통장 확인/개설 시 민영 일반공급 추첨제도 열립니다.';
    } else if (smallLowPriceExemptInPrivateSub) {
      // MAGIC SPLIT CASE: Bank sees 1 home (needs 6m disposal for loan), while Private Subscription sees 0 homes (무주택 간주)!
      canApplyPrivateMainLottery = c.subBankbookStatus === 'RANK1_READY' || c.subBankbookStatus === 'NEW_OPEN_RANK2';
      canApplyPostUnranked = false; // 제53조제9호 단서: 민영 일반공급에만 적용, 무순위(사후)/공공/특공에는 미적용!
      subStatus = 'status-ok';
      subVerdict = '🟢 [청약·대출 분리 특례 발동!] 민영 일반공급 추첨제에서는 법적 [무주택자] 인정!';
      subSummary =
        '매우 중요한 법적 차이: 남은 1채가 전용 60㎡ 이하 & 수도권 공시가 1.6억 이하 1호이므로, 은행 대출에서는 처분조건부 1주택으로 심사하지만 「주택공급에 관한 규칙」 제53조제9호에 따라 [민영주택 일반공급 추첨제/가점제]에서는 무주택자로 간주됩니다! (단, 통장 보유 확인 필요 · 무순위 사후접수에는 소형저가 특례 미적용)';
    } else if (totalRawHomesForSub === 1) {
      canApplyPrivateMainLottery = c.subBankbookStatus === 'RANK1_READY' || c.subBankbookStatus === 'NEW_OPEN_RANK2';
      subStatus = 'status-warn';
      subVerdict = smallLowPriceUnknown
        ? '🟡 [청약 1주택 · 공시가/면적 확인 시 무주택 특례 가능] 민영 추첨제(1주택 처분조건) & 임의공급 가능'
        : '🟡 [청약법상 1주택 세대] 무통장 임의공급 즉시 가능 + 통장 보유 시 민영 추첨제(1주택 물량) 가능';
      subSummary =
        '1주택 상태에서는 ① 통장 없이 [임의공급·순번추첨 동호지정] 즉시 가능하며, ② 청약통장 1순위 보유 시 민영주택 일반공급 추첨제의 기존주택 처분조건부/유주택 추첨 물량에 지원할 수 있습니다.';
    } else {
      // 2 homes in subscription
      canApplyPrivateMainLottery = c.subBankbookStatus === 'NEW_OPEN_RANK2';
      subStatus = 'status-warn';
      subVerdict = '🟠 [청약법상 2주택 세대] 무통장 임의공급·동호지정 추첨 즉시 가능 (무주택 줍줍은 제한)';
      subSummary =
        '현재 지분+빌라 2건 보유 상태에서는 소형·저가주택 무주택 특례(1호 한정)가 배제됩니다. 따라서 [임의공급 · 순번추첨 동호지정 · 오피스텔 추첨]을 공략하되, 당첨 후 잔금 대출이 반드시 필요하므로 입주 잔금 전까지 기존 주택 정리 계획을 병행해야 합니다.';
    }

    // TAX LEGAL VERDICT (지방세법 시행령 제28조의2 — separate from both Loan & Subscription!)
    function isTaxExcludedHome(kept, pubPrice, zone) {
      if (!kept) return { excluded: true, unknown: false };
      if (pubPrice === 'UNKNOWN' || zone === 'UNKNOWN') return { excluded: false, unknown: true };
      if (pubPrice === 'UNDER_100M' && zone === 'NON_REDEV') return { excluded: true, unknown: false };
      return { excluded: false, unknown: false };
    }
    const sTax = isTaxExcludedHome(seoulKeptAtBuy, c.seoulSharePubPrice, c.seoulShareZone);
    const gTax = isTaxExcludedHome(ggKeptAtBuy, c.ggVillaPubPrice, c.ggVillaZone);

    let taxCountExisting = (sTax.excluded ? 0 : 1) + (gTax.excluded ? 0 : 1);
    const hasTaxUnknown = (seoulKeptAtBuy && sTax.unknown) || (ggKeptAtBuy && gTax.unknown);

    let taxStatus = 'status-ok';
    let taxVerdict = '';
    let taxSummary = '';
    let recTaxMode = 'BASIC_1HOME';

    if (taxCountExisting === 0 && !hasTaxUnknown) {
      recTaxMode = 'BASIC_1HOME';
      taxStatus = 'status-ok';
      taxVerdict = '🟢 [세법상 기본 취득세율 1.1%~3.3%!] 기존 주택 모두 주택수 제외(또는 선매각)';
      taxSummary =
        '비정비구역 & 전체 공시가격 1억 원 이하 주택은 보유 채수와 무관하게 취득세 중과 주택수에서 제외되므로(선매각 포함), 신규 아파트를 개인 명의로 매수할 때 중과 없이 1주택 기본세율(6억 이하 1.1%)이 적용됩니다!';
    } else if (taxCountExisting === 1 && !hasTaxUnknown && homesAfter6mForBank === 0) {
      recTaxMode = 'BASIC_1HOME';
      taxStatus = 'status-ok';
      taxVerdict = '🟢 [일시적 2주택 기본세율 1.1%~3.3%] 남은 1주택 법정기한 내 처분 시 중과 배제';
      taxSummary =
        '취득 시점 세법상 1주택이 남아 있더라도 신규 주택 취득 후 법정 기한(조정대상지역 등 3년 이내, 단 은행 주담대 약정은 6개월 이내) 내 기존 주택을 처분하면 일시적 2주택 특례로 1~3% 기본 취득세율이 적용됩니다.';
    } else if (hasTaxUnknown) {
      recTaxMode = taxCountExisting >= 2 && homesAfter6mForBank > 0 ? 'REG_2HOME' : 'BASIC_1HOME';
      taxStatus = 'status-warn';
      taxVerdict = '🟡 [공시가격·정비구역 확인 필수] 확인 전까지 취득세 중과 여부 단정 불가';
      taxSummary =
        '현재 서울 공유지분 빌라의 [전체 공시가격 1억 이하 여부] 또는 [재개발·모아타운 정비구역 여부]가 "아직 모름"으로 선택되어 있습니다. 만약 전체 공시가가 1억 초과이거나 정비구역인데 처분 없이 규제지역 아파트를 사면 8.4%~12.4% 중과세가 나오므로 등기 전 반드시 확인해야 합니다.';
    } else {
      recTaxMode = taxCountExisting >= 2 ? 'MULTI_3_OR_CORP' : 'REG_2HOME';
      taxStatus = 'status-danger';
      taxVerdict = `🔴 [취득세 중과 주의!] 세법상 기존 ${taxCountExisting}주택 산입 → 조정지역 매수 시 8.4%~12.4% 중과`;
      taxSummary =
        '정비구역 지정 또는 전체 공시가 1억 초과 주택이 미처분 상태로 남아 다주택 취득이 되므로 조정대상지역(하남·동탄·성남·서울·광명) 매수 시 중과세율이 적용됩니다. 비규제지역(인천·김포·용인 처인구, 2주택까지 기본세율)을 택하거나 매수 전 선처분으로 중과를 피하세요.';
    }

    return {
      netOwnCashManwon: netOwnCash,
      annualIncomeManwon: Number(c.annualIncomeManwon) || 0,
      existingDebtManwon: Number(c.existingAnnualDebtManwon) || 0,
      loanAllowed,
      canApplyPrivateMainLottery,
      canApplyPostUnranked,
      totalRawHomesForSub,
      smallLowPriceExemptInPrivateSub,
      recLoanProduct,
      recTaxMode,
      cards: [
        {
          domain: '① 은행 주택담보대출 판정 (금융위 6·27 및 10·15 대책)',
          status: loanStatus,
          verdict: loanVerdict,
          summary: loanSummary,
          basisHtml: `
            <ul>
              <li><b>청약·세법과의 결정적 차이:</b> 은행 주담대 심사에서는 청약법상 소형·저가 특례(제53조제9호)나 지방세법상 공시가 1억 이하 제외(시행령 제28조의2)를 인정하지 않고, 건축물대장·등기부등본상 주택 공유지분(1/4)도 1주택으로 합산합니다.</li>
              <li><b>수도권 대출 해금 공식 근거:</b> 「2025.6.27 가계부채 관리 강화방안」 및 「10.15 대책」에 따라 수도권 2주택 이상 보유자는 구입자금 주담대가 LTV 0%이나, <b>1건을 선매각하여 1주택자가 된 뒤 남은 1건을 처분조건부로 약정(6개월 내 전입 및 기존주택 처분)</b>하면 규제지역 <b>LTV 40%</b>(하남·동탄·성남·서울·광명), 비규제지역 <b>LTV 70%</b>(인천·김포·용인 처인구) 주담대가 정상 실행됩니다.</li>
              <li><b>토지 보유 영향:</b> 주택 건물이 없는 별도 소규모 토지(농지·임야·나대지)는 주택담보대출 주택수에 포함되지 않습니다.</li>
            </ul>
          `
        },
        {
          domain: '② 아파트 청약 자격 판정 (주택공급에 관한 규칙 제53조)',
          status: subStatus,
          verdict: subVerdict,
          summary: subSummary,
          basisHtml: `
            <ul>
              <li><b>공유지분 및 소형·저가주택 조문 근거:</b> 「주택공급에 관한 규칙」 제53조 본문상 주택의 공유지분을 소유한 경우도 주택 소유로 보며, 제53조제9호(전용 60㎡ 이하 & 수도권 공시가격 1.6억 이하 소형·저가주택 무주택 특례)는 <b>"세대원 전원이 1호 또는 1세대만을 소유한 경우"</b>에 한해 <b>민영주택 일반공급</b> 시 무주택으로 간주합니다.</li>
              <li><b>상속 공유지분 특례 근거(제53조제1호):</b> 만약 서울 빌라 1/4 지분이 <b>상속</b>으로 취득한 공유지분이라면, 청약 당첨 후 사업주체로부터 부적격 통보를 받은 날부터 <b>3개월 이내에 그 지분을 처분</b>하면 처음부터 주택을 소유하지 않은 것으로 봅니다!</li>
              <li><b>무통장 임의공급 근거:</b> 사업주체가 무순위 사후접수 후에도 미계약된 잔여 물량을 공급하는 <b>임의공급·선착순 동호지정</b>은 주택수·청약통장 제한이 없습니다. (단, 잔금 대출을 받으려면 잔금일 전까지 위 ①번 은행 대출의 주택 처분 요건을 별도로 충족해야 합니다.)</li>
            </ul>
          `
        },
        {
          domain: '③ 취득세·법인 세법 판정 (지방세법 제13조의2 · 시행령 제28조의2)',
          status: taxStatus,
          verdict: taxVerdict,
          summary: taxSummary,
          basisHtml: `
            <ul>
              <li><b>1억 이하 주택수 제외 및 공유지분 함정 근거:</b> 「지방세법 시행령」 제28조의2제1호 — 취득 당시 시가표준액(공시가격) 1억 원 이하 주택은 보유 수와 관계없이 취득세 중과 주택수에서 제외되나, <b>① 공유지분은 지분 가액이 아니라 '전체 주택의 시가표준액'이 1억 원 이하</b>여야 하고, <b>② 「도시 및 주거환경정비법」상 정비구역 또는 모아타운(소규모주택정비 사업시행구역)으로 지정·고시된 지역은 1억 이하라도 제외되지 않고 주택수에 포함</b>됩니다.</li>
              <li><b>본인명의 법인 주의 근거:</b> 「지방세법」 제13조의2제2항 — 법인이 주택을 유상 취득하면 주택가액·지역 무관 <b>12% 중과세율</b>이 단일 적용되며 가계 주담대도 불가하므로 반드시 개인 명의로 취득해야 합니다.</li>
            </ul>
          `
        }
      ],
      scenarios: [
        {
          id: 'F2_SCEN_LOAN_1SELL',
          badge: '대출필수 · 최우선 추천',
          title: '상황 A: 경기 빌라 선매각 + 서울 지분 처분조건부 주담대 실거주 매매',
          desc: '대출이 반드시 필요한 가족 2 핵심 해법! 1건 선매각으로 1주택 처분조건부 주담대(규제 40% / 비규제 70%)를 열고 회수현금+가용현금(2억+)으로 매수 가능한 아파트를 검색합니다.',
          actionTab: 'tab-sales',
          applyPatch: { ggVillaPlan: 'SELL_FIRST', seoulSharePlan: 'DISPOSE_6M' },
          onlyAffordable: true
        },
        {
          id: 'F2_SCEN_LOAN_2SELL',
          badge: '자기자본·한도 극대화',
          title: '상황 B: 지분+빌라 2건 모두 정리 후 완전 무주택 주담대 & 무순위/추첨 병행',
          desc: '두 건 모두 매각해 자기자본(3억+)을 극대화하고 취득세 중과 위험을 0%로 만든 뒤, 주담대 매매와 무주택 무순위 줍줍을 동시에 노립니다.',
          actionTab: 'tab-sales',
          applyPatch: { ggVillaPlan: 'SELL_FIRST', seoulSharePlan: 'SELL_FIRST' },
          onlyAffordable: true
        },
        {
          id: 'F2_SCEN_SUB_LOTTERY',
          badge: '청약 추첨 개별활용',
          title: '상황 C: 현재 내 조건(및 1건 정리/통장 시나리오)으로 가능한 청약 추첨·임의공급',
          desc: '무통장·유주택 즉시 가능한 임의공급/동호지정 공고와, 1건 소형저가 정리·통장 보유 시 열리는 민영 일반공급 추첨제 공고를 분리 확인합니다.',
          actionTab: 'tab-subs',
          subFilter: 'ELIGIBLE'
        },
        {
          id: 'F2_SCEN_KEEP_CASH',
          badge: '미처분 비교용',
          title: '상황 D: 기존 2건 미처분 유지 시 (대출 LTV 0% · 가용현금 범위 매수)',
          desc: '기존 지분과 빌라를 하나도 팔지 않을 경우 6·27 대책상 주담대가 0원이 되므로 순수 가용현금만으로 접근 가능한 물건지를 비교합니다.',
          actionTab: 'tab-sales',
          applyPatch: { ggVillaPlan: 'KEEP', seoulSharePlan: 'KEEP' },
          onlyAffordable: true
        }
      ]
    };
  }

  function evaluateOwnerConditions(c) {
    return {
      netOwnCashManwon: Number(c.ownCashManwon) || 15000,
      annualIncomeManwon: Number(c.annualIncomeManwon) || 4800,
      existingDebtManwon: 0,
      recLoanProduct: 'BANK_FIRST_TIME',
      recTaxMode: 'FIRST_TIME',
      cards: [
        {
          domain: '① 내 청약 세대분리 판정 (2027-01-15 화성 동탄 전입)',
          status: 'status-ok',
          verdict: '🟢 2027-01-15 동탄구 단독세대주 전입 시 무주택 세대주 완전 해금',
          summary: '전입 전에는 무통장 임의공급·청년특공(나눔형/선택형) 위주로 공략하고, 1/15 전입 이후 모집공고분부터 화성 당해 및 수도권 전체 무순위 사후접수·생애최초·추첨제가 열립니다.',
          basisHtml: '<ul><li>「주택공급에 관한 규칙」 제4조 및 제53조 — 입주자모집공고일 현재 주민등록표 기준 단독세대주 분리 시 부모님 주택과 분리되어 무주택세대구성원 자격이 확정됩니다.</li></ul>'
        },
        {
          domain: '② 내 향후 매수/분양 대출 판정',
          status: 'status-ok',
          verdict: '🟢 생애최초 LTV 70% 및 청년 정책모기지 활용 가능',
          summary: `입력 자기자본 ${formatManwon(c.ownCashManwon)} · 연소득 ${formatManwon(c.annualIncomeManwon)} 기준으로 희망지역(1순위 하남·동탄 / 2순위 성남·서울 / 3순위 용인) 한도를 시뮬레이션합니다.`,
          basisHtml: '<ul><li>생애최초 주택구입자는 수도권·규제지역에서도 LTV 최대 70%(스트레스 DSR 3단계 범위 내) 적용이 가능합니다.</li></ul>'
        },
        {
          domain: '③ 내 취득세 감면 판정',
          status: 'status-ok',
          verdict: '🟢 생애최초 취득세 감면 (12억 이하 최대 200만 원 공제)',
          summary: '「지방세특례제한법」 제36조의3에 따라 향후 첫 내집마련 시 산출 취득세에서 최대 200만 원(소형주택 요건 충족 시 최대 300만 원) 감면이 적용됩니다.',
          basisHtml: '<ul><li>「지방세특례제한법」 제36조의3 (2028.12.31까지 연장 시행 중).</li></ul>'
        }
      ],
      scenarios: [
        {
          id: 'OWN_SCEN_SUBS',
          badge: '1/15 동탄 전입 연동',
          title: '상황 1: 지금 즉시 가능(임의·청년특공) & 1/15 전입 후 해금 무순위 줍줍 보기',
          desc: '1순위 하남·동탄 → 2순위 성남·서울 → 3순위 용인 순으로 청약·줍줍 공고를 확인합니다.',
          actionTab: 'tab-subs',
          subFilter: 'ALL'
        },
        {
          id: 'OWN_SCEN_SALES',
          badge: '내 자금 시뮬레이션',
          title: '상황 2: 내 자기자본 + 생애최초 주담대 기준 희망지역 실매물 시세 확인',
          desc: '하남·동탄·성남·서울·용인 실매물 가격대와 필요 자금을 미리 비교합니다.',
          actionTab: 'tab-sales',
          onlyAffordable: false
        }
      ]
    };
  }

  function getCurrentLegalEvaluation() {
    const pid = STATE.unlockedProfile.profileId;
    if (pid === 'family1') return evaluateFamily1Conditions(STATE.condState);
    if (pid === 'family2') return evaluateFamily2Conditions(STATE.condState);
    return evaluateOwnerConditions(STATE.condState);
  }

  function syncConditionEvaluationToCalculator(evalRes) {
    if (!evalRes) return;
    $('calcOwnCashManwon').value = evalRes.netOwnCashManwon;
    $('calcAnnualIncomeManwon').value = evalRes.annualIncomeManwon;
    $('calcExistingDebtManwon').value = evalRes.existingDebtManwon;
    if (evalRes.recLoanProduct) $('calcLoanProduct').value = evalRes.recLoanProduct;
    if (evalRes.recTaxMode) $('calcTaxMode').value = evalRes.recTaxMode;
  }

  function renderLiveConditionEditor() {
    const pid = STATE.unlockedProfile.profileId;
    const c = STATE.condState;
    const container = $('condInputsContainer');

    if (pid === 'family1') {
      $('condEditorTitle').textContent = '⚙️ [가족 1] 인천 신생아·신혼부부 세부 조건 직접 입력 & 실시간 맞춤 판독기';
      container.innerHTML = `
        <div class="cond-field">
          <label for="f1_income">부부합산 세전 연소득 (만원 · 모르면 0)</label>
          <input type="number" id="f1_income" class="input-control" data-ckey="annualIncomeManwon" data-ctype="num" value="${c.annualIncomeManwon}" min="0" step="100" />
          <div class="cond-hint">0 입력 시 추측하지 않고 '소득 미확인'으로 정직 표기</div>
        </div>
        <div class="cond-field">
          <label for="f1_earner">부부 소득 형태 (디딤돌 한도 구간용)</label>
          <select id="f1_earner" class="input-control" data-ckey="earnerType">
            <option value="UNKNOWN" ${c.earnerType === 'UNKNOWN' ? 'selected' : ''}>아직 정확히 모름 (미확인)</option>
            <option value="DUAL_UNDER_130M" ${c.earnerType === 'DUAL_UNDER_130M' ? 'selected' : ''}>맞벌이 (부부 각자 1.3억 이하 · 합산 2억 한도)</option>
            <option value="SINGLE" ${c.earnerType === 'SINGLE' ? 'selected' : ''}>외벌이 (합산 1.3억 한도)</option>
          </select>
        </div>
        <div class="cond-field">
          <label for="f1_dep">현재 LH/행복주택 퇴거 반환예정 보증금 (만원)</label>
          <input type="number" id="f1_dep" class="input-control" data-ckey="leaseDepositReturnManwon" data-ctype="num" value="${c.leaseDepositReturnManwon}" min="0" step="100" />
          <div class="cond-hint">예: 7,000만 원이면 7000 입력</div>
        </div>
        <div class="cond-field">
          <label for="f1_sav">보유 현금 · 예적금 합계 (만원)</label>
          <input type="number" id="f1_sav" class="input-control" data-ckey="savingsCashManwon" data-ctype="num" value="${c.savingsCashManwon}" min="0" step="100" />
          <div class="cond-hint">보증금과 자동 합산되어 매수 자기자본으로 반영</div>
        </div>
        <div class="cond-field">
          <label for="f1_payoff">퇴거 시 갚을 기존 임대보증금 대출 (만원)</label>
          <input type="number" id="f1_payoff" class="input-control" data-ckey="leaseLoanPayoffManwon" data-ctype="num" value="${c.leaseLoanPayoffManwon}" min="0" step="100" />
          <div class="cond-hint">반환 보증금에서 자동 차감 계산됩니다</div>
        </div>
        <div class="cond-field">
          <label for="f1_asset">부부 순자산 가액 (5.11억 이하 여부)</label>
          <select id="f1_asset" class="input-control" data-ckey="netAssetStatus">
            <option value="UNKNOWN" ${c.netAssetStatus === 'UNKNOWN' ? 'selected' : ''}>아직 정확히 모름 (미확인)</option>
            <option value="UNDER_511M" ${c.netAssetStatus === 'UNDER_511M' ? 'selected' : ''}>5억 1,100만 원 이하 확실 (디딤돌 적격)</option>
            <option value="OVER_511M" ${c.netAssetStatus === 'OVER_511M' ? 'selected' : ''}>5억 1,100만 원 초과 (시중은행 전환)</option>
          </select>
        </div>
        <div class="cond-field">
          <label for="f1_sub">청약통장 가입기간 · 예치금 현황</label>
          <select id="f1_sub" class="input-control" data-ckey="subAccountSpec">
            <option value="UNKNOWN" ${c.subAccountSpec === 'UNKNOWN' ? 'selected' : ''}>통장 가입됨 · 세부 예치금은 아직 모름</option>
            <option value="Y2_DEP250" ${c.subAccountSpec === 'Y2_DEP250' ? 'selected' : ''}>2년 이상 + 예치금 250만 원 이상 (인천거주 85㎡↓ 충족)</option>
            <option value="Y2_DEP1000" ${c.subAccountSpec === 'Y2_DEP1000' ? 'selected' : ''}>2년 이상 + 예치금 1,000만 원 이상 (중대형 추첨 포함 전면적)</option>
            <option value="Y1_DEP250" ${c.subAccountSpec === 'Y1_DEP250' ? 'selected' : ''}>1년~2년 미만 + 예치금 250만 원 이상 (민영 1순위 충족)</option>
            <option value="UNDER_DEP250" ${c.subAccountSpec === 'UNDER_DEP250' ? 'selected' : ''}>예치금 250만 원 미만 (모집공고 전 추가입금 필요)</option>
          </select>
        </div>
        <div class="cond-field">
          <label for="f1_first">과거 주택 소유 이력 &amp; 아기 출생연월</label>
          <div style="display:flex; gap:6px;">
            <select id="f1_first" class="input-control" data-ckey="firstTimeStatus" style="flex:1.2;">
              <option value="UNKNOWN" ${c.firstTimeStatus === 'UNKNOWN' ? 'selected' : ''}>소유이력 모름</option>
              <option value="FIRST_TIME" ${c.firstTimeStatus === 'FIRST_TIME' ? 'selected' : ''}>부부 생애최초 무소유</option>
              <option value="PRIOR_HISTORY" ${c.firstTimeStatus === 'PRIOR_HISTORY' ? 'selected' : ''}>과거 소유이력 있음</option>
            </select>
            <input type="month" id="f1_birth" class="input-control" data-ckey="babyBirthYm" value="${esc(c.babyBirthYm)}" style="flex:1;" />
          </div>
          <div class="cond-hint">출생 후 2년 내 특례 &amp; 2025년 이후 인천 1.0 이자지원 판정</div>
        </div>
      `;
    } else if (pid === 'family2') {
      $('condEditorTitle').textContent =
        '⚙️ [가족 2] 보유 지분·빌라·법인·자금 조건 직접 입력 & 대출·청약·세법 3원 분리 진단기';
      container.innerHTML = `
        <div class="cond-field">
          <label for="f2_spub">① 서울 1/4 지분 빌라의 [빌라 전체 공시가격]</label>
          <select id="f2_spub" class="input-control" data-ckey="seoulSharePubPrice">
            <option value="UNKNOWN" ${c.seoulSharePubPrice === 'UNKNOWN' ? 'selected' : ''}>아직 모름 (미확인 — 중과 주의 표기)</option>
            <option value="UNDER_100M" ${c.seoulSharePubPrice === 'UNDER_100M' ? 'selected' : ''}>빌라 전체 공시가 1억 원 이하</option>
            <option value="100M_TO_160M" ${c.seoulSharePubPrice === '100M_TO_160M' ? 'selected' : ''}>전체 1억 초과 ~ 1.6억 원 이하</option>
            <option value="OVER_160M" ${c.seoulSharePubPrice === 'OVER_160M' ? 'selected' : ''}>전체 1.6억 원 초과</option>
          </select>
          <div class="cond-hint">주의: 내 1/4 지분값이 아니라 빌라 전체 공시가 기준(지방세법)</div>
        </div>
        <div class="cond-field">
          <label for="f2_szone">서울 지분 빌라 정비구역 &amp; 취득원인</label>
          <div style="display:flex; gap:6px;">
            <select id="f2_szone" class="input-control" data-ckey="seoulShareZone">
              <option value="UNKNOWN" ${c.seoulShareZone === 'UNKNOWN' ? 'selected' : ''}>정비구역 모름</option>
              <option value="NON_REDEV" ${c.seoulShareZone === 'NON_REDEV' ? 'selected' : ''}>비정비구역(일반)</option>
              <option value="REDEV_ZONE" ${c.seoulShareZone === 'REDEV_ZONE' ? 'selected' : ''}>재개발·모아타운 지정</option>
            </select>
            <select id="f2_sorig" class="input-control" data-ckey="seoulShareOrigin">
              <option value="UNKNOWN" ${c.seoulShareOrigin === 'UNKNOWN' ? 'selected' : ''}>취득원인 모름</option>
              <option value="PURCHASE_GIFT" ${c.seoulShareOrigin === 'PURCHASE_GIFT' ? 'selected' : ''}>매매·증여 지분</option>
              <option value="INHERITANCE" ${c.seoulShareOrigin === 'INHERITANCE' ? 'selected' : ''}>상속 공유지분</option>
            </select>
          </div>
          <div class="cond-hint">상속 지분은 청약법 제53조제1호 무주택 예외 해당 가능</div>
        </div>
        <div class="cond-field">
          <label for="f2_splan">서울 1/4 지분 실행 계획 &amp; 매각 시 회수금(만원)</label>
          <div style="display:flex; gap:6px;">
            <select id="f2_splan" class="input-control" data-ckey="seoulSharePlan" style="flex:1.4;">
              <option value="DISPOSE_6M" ${c.seoulSharePlan === 'DISPOSE_6M' ? 'selected' : ''}>매수 후 6개월 내 처분조건</option>
              <option value="SELL_FIRST" ${c.seoulSharePlan === 'SELL_FIRST' ? 'selected' : ''}>매수 전 선매각(지분정리)</option>
              <option value="KEEP" ${c.seoulSharePlan === 'KEEP' ? 'selected' : ''}>처분 안 함(계속 보유)</option>
            </select>
            <input type="number" class="input-control" data-ckey="seoulShareNetCashManwon" data-ctype="num" value="${c.seoulShareNetCashManwon}" min="0" step="500" style="flex:0.8;" title="선매각 시 순회수 현금(만원)" />
          </div>
        </div>
        <div class="cond-field">
          <label for="f2_gpub">② 경기도 1억 미만 소형 빌라 공시가·정비구역</label>
          <div style="display:flex; gap:6px;">
            <select id="f2_gpub" class="input-control" data-ckey="ggVillaPubPrice">
              <option value="UNDER_100M" ${c.ggVillaPubPrice === 'UNDER_100M' ? 'selected' : ''}>공시가 1억 이하</option>
              <option value="100M_TO_160M" ${c.ggVillaPubPrice === '100M_TO_160M' ? 'selected' : ''}>1억~1.6억 이하</option>
              <option value="UNKNOWN" ${c.ggVillaPubPrice === 'UNKNOWN' ? 'selected' : ''}>공시가 모름</option>
            </select>
            <select id="f2_gzone" class="input-control" data-ckey="ggVillaZone">
              <option value="UNKNOWN" ${c.ggVillaZone === 'UNKNOWN' ? 'selected' : ''}>정비구역 모름</option>
              <option value="NON_REDEV" ${c.ggVillaZone === 'NON_REDEV' ? 'selected' : ''}>비정비구역</option>
              <option value="REDEV_ZONE" ${c.ggVillaZone === 'REDEV_ZONE' ? 'selected' : ''}>정비구역</option>
            </select>
          </div>
        </div>
        <div class="cond-field">
          <label for="f2_gplan">경기 소형 빌라 실행 계획 &amp; 매각 회수금(만원)</label>
          <div style="display:flex; gap:6px;">
            <select id="f2_gplan" class="input-control" data-ckey="ggVillaPlan" style="flex:1.4;">
              <option value="SELL_FIRST" ${c.ggVillaPlan === 'SELL_FIRST' ? 'selected' : ''}>매수 전 선매각 (대출해금 추천)</option>
              <option value="DISPOSE_6M" ${c.ggVillaPlan === 'DISPOSE_6M' ? 'selected' : ''}>매수 후 6개월 내 처분조건</option>
              <option value="KEEP" ${c.ggVillaPlan === 'KEEP' ? 'selected' : ''}>처분 안 함(계속 보유)</option>
            </select>
            <input type="number" class="input-control" data-ckey="ggVillaNetCashManwon" data-ctype="num" value="${c.ggVillaNetCashManwon}" min="0" step="500" style="flex:0.8;" />
          </div>
          <div class="cond-hint">선매각 선택 시 회수금이 가용 자기자본에 자동 합산됩니다</div>
        </div>
        <div class="cond-field">
          <label for="f2_cash">③ 곧 가용 가능한 현금(만원) &amp; 자금 출처</label>
          <div style="display:flex; gap:6px;">
            <input type="number" id="f2_cash" class="input-control" data-ckey="baseAvailCashManwon" data-ctype="num" value="${c.baseAvailCashManwon}" min="0" step="1000" style="flex:1;" />
            <select class="input-control" data-ckey="cashSourceType" style="flex:1.1;">
              <option value="UNKNOWN" ${c.cashSourceType === 'UNKNOWN' ? 'selected' : ''}>출처 미확인</option>
              <option value="PERSONAL" ${c.cashSourceType === 'PERSONAL' ? 'selected' : ''}>순수 개인자금</option>
              <option value="CORP_MIXED" ${c.cashSourceType === 'CORP_MIXED' ? 'selected' : ''}>법인자금 포함</option>
            </select>
          </div>
        </div>
        <div class="cond-field">
          <label for="f2_bankbook">④ 부부 청약통장 보유 현황 (청약 추첨 판정용)</label>
          <select id="f2_bankbook" class="input-control" data-ckey="subBankbookStatus">
            <option value="UNKNOWN" ${c.subBankbookStatus === 'UNKNOWN' ? 'selected' : ''}>가입 여부 아직 모름 (무통장 임의공급 위주 + 조건부 안내)</option>
            <option value="NONE" ${c.subBankbookStatus === 'NONE' ? 'selected' : ''}>청약통장 없음 (무통장 임의공급·선착순 전용)</option>
            <option value="RANK1_READY" ${c.subBankbookStatus === 'RANK1_READY' ? 'selected' : ''}>본인 또는 배우자 1순위 통장 보유 (예치금 충족)</option>
            <option value="NEW_OPEN_RANK2" ${c.subBankbookStatus === 'NEW_OPEN_RANK2' ? 'selected' : ''}>지금 신규 개설하여 2순위 추첨·향후 1순위 활용</option>
          </select>
        </div>
        <div class="cond-field">
          <label for="f2_inc">⑤ 부부합산 증빙 연소득(만원) &amp; 기존대출 연원리금</label>
          <div style="display:flex; gap:6px;">
            <input type="number" id="f2_inc" class="input-control" data-ckey="annualIncomeManwon" data-ctype="num" value="${c.annualIncomeManwon}" min="0" step="500" placeholder="연소득(만원)" />
            <input type="number" class="input-control" data-ckey="existingAnnualDebtManwon" data-ctype="num" value="${c.existingAnnualDebtManwon}" min="0" step="100" placeholder="기존부채(만원)" />
          </div>
          <div class="cond-hint">중소기업 근로소득 + 법인 대표 급여/배당 증빙액 (0이면 미확인)</div>
        </div>
      `;
    } else {
      $('condEditorTitle').textContent = '⚙️ [내 전용] 동탄 전입 일정 · 가용 자본 · 연소득 빠른 설정';
      container.innerHTML = `
        <div class="cond-field">
          <label>단독세대주 전입 스케줄</label>
          <input type="text" class="input-control" value="2027-01-15 화성시 동탄구 전입 예정" readonly />
        </div>
        <div class="cond-field">
          <label for="ow_cash">향후 분양/매수 가용 자기자본 (만원)</label>
          <input type="number" id="ow_cash" class="input-control" data-ckey="ownCashManwon" data-ctype="num" value="${c.ownCashManwon}" min="0" step="500" />
        </div>
        <div class="cond-field">
          <label for="ow_inc">연소득 (만원)</label>
          <input type="number" id="ow_inc" class="input-control" data-ckey="annualIncomeManwon" data-ctype="num" value="${c.annualIncomeManwon}" min="0" step="100" />
        </div>
      `;
    }

    container.querySelectorAll('[data-ckey]').forEach((el) => {
      const handler = () => {
        const k = el.getAttribute('data-ckey');
        const isNum = el.getAttribute('data-ctype') === 'num';
        STATE.condState[k] = isNum ? Math.max(0, Number(el.value) || 0) : el.value;
        saveProfilePrefs();
        const evalRes = getCurrentLegalEvaluation();
        renderLegal3WayAndScenarios(evalRes);
        syncConditionEvaluationToCalculator(evalRes);
        renderSubscriptionsTab();
        renderCalculatorResults();
      };
      el.addEventListener('change', handler);
      if (el.tagName === 'INPUT') el.addEventListener('input', handler);
    });

    const evalRes = getCurrentLegalEvaluation();
    renderLegal3WayAndScenarios(evalRes);
    syncConditionEvaluationToCalculator(evalRes);
  }

  function renderLegal3WayAndScenarios(evalRes) {
    const grid = $('legal3WayGrid');
    grid.innerHTML = (evalRes.cards || [])
      .map(
        (cd) => `
      <article class="legal-card ${esc(cd.status)}">
        <div class="legal-domain-tag">${esc(cd.domain)}</div>
        <div class="legal-verdict-title">${esc(cd.verdict)}</div>
        <div class="legal-summary-text">${esc(cd.summary)}</div>
        <details class="basis-memo" style="margin-top:auto;">
          <summary>📖 법적 근거 · 적용 조문 펼쳐보기</summary>
          <div class="basis-body">${cd.basisHtml}</div>
        </details>
      </article>
    `
      )
      .join('');

    const scenGrid = $('scenarioCardsGrid');
    scenGrid.innerHTML = (evalRes.scenarios || [])
      .map(
        (sc) => `
      <div class="scenario-card ${STATE.activeScenarioId === sc.id ? 'active-scenario' : ''}">
        <div class="scenario-head">
          <span class="tag-pill info">${esc(sc.badge)}</span>
        </div>
        <div class="scenario-title">${esc(sc.title)}</div>
        <div class="scenario-desc">${esc(sc.desc)}</div>
        <button type="button" class="btn btn-primary btn-sm" data-scenid="${esc(sc.id)}" style="margin-top:auto; width:100%;">
          🔍 이 상황으로 물건지 · 공고 검색하기
        </button>
      </div>
    `
      )
      .join('');

    scenGrid.querySelectorAll('button[data-scenid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sc = (evalRes.scenarios || []).find((x) => x.id === btn.getAttribute('data-scenid'));
        if (!sc) return;
        STATE.activeScenarioId = sc.id;
        if (sc.applyPatch) {
          Object.assign(STATE.condState, sc.applyPatch);
          saveProfilePrefs();
          renderLiveConditionEditor();
        }
        const latestEval = getCurrentLegalEvaluation();
        syncConditionEvaluationToCalculator(latestEval);
        if (sc.loanProduct) $('calcLoanProduct').value = sc.loanProduct;
        if (typeof sc.onlyAffordable === 'boolean') $('onlyAffordableCheck').checked = sc.onlyAffordable;
        if (typeof sc.onlyDidimdol === 'boolean') $('onlyDidimdolCheck').checked = sc.onlyDidimdol;
        if (sc.subFilter) {
          STATE.subFilter = sc.subFilter;
          document
            .querySelectorAll('#subsFilterBar .chip-btn')
            .forEach((b) => b.classList.toggle('active', b.getAttribute('data-subflt') === sc.subFilter));
        }
        if (sc.rentFilter) {
          STATE.rentFilter = sc.rentFilter;
          document
            .querySelectorAll('#rentalsFilterBar .chip-btn')
            .forEach((b) => b.classList.toggle('active', b.getAttribute('data-rentflt') === sc.rentFilter));
        }
        refreshAllViews();
        switchTab(sc.actionTab || 'tab-sales');
        $(sc.actionTab || 'tab-sales').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  // Dynamic per-notice subscription eligibility reflecting live user-edited conditions!
  function evaluateNoticeForCurrentEditedState(s) {
    const pid = STATE.unlockedProfile.profileId;
    const c = STATE.condState;
    const tags = s.tags || {};

    if (pid === 'family1') {
      if (tags.isCancelResupply && s.regionKey !== 'incheon') {
        return {
          eligible: false,
          badge: '⚪ [해당 시·군 거주자 전용] 타 지역 계약취소분 제한',
          detail: '계약취소주택 재공급은 해당 시·군 거주 무주택세대주에게만 공급됩니다.',
          basis: '「주택공급에 관한 규칙」 제47조의3 (불법전매·공급질서교란 등으로 취소된 주택의 재공급 거주지 요건)'
        };
      }
      if (tags.isArbitrary || tags.isPostUnranked) {
        return {
          eligible: true,
          badge: tags.isPostUnranked
            ? '🟢 [무순위 줍줍 추첨 가능!] 무주택세대구성원 충족 · 청약통장 차감 없음'
            : '🟢 [무통장 임의공급 추첨 가능!] 통장 예치금·차감 무관 즉시 지원',
          detail: s.family1 ? s.family1.detail : '',
          basis:
            '「주택공급에 관한 규칙」 제2조제4호(공공임대 거주자 무주택 인정) 및 무순위 사후접수 요건. 당첨 시 잔금 대출은 신생아 특례 디딤돌(9억·85㎡ 이하, 최대 4억) 또는 시중은행 주담대(LTV 70%)와 별도 연계 가능합니다.'
        };
      }
      if (c.subAccountSpec === 'UNDER_DEP250') {
        return {
          eligible: false,
          badge: '🟡 [통장 예치금 보완 필요] 인천 거주 기준 250만 원 미만 선택됨',
          detail: '이미 입주자모집공고일이 지난 본청약은 예치금 추가 납입분이 인정되지 않으나, 향후 신규 모집공고 전날까지 250만 원 이상 채우면 바로 1순위 추첨/특공이 열립니다!',
          basis: '「주택공급에 관한 규칙」 제9조제3항 및 [별표 2] (입주자모집공고일 현재 거주지 기준 예치금액 충족 필수)'
        };
      }
      return {
        eligible: true,
        badge: s.family1 ? s.family1.badge : '🟢 신생아 특공·추첨 가능',
        detail: s.family1 ? s.family1.detail : '',
        basis:
          '「주택공급에 관한 규칙」 제35조·제40조·제41조(2세 미만 신생아 우선/특별공급) 및 제28조(민영주택 일반공급 추첨제) + [별표 2] 인천 거주자 예치금 기준'
      };
    }

    if (pid === 'family2') {
      const ev = evaluateFamily2Conditions(c);
      if (tags.isArbitrary) {
        return {
          eligible: true,
          badge: '🔥 [유주택·무통장 100% 추첨 가능!] 임의공급 · 순번추첨 동호지정',
          detail:
            '청약법상 통장 가입 여부나 서울 지분·경기 빌라 보유와 무관하게 지금 즉시 신청 가능합니다! 단, 당첨 후 잔금 대출이 반드시 필요하므로 입주 잔금 전까지 기존 주택 정리(6·27 대출규제 요건)를 별도로 맞추셔야 합니다.',
          basis:
            '청약 근거: 무순위 임의공급(청약통장·무주택 요건 미적용) / 대출 분리 근거: 2025.6.27 가계부채 대책상 수도권 잔금 주담대는 입주 전 기존 다주택 처분조건 충족 필수'
        };
      }
      if (tags.isPostUnranked || tags.isCancelResupply) {
        if (ev.canApplyPostUnranked) {
          return {
            eligible: true,
            badge: '🟢 [기존 2건 선매각/상속특례 반영됨!] 무주택 전환 시 무순위 사후접수 가능',
            detail: '설정하신 조건(매수/공고 전 완전 처분 또는 상속지분 제외)이 모집공고일 이전에 완료된 상태라면 무주택세대구성원으로서 무순위 줍줍 추첨이 가능합니다.',
            basis: '「주택공급에 관한 규칙」 제53조 (모집공고일 현재 등기접수일/처분 완료 기준 무주택 판정)'
          };
        }
        return {
          eligible: false,
          badge: '🔴 [청약법상 지원 제한] 무주택세대구성원 전용 (소형·저가 특례 미적용 구간)',
          detail:
            '무순위(사후) 및 계약취소 재공급은 세대원 전원 무주택이 필수이며, 제53조제9호 소형·저가주택 무주택 특례는 "민영 일반공급"에만 적용되고 무순위 사후접수에는 적용되지 않습니다.',
          basis: '「주택공급에 관한 규칙」 제53조제9호 단서 (민영주택 일반공급 외 공공·특공·무순위 사후접수에서는 소형·저가주택도 유주택으로 산정)'
        };
      }
      if (tags.isPublicSale) {
        return {
          eligible: false,
          badge: '🔴 [공공분양 제한] 무주택세대구성원 + 청약저축 납입횟수 필수',
          detail: '국민·공공분양은 소형·저가주택 무주택 간주 특례가 적용되지 않으며 장기간 납입한 청약통장이 필요합니다.',
          basis: '「주택공급에 관한 규칙」 제27조 및 제53조제9호'
        };
      }
      // Private APT Main Subscription (민영 일반공급 추첨제!)
      if (ev.smallLowPriceExemptInPrivateSub && ev.canApplyPrivateMainLottery) {
        return {
          eligible: true,
          badge: '🟢 [민영 일반공급 무주택 추첨제 가능!] 1건 소형·저가 특례 + 통장 반영',
          detail:
            '1건 선매각(또는 상속지분 제외)으로 남은 1채가 소형·저가주택(60㎡↓·공시가 1.6억↓)에 해당하여, 민영 일반공급 추첨제(무주택 우선 75% 물량 포함)에 무주택 자격으로 추첨 지원 가능합니다! (잔금 대출 시에는 남은 1채도 처분조건 약정 시 주담대 가능)',
          basis: '청약: 「주택공급에 관한 규칙」 제28조(추첨제) 및 제53조제9호(소형·저가 1호 무주택 간주) / 대출: 6·27 대책 처분조건부 1주택 주담대 별도 적용'
        };
      }
      if (ev.totalRawHomesForSub <= 1 && ev.canApplyPrivateMainLottery) {
        return {
          eligible: true,
          badge: '🟡 [민영 일반공급 추첨제 지원 가능] 1주택 처분서약/후순위 추첨 물량',
          detail:
            '청약통장 보유 조건으로 민영주택 일반공급 추첨제(1주택 처분조건 또는 추첨 잔여물량)에 도전할 수 있으며, 기존 주택 처분조건과 은행 잔금대출 처분조건을 동시에 충족할 수 있습니다.',
          basis: '「주택공급에 관한 규칙」 제28조 (민영주택 전용면적별 추첨제 비율 및 기존 1주택 처분서약 공급 규정)'
        };
      }
      return {
        eligible: false,
        badge: '🟡 [조건 보완 시 추첨 가능] 청약통장 확인/개설 + 1건 이상 선처분 필요',
        detail:
          '현재 [청약통장 미확인/없음] 또는 [2주택 유지]로 설정되어 있습니다. 상단 조건창에서 부부 통장 유무를 확인해 변경하고 1건을 선매각으로 바꾸면 민영 일반공급 추첨 가능 여부가 즉시 재판독됩니다.',
        basis: '「주택공급에 관한 규칙」 제28조 및 제53조'
      };
    }

    return {
      eligible: true,
      badge: s.owner ? s.owner.badge : '🟢 확인 가능',
      detail: '2027-01-15 화성시 동탄구 단독세대주 전입 기준 판독',
      basis: '「주택공급에 관한 규칙」 제4조 및 제53조'
    };
  }

  /* ========================================================================
     4. ZERO-GUESS STATUTORY & MORTGAGE CALCULATION ENGINE
     ======================================================================== */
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
    if (inc <= 2000) return { eligible: true, incomeUnconfirmed: false, bracketLabel: '부부합산 2,000만 원 이하 구간', baseRatePct: [1.80, 1.90, 2.00, 2.05][idx] };
    if (inc <= 4000) return { eligible: true, incomeUnconfirmed: false, bracketLabel: '2,000만 원 초과 – 4,000만 원 이하 구간', baseRatePct: [2.05, 2.15, 2.25, 2.35][idx] };
    if (inc <= 6000) return { eligible: true, incomeUnconfirmed: false, bracketLabel: '4,000만 원 초과 – 6,000만 원 이하 구간', baseRatePct: [2.35, 2.45, 2.55, 2.65][idx] };
    if (inc <= 8500) return { eligible: true, incomeUnconfirmed: false, bracketLabel: '6,000만 원 초과 – 8,500만 원 이하 구간', baseRatePct: [2.65, 2.75, 2.85, 2.90][idx] };
    if (inc <= 13000) return { eligible: true, incomeUnconfirmed: false, bracketLabel: '8,500만 원 초과 – 1억 3,000만 원 이하 구간', baseRatePct: [3.00, 3.10, 3.20, 3.30][idx] };
    if (inc <= 15000) return { eligible: true, incomeUnconfirmed: false, dualEarnerRequired: true, bracketLabel: '1.3억 초과 – 1.5억 이하 (맞벌이 특례 구간 · 각 1.3억 이하 필수)', baseRatePct: [3.50, 3.60, 3.70, 3.80][idx] };
    if (inc <= 17500) return { eligible: true, incomeUnconfirmed: false, dualEarnerRequired: true, bracketLabel: '1.5억 초과 – 1.75억 이하 (맞벌이 특례 구간 · 각 1.3억 이하 필수)', baseRatePct: [3.85, 3.95, 4.05, 4.15][idx] };
    if (inc <= 20000) return { eligible: true, incomeUnconfirmed: false, dualEarnerRequired: true, bracketLabel: '1.75억 초과 – 2.0억 이하 (맞벌이 특례 상한 구간 · 각 1.3억 이하 필수)', baseRatePct: [4.20, 4.30, 4.40, 4.50][idx] };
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
      ruralTaxManwon = isOver85 && taxMode !== 'FIRST_TIME' ? (P * 0.2) / 100 : 0;
    }

    const totalTaxManwon = Number((netAcqTaxManwon + localEduTaxManwon + ruralTaxManwon).toFixed(1));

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

    let stampTaxManwon = 0;
    if (P > 100000) stampTaxManwon = 35;
    else if (P > 10000) stampTaxManwon = 15;
    else stampTaxManwon = 0;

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
      (STATE.unlockedProfile.dataset.regions || []).find((r) => r.key === inputs.regionKey) ||
      (inputs.regionKey === 'gyeonggi_etc'
        ? {
            key: 'gyeonggi_etc',
            shortLabel: '경기 수도권',
            label: '경기 기타 수도권 권역 (의정부·평택·시흥·의왕·군포 등)',
            regulatedDefault: false,
            regulationNote: '비규제지역 기준 시중은행 무주택 LTV 70% 적용 (규제 지정 구역은 LTV 40%)'
          }
        : {
            key: inputs.regionKey,
            shortLabel: inputs.regionKey,
            label: inputs.regionKey,
            regulatedDefault: true,
            regulationNote: ''
          });
    const isRegulated =
      typeof inputs.regulatedOverride === 'boolean' ? inputs.regulatedOverride : Boolean(regionMeta.regulatedDefault);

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
        rateExplanation =
          '2025.6.27 가계부채 관리방안(수도권 다주택자 구입목적 주담대 제한)에 따라 기존 주택 비처분 유지 시 LTV 0% (대출 0원) 적용';
        limitBottleneckNote = '수도권 다주택(공유지분 포함) 비처분 시 주택구입용 주담대 불가 (LTV 0%)';
        limitBreakdownBullets.push(
          '법적 근거: 금융위원회 「수도권 중심 가계부채 관리 강화방안(2025.6.27)」 — 대출이 반드시 필요한 경우 상단 조건창에서 1건 선매각 + 1건 처분조건으로 변경하세요.'
        );
      } else {
        rateExplanation = '무대출 순수 자기자본 매수로 이자 0원';
        limitBottleneckNote = '사용자 선택: 무대출 현금 매수';
      }
    } else if (inputs.loanProduct === 'NEWBORN_DIDIMDOL') {
      if (P > 90000 || m2 > 85.0) {
        appliedRatePct = 0;
        maxAllowedLoanManwon = 0;
        const why = P > 90000 ? `주택가격 ${formatManwon(P)} > 상한 9억 원` : `전용면적 ${m2}㎡ > 상한 85㎡`;
        rateExplanation = `신생아 특례 디딤돌 대상 주택 기준(${why}) 초과로 적용 불가`;
        limitBottleneckNote = `대상주택 요건 미충족 (${why}) → 한도 0원`;
        warnings.push(`선택하신 매물은 ${why}이므로 신생아 특례 디딤돌 이용이 불가합니다. 시중은행 주담대로 변경해 확인하세요.`);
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
            warnings.push('부부합산 연소득이 0(미확인)이므로 임시 중간 구간 금리로 표시 중입니다. 소득 입력 시 확정됩니다.');
          }
          if (lk.dualEarnerRequired) {
            warnings.push('연소득 1.3억 초과~2억 이하 구간은 맞벌이(부부 각자 1.3억 이하) 및 순자산 5.11억 이하 필수입니다.');
          }

          const ltvCap = Math.floor((P * 70) / 100);
          const fundAbsCap = 40000;
          const dtiRes = computeMaxPrincipalByDtiOrDsr(annualIncome, existDebt, appliedRatePct, termYears, 60);

          maxAllowedLoanManwon = Math.min(ltvCap, fundAbsCap, dtiRes.maxLoanManwon);
          limitBreakdownBullets = [
            `① LTV 한도 (수도권 70%): ${formatManwon(P)} × 70% = ${formatManwon(ltvCap)}`,
            `② 주택도시기금 신생아 특례 디딤돌 절대 한도 (2025.6.27 이후 현행 기준): 최대 4억 원`,
            dtiRes.unconfirmed
              ? '③ DTI 60% 한도: 연소득 미입력(0) 상태이므로 보류'
              : `③ DTI 60% 소득 역산 한도 (연 가용상환액 ${formatManwon(dtiRes.availAnnualManwon)}): ${formatManwon(dtiRes.maxLoanManwon)}`
          ];
          limitBottleneckNote = `위 3가지 법정 상한 중 최소값인 ${formatManwon(maxAllowedLoanManwon)} 적용`;
        }
      }
    } else if (inputs.loanProduct === 'BOGEUMJARI') {
      if (P > 60000 || (annualIncome > 7000 && annualIncome > 0)) {
        maxAllowedLoanManwon = 0;
        appliedRatePct = Number(inputs.bankRatePct) || 4.05;
        const why = P > 60000 ? '주택가격 6억 원 초과' : '부부합산 소득 7,000만 원 초과';
        rateExplanation = `일반 보금자리론 요건(${why}) 초과로 한도 0원`;
        limitBottleneckNote = why;
        warnings.push(`보금자리론 요건(${why})을 초과합니다.`);
      } else {
        appliedRatePct = Number(inputs.bankRatePct) || 4.05;
        const ltvPct = isRegulated ? 55 : 70;
        const ltvCap = Math.floor((P * ltvPct) / 100);
        const prodCap = 36000;
        const dtiPct = isRegulated ? 50 : 60;
        const dtiRes = computeMaxPrincipalByDtiOrDsr(annualIncome, existDebt, appliedRatePct, termYears, dtiPct);
        maxAllowedLoanManwon = Math.min(ltvCap, prodCap, dtiRes.maxLoanManwon);
        rateExplanation = `한국주택금융공사(HF) 보금자리론 입력 약정금리 연 ${appliedRatePct.toFixed(2)}% 적용`;
        limitBreakdownBullets = [
          `① LTV 한도 (${ltvPct}%): ${formatManwon(ltvCap)}`,
          `② 일반 보금자리론 한도: 3억 6,000만 원`,
          dtiRes.unconfirmed ? `③ DTI ${dtiPct}% 한도: 연소득 미입력` : `③ DTI ${dtiPct}% 한도: ${formatManwon(dtiRes.maxLoanManwon)}`
        ];
        limitBottleneckNote = `보금자리론 최종 한도 ${formatManwon(maxAllowedLoanManwon)}`;
      }
    } else {
      appliedRatePct = Number(inputs.bankRatePct) || 4.25;
      const isFirstTime = inputs.loanProduct === 'BANK_FIRST_TIME';
      const ltvPct = isFirstTime ? 70 : isRegulated ? 40 : 70;
      const ltvCap = Math.floor((P * ltvPct) / 100);
      const priceTierCap = P <= 150000 ? 60000 : P <= 250000 ? 40000 : 20000;
      const stressEvalRatePct = Number((appliedRatePct + 3.0).toFixed(2));
      const dsrRes = computeMaxPrincipalByDtiOrDsr(annualIncome, existDebt, stressEvalRatePct, termYears, 40);

      maxAllowedLoanManwon = Math.min(ltvCap, priceTierCap, dsrRes.maxLoanManwon);

      rateExplanation = `시중은행 예상 약정금리 연 ${appliedRatePct.toFixed(2)}%로 실제 월 이자를 계산하며, 대출한도(DSR 40%) 심사 시에만 스트레스 DSR 3단계 가산금리(+3.00%p → 심사금리 연 ${stressEvalRatePct.toFixed(2)}%)를 적용했습니다.`;
      if (dsrRes.unconfirmed) {
        warnings.push('연소득이 0(미입력)이어서 스트레스 DSR 40% 소득 한도가 반영되지 않았습니다.');
      }
      if (inputs.loanProduct === 'FAM2_DISPOSAL_BANK') {
        warnings.push(
          '처분조건부 주담대 요건: 1건 선매각 + 남은 1건 6개월 내 처분 및 신규주택 전입 약정 조건으로 승인되는 한도입니다.'
        );
      }
      limitBreakdownBullets = [
        `① 지역 LTV 한도 (${regionMeta.shortLabel} ${isRegulated ? '규제기준' : '비규제기준'}${isFirstTime ? '·생애최초' : ''} LTV ${ltvPct}%): ${formatManwon(P)} × ${ltvPct}% = ${formatManwon(ltvCap)}`,
        `② 2025.10.15 대책 시가 구간별 주담대 상한 (${P <= 150000 ? '15억 이하 최대 6억' : P <= 250000 ? '15~25억 이하 최대 4억' : '25억 초과 최대 2억'}): ${formatManwon(priceTierCap)}`,
        dsrRes.unconfirmed
          ? `③ 스트레스 DSR 3단계(DSR 40%, 심사금리 ${stressEvalRatePct.toFixed(2)}%): 연소득 미입력으로 보류`
          : `③ 스트레스 DSR 3단계 한도 (연 가용 원리금 ${formatManwon(dsrRes.availAnnualManwon)} · 심사금리 ${stressEvalRatePct.toFixed(2)}%): ${formatManwon(dsrRes.maxLoanManwon)}`
      ];
      limitBottleneckNote = `위 3가지 금융규제 상한 중 최소값인 ${formatManwon(maxAllowedLoanManwon)} 적용`;
    }

    const customCap = Math.max(0, Number(inputs.customLoanOverride) || 0);
    const actualLoanManwon = customCap > 0 ? Math.min(maxAllowedLoanManwon, customCap, P) : Math.min(maxAllowedLoanManwon, P);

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
        const balAfter60 = Math.max(0, actualLoanManwon - firstMonthPrincipalManwon * 59);
        avg5YrMonthlyInterestManwon = ((actualLoanManwon + balAfter60) / 2) * monthlyRate;
      } else {
        const factor = Math.pow(1 + monthlyRate, nMonths);
        firstMonthPaymentManwon = (actualLoanManwon * (monthlyRate * factor)) / (factor - 1);
        firstMonthPrincipalManwon = firstMonthPaymentManwon - firstMonthInterestManwon;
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

    const incheonSubsidyEligible =
      STATE.unlockedProfile.profileId === 'family1' &&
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
     5. UI RENDERING FUNCTIONS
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
        ${m.tag ? `<span class="profile-tag">${esc(m.tag)}</span>` : ''}
        <div class="profile-desc">${esc(m.desc)}</div>
        <div class="profile-lock-pill">간단 비밀번호 입력</div>
      </div>
    `
      )
      .join('');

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
    $('modalProfileName').textContent = `${meta.name} 입장`;
    $('modalProfileDesc').textContent = '전달받으신 해당 섹션의 간단 비밀번호를 입력해 주세요.';
    $('pinErrorBox').textContent = '';
    $('profilePinInput').value = '';
    $('profilePinInput').type = 'password';
    $('togglePinVisBtn').textContent = '보기';

    $('pinModalBackdrop').classList.remove('hidden');
    setTimeout(() => $('profilePinInput').focus(), 60);
  }

  function closePinModal() {
    $('pinModalBackdrop').classList.add('hidden');
  }

  function openChangePinModal() {
    const p = STATE.unlockedProfile;
    if (!p) return;
    const isAdmin = Boolean(p.auditConfig && p.auditConfig.isAdmin);
    const sel = $('changePinTargetSelect');
    if (isAdmin) {
      sel.innerHTML = `
        <option value="owner">jjh (관리자 마스터 비밀번호)</option>
        <option value="family1">jjs 섹션 (인천 신생아·신혼부부)</option>
        <option value="family2">so, ih 섹션 (경기 실거주·매매)</option>
      `;
      sel.value = 'owner';
    } else {
      const label = p.profileId === 'family1' ? 'jjs 섹션' : 'so, ih 섹션';
      sel.innerHTML = `<option value="${esc(p.profileId)}">${esc(label)}</option>`;
      sel.value = p.profileId;
    }
    $('currentPinVerifyInput').value = '';
    $('newPinInput').value = '';
    $('newPinConfirmInput').value = '';
    $('changePinMsgBox').style.color = '#b91c1c';
    $('changePinMsgBox').textContent = '';
    $('changePinModalBackdrop').classList.remove('hidden');
    setTimeout(() => $('currentPinVerifyInput').focus(), 60);
  }

  function closeChangePinModal() {
    $('changePinModalBackdrop').classList.add('hidden');
  }

  function getActiveRankedRegions() {
    return STATE.regionOrder.filter((rk) => !STATE.disabledRegions.has(rk));
  }

  function getRegionRankNumber(regKey) {
    const active = getActiveRankedRegions();
    const idx = active.indexOf(regKey);
    return idx >= 0 ? idx + 1 : 99;
  }

  function renderNoticeBoard() {
    const p = STATE.unlockedProfile;
    $('noticeCardsContainer').innerHTML = (p.notices || [])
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
  }

  function renderRegionRankEditor() {
    const p = STATE.unlockedProfile;
    const regMap = new Map((p.dataset.regions || []).map((r) => [r.key, r]));
    const counts = (p.dataset.summary && p.dataset.summary.regionCounts) || {};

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
              <button type="button" class="rank-btn" data-act="up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>▲</button>
              <button type="button" class="rank-btn" data-act="down" data-idx="${idx}" ${idx === STATE.regionOrder.length - 1 ? 'disabled' : ''}>▼</button>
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

  const BASE_MONTHLY_FIELDS = [
    { key: 'mgmtFee', label: '③ 아파트 공용관리비 (경비·청소·승강기 등)', defaultVal: 20 },
    { key: 'utilities', label: '④ 세대 전기 · 수도 · 도시가스/난방비', defaultVal: 14 },
    { key: 'repairReserve', label: '⑤ 장기수선충당금 (소유자 부담분)', defaultVal: 3 },
    { key: 'propertyTaxMonthly', label: '⑥ 보유세(재산세·도시지역분) 월 환산 예상액', defaultVal: 4.5 },
    { key: 'internetParkingEtc', label: '⑦ 통신(인터넷/TV) · 추가주차 · 생활예비비', defaultVal: 6 }
  ];

  function populateCalculatorDefaults() {
    const p = STATE.unlockedProfile;
    const d = p.calculatorDefaults || {};
    const regSelect = $('calcRegionKey');
    regSelect.innerHTML =
      (p.dataset.regions || []).map((r) => `<option value="${esc(r.key)}">${esc(r.label)}</option>`).join('') +
      `<option value="gyeonggi_etc">경기 기타 수도권 권역 (의정부·평택·시흥·의왕·군포 등)</option>`;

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

    $('onlyDidimdolCheck').checked = p.profileId === 'family1';
    $('onlyAffordableCheck').checked = p.profileId === 'family1' || p.profileId === 'family2';

    renderMonthlyExpenseInputs(d.monthlyItems || {});
  }

  function renderMonthlyExpenseInputs(defaultsObj) {
    const wrap = $('monthlyExpenseRows');
    const fixedHtml =
      `
      <div class="monthly-row auto-row">
        <span><b>① 월 은행 대출 이자금</b> (1회차 기준 · 자동계산)</span>
        <input type="number" id="autoRowInterest" readonly tabindex="-1" />
        <span style="font-size:11.5px; color:var(--text-muted);">만 원</span>
      </div>
      <div class="monthly-row auto-row">
        <span><b>② 월 대출 원금 상환액</b> (내 자산 적립분 · 자동계산)</span>
        <input type="number" id="autoRowPrincipal" readonly tabindex="-1" />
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
        STATE.floatingCalc.livingMonthlyOverride = null;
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
        STATE.floatingCalc.livingMonthlyOverride = null;
        const i = Number(btn.getAttribute('data-delcustom'));
        STATE.customExpenses.splice(i, 1);
        saveProfilePrefs();
        renderMonthlyExpenseInputs(readBaseMonthlyFieldValues());
        renderCalculatorResults();
      });
    });
  }

  function computeMainNonLoanMonthlySum() {
    const baseMonthly = readBaseMonthlyFieldValues();
    const sum =
      Object.values(baseMonthly).reduce((a, b) => a + b, 0) +
      STATE.customExpenses.reduce((a, c) => a + (Number(c.val) || 0), 0);
    return Number(sum.toFixed(1));
  }

  function getEffectiveLivingMonthlySum() {
    if (STATE.floatingCalc.livingMonthlyOverride !== null && Number.isFinite(STATE.floatingCalc.livingMonthlyOverride)) {
      return Math.max(0, Number(STATE.floatingCalc.livingMonthlyOverride.toFixed(1)));
    }
    return computeMainNonLoanMonthlySum();
  }

  function inferSubscriptionRegulated(subItem) {
    const rk = subItem.regionKey || '';
    const addr = `${subItem.region || ''} ${subItem.title || ''} ${subItem.supplyLocation || ''}`;
    if (rk === 'incheon' || rk === 'gimpo' || rk === 'gyeonggi_etc') return false;
    if (rk === 'yongin') {
      return /수지구|기흥구|풍덕천|죽전|성복|신봉|동천|보정|구갈|신갈/.test(addr);
    }
    if (rk === 'dongtan') {
      if (/향남|봉담|남양|우정|팔탄|마도|송산|병점/.test(addr)) return false;
      return true;
    }
    if (['seoul', 'hanam', 'seongnam', 'gwangmyeong'].includes(rk)) return true;
    return false;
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
    $('manualRateGroup').classList.toggle(
      'hidden',
      isDidimdol || inputs.loanProduct === 'NO_LOAN' || inputs.loanProduct === 'FAM2_KEEP_NO_LOAN'
    );

    const res = runFullZeroGuessCalculation(inputs);

    if ($('autoRowInterest')) $('autoRowInterest').value = res.firstMonthInterestManwon.toFixed(1);
    if ($('autoRowPrincipal')) $('autoRowPrincipal').value = res.firstMonthPrincipalManwon.toFixed(1);

    const baseMonthly = readBaseMonthlyFieldValues();
    const nonLoanMonthlySum =
      Object.values(baseMonthly).reduce((a, b) => a + b, 0) +
      STATE.customExpenses.reduce((a, c) => a + (Number(c.val) || 0), 0);
    const totalMonthlyOutflow = Number((res.firstMonthPaymentManwon + nonLoanMonthlySum).toFixed(1));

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

    const total = Math.max(1, res.grandTotalNeededManwon);
    const loanPct = Number(((res.actualLoanManwon / total) * 100).toFixed(1));
    const coveredEquity = Math.min(res.ownCashManwon, res.requiredOwnCashManwon);
    const equityPct = Number(((coveredEquity / total) * 100).toFixed(1));
    const shortManwon = Math.max(0, res.requiredOwnCashManwon - res.ownCashManwon);
    const shortPct = Number(((shortManwon / total) * 100).toFixed(1));
    const priceLtvActual = res.priceManwon > 0 ? ((res.actualLoanManwon / res.priceManwon) * 100).toFixed(1) : '0.0';

    $('resTotalCostText').textContent = formatManwon(res.grandTotalNeededManwon);
    $('resRatioBar').innerHTML = `
      <div class="ratio-seg-equity" style="width:${equityPct}%;"></div>
      <div class="ratio-seg-loan" style="width:${loanPct}%;"></div>
      ${shortPct > 0 ? `<div class="ratio-seg-short" style="width:${shortPct}%;"></div>` : ''}
    `;
    $('resRatioLegend').innerHTML = `
      <span>■ 내 현금 투입: <b>${formatManwon(coveredEquity)} (${equityPct}%)</b></span>
      <span style="color:var(--accent);">■ 은행 대출금: <b>${formatManwon(res.actualLoanManwon)} (총비용의 ${loanPct}% · 매매가의 ${priceLtvActual}%)</b></span>
      ${shortManwon > 0 ? `<span style="color:#b91c1c;">■ 부족 현금: <b>${formatManwon(shortManwon)} (${shortPct}%)</b></span>` : ''}
    `;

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
        ? `월 원리금 ${res.firstMonthPaymentManwon.toFixed(1)}만 (원금 ${res.firstMonthPrincipalManwon.toFixed(1)}만 · 5년평균이자 ${res.avg5YrMonthlyInterestManwon.toFixed(1)}만)`
        : '원리금 상환 없음';
    $('resTotalMonthlyOutflow').textContent = `월 ${totalMonthlyOutflow.toFixed(1)}만 원`;
    $('resTotalMonthlyBreakdown').textContent = `원리금 ${res.firstMonthPaymentManwon.toFixed(1)}만 + 관리·공과·세금·기타 ${nonLoanMonthlySum.toFixed(1)}만`;

    const incBox = $('incheonSubsidyNotice');
    if (res.incheonSubsidy.eligible) {
      incBox.classList.remove('hidden');
      incBox.innerHTML = `
        💡 <b>[인천시 아이(i)+ 집드림 '1.0 대출' 추가 이자지원 중복 가능 대상]</b><br/>
        인천시 소재 · 6억 이하 · 전용 85㎡ 이하 · 부부소득 1.3억 이하(2025년 이후 출생 자녀) 충족 시, 위 은행 약정이자와 별도로 인천주거포털 공고 신청을 통해 대출잔액 3억 한도(${formatManwon(res.incheonSubsidy.coveredPrincipal)}) 기준 <b>1자녀 연 0.4%~0.8%p(월 약 ${res.incheonSubsidy.estMonthlyMin}~${res.incheonSubsidy.estMonthlyMax}만 원, 최대 5년간)</b> 이자 환급 지원이 가능합니다.
      `;
    } else {
      incBox.classList.add('hidden');
    }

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

    $('acqBreakdownTbody').innerHTML = `
      <tr><td>주택 매매가(또는 분양가)</td><td><b>${formatManwon(res.priceManwon)}</b></td><td>전용 ${res.exclusiveM2}㎡ · ${esc(res.regionMeta.shortLabel)}</td></tr>
      <tr><td>취득세 + 지방교육세 + 농특세 (감면 반영 후)</td><td><b>${formatManwonDetailed(res.taxes.totalTaxManwon)}</b></td><td>산출취득세 ${res.taxes.rawAcqTaxManwon}만 - 감면 ${res.taxes.exemptionManwon}만 + 부가세 ${(res.taxes.localEduTaxManwon + res.taxes.ruralTaxManwon).toFixed(1)}만</td></tr>
      <tr><td>공인중개사 중개보수 (상한 + VAT 10%)</td><td><b>${formatManwonDetailed(res.taxes.totalBrokerManwon)}</b></td><td>${inputs.dealMode === 'SUBSCRIPTION' ? '분양 직계약 0원' : `법정 상한요율 ${res.taxes.brokerRatePct}% 기준`}</td></tr>
      <tr><td>정부 전자수입인지세 (인지세법 고정액)</td><td><b>${formatManwonDetailed(res.taxes.stampTaxManwon)}</b></td><td>${res.priceManwon > 10000 && res.priceManwon <= 100000 ? '1억 초과~10억 이하 법정 15만 원' : res.priceManwon > 100000 ? '10억 초과 법정 35만 원' : '1억 이하 비과세'}</td></tr>
      <tr><td>등기신청수수료 · 법무사 · 국민주택채권 할인 예비비</td><td><b>${formatManwonDetailed(res.taxes.regLegalReserveManwon)}</b></td><td>⚠️ 미확정 추정예비비 (당일 채권할인율·셀프등기 시 절감)</td></tr>
    `;

    $('basisMemosContainer').innerHTML = `
      <details class="basis-memo">
        <summary>📌 [메모 1] 왜 대출금리가 연 ${res.appliedRatePct.toFixed(2)}%로 적용되었나요? (금리 근거 보기)</summary>
        <div class="basis-body">
          <p><b>적용 결과:</b> <code>연 ${res.appliedRatePct.toFixed(2)}%</code> (월 이율 <code>${(res.appliedRatePct / 12).toFixed(4)}%</code>)</p>
          <ul>
            <li><b>금리 결정 근거:</b> ${esc(res.rateExplanation)}</li>
            <li><b>거짓·추측 방지 원칙:</b> 신생아 특례 디딤돌은 국토교통부 주택도시기금 공식 소득×만기 고시표와 선택 우대항목만 반영했으며, 시중은행 주담대는 입력하신 약정금리를 그대로 사용했습니다.</li>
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
            <li><b>전자수입인지세(확정 법정액):</b> 「인지세법」 제3조제1항제1호 기준 <code>${res.taxes.stampTaxManwon}만 원</code> (주담대 5천만 초과 시 대출 인지세 본인부담 3.5만 원 별도 가능)</li>
            <li><b>등기·채권 예비비(${res.taxes.regLegalReserveManwon}만 원 — 미확정 항목 고지):</b> 개별 호실 공시가격 및 잔금일 국민주택채권 할인율에 따라 달라지므로 추정 확정치로 속이지 않고 보수적 예비비로 분리 표기했습니다.</li>
          </ul>
        </div>
      </details>

      <details class="basis-memo">
        <summary>📌 [메모 5] 첫 달 이자(${res.firstMonthInterestManwon.toFixed(1)}만 원) 및 월 총비용(${totalMonthlyOutflow.toFixed(1)}만 원) 수학 공식</summary>
        <div class="basis-body">
          <ul>
            <li><b>첫 달 은행 이자 산식:</b> <code>대출원금 ${res.actualLoanManwon.toLocaleString()}만 원 × (연 ${res.appliedRatePct.toFixed(2)}% ÷ 12개월) = 월 ${res.firstMonthInterestManwon.toFixed(2)}만 원</code></li>
            <li><b>상환방식(${inputs.repayMethod === 'EQUAL_PRINCIPAL' ? '원금균등분할' : '원리금균등분할'} · ${res.nMonths}개월):</b> 첫 달 원금 <code>${res.firstMonthPrincipalManwon.toFixed(2)}만 원</code> + 첫 달 이자 <code>${res.firstMonthInterestManwon.toFixed(2)}만 원</code> = 월 원리금 <code>${res.firstMonthPaymentManwon.toFixed(2)}만 원</code> (초기 5년 월평균 이자 약 <code>${res.avg5YrMonthlyInterestManwon.toFixed(1)}만 원</code>)</li>
            <li><b>비대출 월 주거·생활비 합산:</b> 입력하신 관리비·공과금·수선충당금·보유세·기타 합계 <code>${nonLoanMonthlySum.toFixed(1)}만 원</code>을 더하여 총 <code>월 ${totalMonthlyOutflow.toFixed(1)}만 원</code>이 산출되었습니다.</li>
          </ul>
        </div>
      </details>
    `;

    renderSalesTab(inputs);
    renderSubscriptionsTab(inputs);
    refreshFloatingCalcDisplay();
  }

  /* ========================================================================
     5B. SCROLL-FOLLOWING COLLAPSIBLE FLOATING AUTO-CALCULATOR & COMPARE TRAY
     ======================================================================== */
  function isCardInCompareList(cardId) {
    if (!cardId) return false;
    return STATE.compareList.some((x) => x.cardId === cardId);
  }

  function refreshCompareCardButtonsOnly() {
    document.querySelectorAll('button[data-togglecmp]').forEach((btn) => {
      const cid = btn.getAttribute('data-togglecmp');
      const inCmp = isCardInCompareList(cid);
      btn.classList.toggle('in-compare', inCmp);
      btn.textContent = inCmp ? '✓ 비교담김' : '+ 비교담기';
    });
  }

  function flashButtonSaved(btnEl, origText) {
    if (!btnEl) return;
    btnEl.textContent = '✓ 저장됨';
    setTimeout(() => {
      btnEl.textContent = origText;
    }, 950);
  }

  function upsertCompareEntry(entry) {
    if (!entry || !entry.cmpKey) return;
    const idx = STATE.compareList.findIndex((x) => x.cmpKey === entry.cmpKey);
    if (idx >= 0) {
      STATE.compareList[idx] = entry;
    } else {
      STATE.compareList.push(entry);
      if (STATE.compareList.length > 25) {
        STATE.compareList = STATE.compareList.slice(STATE.compareList.length - 25);
      }
    }
    STATE.compareTrayCollapsed = false;
    if (STATE.floatingCalc.viewState === 'closed') {
      setFloatingViewState('folded');
    }
    saveProfilePrefs();
    renderFloatingCompareTray();
    refreshCompareCardButtonsOnly();
  }

  function removeCompareEntry(cmpKey) {
    STATE.compareList = STATE.compareList.filter((x) => x.cmpKey !== cmpKey);
    saveProfilePrefs();
    renderFloatingCompareTray();
    refreshCompareCardButtonsOnly();
  }

  function clearAllCompareEntries() {
    STATE.compareList = [];
    saveProfilePrefs();
    renderFloatingCompareTray();
    refreshCompareCardButtonsOnly();
  }

  function toggleCardInCompareList(kind, item) {
    if (!item) return;
    if (isCardInCompareList(item.id)) {
      STATE.compareList = STATE.compareList.filter((x) => x.cardId !== item.id);
      saveProfilePrefs();
      renderFloatingCompareTray();
      refreshCompareCardButtonsOnly();
      return;
    }

    if (kind === 'SALE') {
      upsertCompareEntry({
        cmpKey: `SALE::${item.id}`,
        cardId: item.id,
        mode: 'SALE',
        badgeLabel: '매매',
        title: `${item.complexName} (${item.exclusiveM2}㎡)`,
        regionKey: item.regionKey,
        regulatedOverride: typeof item.regulated === 'boolean' ? item.regulated : null,
        priceManwon: item.priceManwon,
        exclusiveM2: item.exclusiveM2 || 84,
        selectedTypeIdx: 0
      });
    } else if (kind === 'SUB') {
      const pTypes = Array.isArray(item.priceTypes) ? item.priceTypes : [];
      let defaultIdx = 0;
      if (pTypes.length > 0 && item.representativeType) {
        const foundIdx = pTypes.findIndex(
          (t) => t.shortType === item.representativeType && t.priceManwon === item.representativePriceManwon
        );
        if (foundIdx >= 0) defaultIdx = foundIdx;
      }
      const chosen = pTypes[defaultIdx] || null;
      const typeTag = chosen ? chosen.shortType : item.representativeType || '대표';
      const priceVal = chosen && chosen.priceManwon > 0 ? chosen.priceManwon : item.representativePriceManwon || 50000;
      const m2Val = chosen && chosen.exclusiveM2 ? chosen.exclusiveM2 : item.representativeM2 || 84;

      upsertCompareEntry({
        cmpKey: `SUB::${item.id}::${typeTag}`,
        cardId: item.id,
        mode: 'SUBSCRIPTION',
        badgeLabel: '청약',
        title: `${item.title} (${typeTag})`,
        regionKey: item.regionKey || 'dongtan',
        regulatedOverride: inferSubscriptionRegulated(item),
        priceManwon: priceVal,
        exclusiveM2: m2Val,
        selectedTypeIdx: defaultIdx
      });
    } else if (kind === 'RENTAL') {
      const rTypes = Array.isArray(item.rentalTypes) ? item.rentalTypes : [];
      const rt0 = rTypes[0] || null;
      upsertCompareEntry({
        cmpKey: `RENT::${item.id}`,
        cardId: item.id,
        mode: 'RENTAL',
        badgeLabel: '임대',
        title: item.title,
        rentDepositManwon: rt0 ? rt0.depositManwon : 5000,
        rentMonthlyManwon: rt0 ? rt0.monthlyRentManwon : 18,
        rentLoanRatePct: 2.5,
        rentLivingManwon: 22,
        selectedTypeIdx: 0
      });
    }
  }

  function addCurrentFloatingToCompare(triggerBtn) {
    const fc = STATE.floatingCalc;
    if (fc.mode === 'RENTAL') {
      const dep = Math.max(0, Number($('fcRentDepositInput').value) || 0);
      const mRent = Math.max(0, Number($('fcRentMonthlyInput').value) || 0);
      const rate = Math.max(0, Number($('fcRentRateInput').value) || 2.5);
      const liv = Math.max(0, Number($('fcRentLivingInput').value) || 22);
      const titleStr = fc.itemTitle || `임대 시뮬레이션 (보증금 ${formatManwon(dep)})`;
      const key = fc.activeCardId ? `RENT::${fc.activeCardId}::${dep}-${mRent}` : `RENT::CUSTOM::${dep}-${mRent}`;
      upsertCompareEntry({
        cmpKey: key,
        cardId: fc.activeCardId || '',
        mode: 'RENTAL',
        badgeLabel: '임대',
        title: titleStr,
        rentDepositManwon: dep,
        rentMonthlyManwon: mRent,
        rentLoanRatePct: rate,
        rentLivingManwon: liv,
        selectedTypeIdx: fc.selectedTypeIdx || 0
      });
      if (triggerBtn) flashButtonSaved(triggerBtn, triggerBtn.getAttribute('data-origlabel') || '+ 비교저장');
      return;
    }

    const mainInputs = readCurrentCalculatorInputs();
    const effMode = fc.activeCardId ? fc.mode : mainInputs.dealMode;
    const effReg = fc.activeCardId && fc.regionKey ? fc.regionKey : mainInputs.regionKey;
    const effM2 = fc.activeCardId && fc.exclusiveM2 ? fc.exclusiveM2 : mainInputs.exclusiveM2;
    const pTypes = fc.priceTypes || [];
    const curType = effMode === 'SUBSCRIPTION' && pTypes[fc.selectedTypeIdx] ? pTypes[fc.selectedTypeIdx] : null;
    const typeLabel = curType ? curType.shortType : `${Math.round(effM2)}㎡`;
    const baseTitle =
      fc.activeCardId && fc.itemTitle
        ? `${fc.itemTitle} (${typeLabel})`
        : `${effMode === 'SUBSCRIPTION' ? '직접입력 청약' : '직접입력 매매'} (${formatManwon(mainInputs.priceManwon)} · ${typeLabel})`;
    const cmpKey = fc.activeCardId
      ? `${effMode}::${fc.activeCardId}::${typeLabel}::${mainInputs.priceManwon}`
      : `CUSTOM::${effMode}::${effReg}::${mainInputs.priceManwon}::${Math.round(effM2)}`;

    upsertCompareEntry({
      cmpKey,
      cardId: fc.activeCardId || '',
      mode: effMode,
      badgeLabel: effMode === 'SUBSCRIPTION' ? '청약' : '매매',
      title: baseTitle,
      regionKey: effReg,
      regulatedOverride: fc.activeCardId ? fc.regulatedOverride : null,
      priceManwon: mainInputs.priceManwon,
      exclusiveM2: effM2,
      selectedTypeIdx: fc.selectedTypeIdx || 0
    });
    if (triggerBtn) flashButtonSaved(triggerBtn, triggerBtn.getAttribute('data-origlabel') || '+ 비교저장');
  }

  function loadCompareEntryIntoCalculator(entry) {
    if (!entry || !STATE.unlockedProfile) return;
    const ds = STATE.unlockedProfile.dataset || {};

    if (entry.mode === 'RENTAL') {
      const foundRent = entry.cardId && (ds.publicRentals || []).find((x) => x.id === entry.cardId);
      if (foundRent) {
        openFloatingCalcForRental(foundRent);
      } else {
        STATE.floatingCalc.mode = 'RENTAL';
        STATE.floatingCalc.activeCardId = '';
        STATE.floatingCalc.itemTitle = entry.title;
        STATE.floatingCalc.itemSub = '저장된 임대 비교 항목';
      }
      $('fcRentDepositInput').value = entry.rentDepositManwon ?? 5000;
      $('fcRentMonthlyInput').value = entry.rentMonthlyManwon ?? 18;
      $('fcRentRateInput').value = entry.rentLoanRatePct ?? 2.5;
      $('fcRentLivingInput').value = entry.rentLivingManwon ?? 22;
      setFloatingViewState('expanded');
      refreshFloatingCalcDisplay();
      return;
    }

    if (entry.mode === 'SUBSCRIPTION' && entry.cardId) {
      const foundSub = (ds.subscriptions || []).find((x) => x.id === entry.cardId);
      if (foundSub) {
        openFloatingCalcForSubscription(foundSub);
        if (typeof entry.selectedTypeIdx === 'number' && (foundSub.priceTypes || [])[entry.selectedTypeIdx]) {
          STATE.floatingCalc.selectedTypeIdx = entry.selectedTypeIdx;
        }
        $('calcPriceManwon').value = entry.priceManwon;
        $('calcExclusiveM2').value = Number((entry.exclusiveM2 || 84).toFixed(2));
        renderCalculatorResults();
        return;
      }
    }

    if (entry.mode === 'SALE' && entry.cardId) {
      const foundSale = (ds.saleListings || []).find((x) => x.id === entry.cardId);
      if (foundSale) {
        openFloatingCalcForSale(foundSale);
        $('calcPriceManwon').value = entry.priceManwon;
        renderCalculatorResults();
        return;
      }
    }

    // Custom saved simulation
    STATE.floatingCalc.mode = entry.mode || 'SALE';
    STATE.floatingCalc.activeCardId = '';
    STATE.floatingCalc.itemTitle = entry.title;
    STATE.floatingCalc.itemSub = '비교 리스트에서 불러온 항목';
    STATE.floatingCalc.regionKey = entry.regionKey || 'dongtan';
    STATE.floatingCalc.exclusiveM2 = entry.exclusiveM2 || 84;
    STATE.floatingCalc.priceTypes = [];
    $('calcDealMode').value = entry.mode === 'SUBSCRIPTION' ? 'SUBSCRIPTION' : 'SALE';
    if ($('calcRegionKey').querySelector(`option[value="${STATE.floatingCalc.regionKey}"]`)) {
      $('calcRegionKey').value = STATE.floatingCalc.regionKey;
    }
    $('calcPriceManwon').value = entry.priceManwon || 50000;
    $('calcExclusiveM2').value = entry.exclusiveM2 || 84;
    setFloatingViewState('expanded');
    renderCalculatorResults();
  }

  function renderFloatingCompareTray() {
    const tray = $('fcCompareTray');
    if (!tray || !STATE.unlockedProfile) return;

    const list = STATE.compareList || [];
    $('fcCompareCount').textContent = String(list.length);
    if ($('fcLauncherCount')) $('fcLauncherCount').textContent = String(list.length);

    const viewState = STATE.floatingCalc.viewState;
    if (viewState === 'closed') {
      tray.classList.add('hidden');
      return;
    }
    // Always show above folded popup; when expanded, show whenever there is at least 1 saved comparison item
    if (viewState === 'expanded' && list.length === 0) {
      tray.classList.add('hidden');
      return;
    }
    tray.classList.remove('hidden');

    $('fcTrayClearBtn').classList.toggle('hidden', list.length === 0);
    tray.classList.toggle('tray-body-collapsed', Boolean(STATE.compareTrayCollapsed));
    $('fcCompareListBody').classList.toggle('hidden', Boolean(STATE.compareTrayCollapsed));
    $('fcTrayToggleBodyBtn').textContent = STATE.compareTrayCollapsed ? '리스트 펼치기▴' : '리스트 접기▾';

    const bodyEl = $('fcCompareListBody');
    if (list.length === 0) {
      bodyEl.innerHTML = `
        <div class="fc-compare-empty">
          비교하고 싶은 청약·매물 카드의 <b>[+ 비교담기]</b> 또는 우측 위 <b>[+ 현재항목 추가]</b>를 누르면 이 팝업창 위에 리스트로 저장되어 한눈에 월 지출을 비교하실 수 있습니다.
        </div>
      `;
      return;
    }

    const baseInputs = readCurrentCalculatorInputs();
    const livingMonthly = getEffectiveLivingMonthlySum();

    bodyEl.innerHTML = list
      .map((entry, idx) => {
        let priceText = '';
        let reqCashText = '';
        let monthlyText = '';
        let intText = '';

        if (entry.mode === 'RENTAL') {
          const dep = Number(entry.rentDepositManwon) || 0;
          const own = Number(baseInputs.ownCashManwon) || 0;
          const mRent = Number(entry.rentMonthlyManwon) || 0;
          const rate = Number(entry.rentLoanRatePct) || 2.5;
          const liv = Number(entry.rentLivingManwon) || 22;
          const loanNeed = Math.max(0, dep - own);
          const mInt = Number(((loanNeed * (rate / 100)) / 12).toFixed(1));
          const totM = Number((mInt + mRent + liv).toFixed(1));
          priceText = `보증금 ${formatManwon(dep)}`;
          reqCashText = `임대료 ${mRent.toFixed(1)}만`;
          monthlyText = `월 ${totM.toFixed(1)}만 원`;
          intText = `이자 ${mInt.toFixed(1)}만`;
        } else {
          let sim = runFullZeroGuessCalculation(
            Object.assign({}, baseInputs, {
              dealMode: entry.mode === 'SUBSCRIPTION' ? 'SUBSCRIPTION' : 'SALE',
              regionKey: entry.regionKey || baseInputs.regionKey,
              regulatedOverride: typeof entry.regulatedOverride === 'boolean' ? entry.regulatedOverride : null,
              priceManwon: entry.priceManwon || 50000,
              exclusiveM2: entry.exclusiveM2 || 84,
              customLoanOverride: 0
            })
          );
          if (
            (baseInputs.loanProduct === 'NEWBORN_DIDIMDOL' &&
              ((entry.priceManwon || 0) > 90000 || (entry.exclusiveM2 || 84) > 85.0)) ||
            (baseInputs.loanProduct === 'BOGEUMJARI' && (entry.priceManwon || 0) > 60000)
          ) {
            sim = runFullZeroGuessCalculation(
              Object.assign({}, baseInputs, {
                dealMode: entry.mode === 'SUBSCRIPTION' ? 'SUBSCRIPTION' : 'SALE',
                loanProduct: 'BANK_MORTGAGE',
                regionKey: entry.regionKey || baseInputs.regionKey,
                regulatedOverride: typeof entry.regulatedOverride === 'boolean' ? entry.regulatedOverride : null,
                priceManwon: entry.priceManwon || 50000,
                exclusiveM2: entry.exclusiveM2 || 84,
                customLoanOverride: 0
              })
            );
          }
          const totM = Number((sim.firstMonthPaymentManwon + livingMonthly).toFixed(1));
          priceText = formatManwon(entry.priceManwon);
          reqCashText = `필요현금 ${formatManwon(sim.requiredOwnCashManwon)}`;
          monthlyText = `월 ${totM.toFixed(1)}만 원`;
          intText = `이자 ${sim.firstMonthInterestManwon.toFixed(1)}만`;
        }

        const isCurrent = Boolean(entry.cardId) && STATE.floatingCalc.activeCardId === entry.cardId;

        return `
          <div class="fc-compare-row ${isCurrent ? 'is-active-cmp' : ''}">
            <div class="fc-cmp-main" data-loadcmp="${idx}" title="클릭하면 계산기 팝업에 상세 불러오기">
              <div class="fc-cmp-top">
                <span class="fc-cmp-badge">${esc(entry.badgeLabel || '비교')}</span>
                <span class="fc-cmp-name">${idx + 1}. ${esc(entry.title)}</span>
              </div>
              <div class="fc-cmp-meta">
                <span>${esc(priceText)}</span>
                <span>·</span>
                <span>${esc(reqCashText)}</span>
                <span>·</span>
                <span class="fc-cmp-monthly">${esc(monthlyText)}</span>
                <span>(${esc(intText)})</span>
              </div>
            </div>
            <button type="button" class="fc-cmp-del" data-delcmp="${idx}" title="이 항목 삭제" aria-label="비교 항목 삭제">✕ 삭제</button>
          </div>
        `;
      })
      .join('');

    bodyEl.querySelectorAll('[data-loadcmp]').forEach((el) => {
      el.addEventListener('click', () => {
        const i = Number(el.getAttribute('data-loadcmp'));
        if (STATE.compareList[i]) loadCompareEntryIntoCalculator(STATE.compareList[i]);
      });
    });

    bodyEl.querySelectorAll('button[data-delcmp]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const i = Number(btn.getAttribute('data-delcmp'));
        if (STATE.compareList[i]) removeCompareEntry(STATE.compareList[i].cmpKey);
      });
    });
  }

  function setFloatingViewState(nextState) {
    const dock = $('floatingCalcDock');
    if (!dock) return;
    STATE.floatingCalc.viewState = nextState;
    dock.classList.toggle('is-folded', nextState === 'folded');
    dock.classList.toggle('is-closed', nextState === 'closed');

    $('fcLauncherBtn').classList.toggle('hidden', nextState !== 'closed');
    $('fcFoldedBar').classList.toggle('hidden', nextState !== 'folded');
    $('fcExpandedPanel').classList.toggle('hidden', nextState !== 'expanded');

    if (nextState !== 'expanded' && STATE.floatingCalc.customPos) {
      dock.style.left = '';
      dock.style.top = '';
      dock.style.right = '';
      dock.style.bottom = '';
    } else if (nextState === 'expanded' && STATE.floatingCalc.customPos) {
      applyFloatingCustomPosition(STATE.floatingCalc.customPos.left, STATE.floatingCalc.customPos.top);
    }
    renderFloatingCompareTray();
  }

  function resetFloatingPositionToCorner() {
    STATE.floatingCalc.customPos = null;
    const dock = $('floatingCalcDock');
    if (dock) {
      dock.style.left = '';
      dock.style.top = '';
      dock.style.right = '';
      dock.style.bottom = '';
    }
    const rst = $('fcResetPosBtn');
    if (rst) rst.classList.add('hidden');
  }

  function applyFloatingCustomPosition(rawLeft, rawTop) {
    const dock = $('floatingCalcDock');
    if (!dock || window.innerWidth <= 600) return;
    const rect = dock.getBoundingClientRect();
    const w = rect.width || 416;
    const h = Math.min(rect.height || 520, window.innerHeight - 24);
    const clampedLeft = Math.max(8, Math.min(window.innerWidth - w - 8, Math.round(rawLeft)));
    const clampedTop = Math.max(8, Math.min(window.innerHeight - Math.min(h, 140) - 8, Math.round(rawTop)));
    STATE.floatingCalc.customPos = { left: clampedLeft, top: clampedTop };
    dock.style.left = `${clampedLeft}px`;
    dock.style.top = `${clampedTop}px`;
    dock.style.right = 'auto';
    dock.style.bottom = 'auto';
    const rst = $('fcResetPosBtn');
    if (rst) rst.classList.remove('hidden');
  }

  function updateActiveCardHighlight() {
    const activeId = STATE.floatingCalc.activeCardId || '';
    document.querySelectorAll('.item-card[data-calcitem]').forEach((el) => {
      el.classList.toggle('active-calc-card', Boolean(activeId) && el.getAttribute('data-calcitem') === activeId);
    });
  }

  function openFloatingCalcForSubscription(subItem) {
    if (!subItem) return;
    const fc = STATE.floatingCalc;
    fc.mode = 'SUBSCRIPTION';
    fc.activeCardId = subItem.id;
    fc.itemTitle = subItem.title;
    fc.itemSub = [subItem.org, subItem.supplyLocation || subItem.region, subItem.moveInYm ? `입주예정 ${subItem.moveInYm}` : '']
      .filter(Boolean)
      .join(' · ');
    fc.regionKey = subItem.regionKey || 'dongtan';
    fc.regulatedOverride = inferSubscriptionRegulated(subItem);
    fc.priceConfirmed = Boolean(subItem.priceConfirmed);
    fc.priceSourceNote = subItem.priceSourceNote || '모집공고문 기준';
    fc.officialUrl = subItem.noticePdfUrl || subItem.url || '';

    const pTypes = Array.isArray(subItem.priceTypes) ? subItem.priceTypes : [];
    fc.priceTypes = pTypes;

    let defaultIdx = 0;
    if (pTypes.length > 0 && subItem.representativeType) {
      const idx = pTypes.findIndex(
        (t) => t.shortType === subItem.representativeType && t.priceManwon === subItem.representativePriceManwon
      );
      if (idx >= 0) defaultIdx = idx;
    }
    fc.selectedTypeIdx = defaultIdx;

    const chosenType = pTypes[defaultIdx] || null;
    const targetPrice = chosenType && chosenType.priceManwon > 0 ? chosenType.priceManwon : subItem.representativePriceManwon || 50000;
    const targetM2 = chosenType && chosenType.exclusiveM2 ? chosenType.exclusiveM2 : subItem.representativeM2 || 84;
    fc.exclusiveM2 = targetM2;

    // Sync into main calculator inputs so all calculations share one source of truth
    $('calcDealMode').value = 'SUBSCRIPTION';
    if ($('calcRegionKey').querySelector(`option[value="${fc.regionKey}"]`)) {
      $('calcRegionKey').value = fc.regionKey;
    }
    $('calcPriceManwon').value = targetPrice;
    $('calcExclusiveM2').value = Number(targetM2.toFixed(2));
    $('calcCustomLoanOverride').value = 0;

    setFloatingViewState('expanded');
    renderCalculatorResults();
    updateActiveCardHighlight();
  }

  function openFloatingCalcForSale(saleItem) {
    if (!saleItem) return;
    const fc = STATE.floatingCalc;
    fc.mode = 'SALE';
    fc.activeCardId = saleItem.id;
    fc.itemTitle = saleItem.complexName;
    fc.itemSub = `${saleItem.address}${saleItem.dongFloor ? ' · ' + saleItem.dongFloor : ''} · 전용 ${saleItem.exclusiveM2}㎡(${saleItem.pyeong}평)`;
    fc.regionKey = saleItem.regionKey;
    fc.regulatedOverride = typeof saleItem.regulated === 'boolean' ? saleItem.regulated : null;
    fc.exclusiveM2 = saleItem.exclusiveM2 || 84;
    fc.priceConfirmed = true;
    fc.priceSourceNote = `${saleItem.platform} 실시간 매물 호가 (${saleItem.priceLabel}) · 전용 ${saleItem.exclusiveM2}㎡`;
    fc.officialUrl = saleItem.url || '';
    fc.priceTypes = [];
    fc.selectedTypeIdx = 0;

    $('calcDealMode').value = 'SALE';
    if ($('calcRegionKey').querySelector(`option[value="${fc.regionKey}"]`)) {
      $('calcRegionKey').value = fc.regionKey;
    }
    $('calcPriceManwon').value = saleItem.priceManwon;
    $('calcExclusiveM2').value = saleItem.exclusiveM2 || 84;
    $('calcCustomLoanOverride').value = 0;

    setFloatingViewState('expanded');
    renderCalculatorResults();
    updateActiveCardHighlight();
  }

  function openFloatingCalcForRental(rentItem) {
    if (!rentItem) return;
    const fc = STATE.floatingCalc;
    fc.mode = 'RENTAL';
    fc.activeCardId = rentItem.id;
    fc.itemTitle = rentItem.title;
    fc.itemSub = `${rentItem.org} · ${rentItem.category} (${rentItem.region})`;
    fc.officialUrl = rentItem.url || '';
    fc.priceConfirmed = Boolean(rentItem.rentalPriceConfirmed);
    fc.priceSourceNote =
      rentItem.rentalPriceSourceNote ||
      `${rentItem.org} 모집공고문 단지별 임대조건표 확인 (아래 칸에 보증금·월임대료 입력 시 즉시 계산)`;

    const rTypes = Array.isArray(rentItem.rentalTypes) ? rentItem.rentalTypes : [];
    fc.rentalTypes = rTypes;
    fc.selectedTypeIdx = 0;

    const mainCash = Number($('calcOwnCashManwon').value) || 7000;
    fc.rentOwnCashManwon = mainCash;

    if (rTypes.length > 0) {
      fc.rentDepositManwon = rTypes[0].depositManwon || 0;
      fc.rentMonthlyManwon = rTypes[0].monthlyRentManwon || 0;
    } else {
      fc.rentDepositManwon = 5000;
      fc.rentMonthlyManwon = 18;
    }
    fc.rentLivingManwon = 22;

    $('fcRentDepositInput').value = fc.rentDepositManwon;
    $('fcRentOwnCashInput').value = fc.rentOwnCashManwon;
    $('fcRentMonthlyInput').value = fc.rentMonthlyManwon;
    $('fcRentRateInput').value = fc.rentLoanRatePct;
    $('fcRentLivingInput').value = fc.rentLivingManwon;

    setFloatingViewState('expanded');
    refreshFloatingCalcDisplay();
    updateActiveCardHighlight();
  }

  function refreshFloatingCalcDisplay() {
    const dock = $('floatingCalcDock');
    if (!dock || !STATE.unlockedProfile) return;

    const fc = STATE.floatingCalc;
    const isRental = fc.mode === 'RENTAL';

    $('fcPurchaseFields').classList.toggle('hidden', isRental);
    $('fcRentalFields').classList.toggle('hidden', !isRental);

    const linkBtn = $('fcOfficialLinkBtn');
    const safeDocHref = safeHttpUrl(fc.officialUrl);
    if (fc.officialUrl && safeDocHref !== '#') {
      linkBtn.href = safeDocHref;
      linkBtn.textContent =
        fc.mode === 'SUBSCRIPTION'
          ? /getAtchmnfl\.do|\.pdf/i.test(fc.officialUrl)
            ? '모집공고문 PDF ↗'
            : '청약 공고문 ↗'
          : fc.mode === 'RENTAL'
          ? '임대 공고문 ↗'
          : '실매물 원문 ↗';
      linkBtn.classList.remove('hidden');
    } else {
      linkBtn.classList.add('hidden');
    }

    if (isRental) {
      $('fcModeBadge').textContent = '공공임대·월세';
      $('fcSubScheduleWrap').classList.add('hidden');
      $('fcCapSwitchPrompt').classList.add('hidden');

      $('fcTargetTitle').textContent = fc.itemTitle || '공공임대 월지출 계산';
      $('fcTargetSub').textContent = fc.itemSub || '임대보증금 대출이자 + 월임대료 + 관리비 합산';

      const rTypes = fc.rentalTypes || [];
      if (rTypes.length > 1) {
        $('fcTypeWrap').classList.remove('hidden');
        $('fcTypeSelect').innerHTML = rTypes
          .map(
            (rt, idx) =>
              `<option value="${idx}" ${idx === fc.selectedTypeIdx ? 'selected' : ''}>${esc(rt.shortType)} (전용 ${rt.exclusiveM2}㎡) — 보증금 ${formatManwon(rt.depositManwon)} / 월 ${rt.monthlyRentManwon}만</option>`
          )
          .join('');
      } else {
        $('fcTypeWrap').classList.add('hidden');
      }

      const unconf = $('fcUnconfirmedBanner');
      if (!fc.priceConfirmed) {
        unconf.classList.remove('hidden');
        unconf.innerHTML =
          `ℹ️ 이 임대공고는 단지·계층별 보증금과 월임대료가 첨부 공고문(PDF/한글) 표로만 제공되어 임의 추측하지 않았습니다. 공고문 확인 후 아래 <b>임대보증금·월임대료</b>를 입력하시면 즉시 계산됩니다.`;
      } else {
        unconf.classList.add('hidden');
      }

      const dep = Math.max(0, Number($('fcRentDepositInput').value) || 0);
      const own = Math.max(0, Number($('fcRentOwnCashInput').value) || 0);
      const mRent = Math.max(0, Number($('fcRentMonthlyInput').value) || 0);
      const rate = Math.max(0, Number($('fcRentRateInput').value) || 0);
      const liv = Math.max(0, Number($('fcRentLivingInput').value) || 0);

      const neededLoan = Math.max(0, dep - own);
      const depInterestMonthly = Number(((neededLoan * (rate / 100)) / 12).toFixed(1));
      const totalRentMonthly = Number((depInterestMonthly + mRent + liv).toFixed(1));
      const wonTotal = Math.round(totalRentMonthly * 10000);

      $('fcHeroLabel').textContent = '매달 예상 총 임대·주거 지출액';
      $('fcHeroMonthlyTotal').textContent = `월 ${totalRentMonthly.toFixed(1)}만 원`;
      $('fcHeroWonSub').textContent = `약 ${wonTotal.toLocaleString()}원 / 월 (보증금 ${formatManwon(dep)} 기준)`;

      $('fcBreakK1').textContent = '① 보증금 대출이자';
      $('fcBreakInterest').textContent = `${depInterestMonthly.toFixed(1)}만`;
      $('fcBreakRateSub').textContent = neededLoan > 0 ? `대출 ${formatManwon(neededLoan)} · 연 ${rate.toFixed(2)}%` : '보증금 대출 0원';

      $('fcBreakK2').textContent = '② 월 임대료';
      $('fcBreakPrincipal').textContent = `${mRent.toFixed(1)}만`;
      $('fcBreakPrinSub').textContent = '매월 납부 임대료';

      $('fcBreakK3').textContent = '③ 관리비·공과금';
      $('fcBreakLiving').textContent = `${liv.toFixed(1)}만`;

      const eqPct = dep > 0 ? Math.min(100, Number(((Math.min(own, dep) / dep) * 100).toFixed(1))) : 100;
      const lnPct = Math.max(0, Number((100 - eqPct).toFixed(1)));
      $('fcMiniRatioBar').innerHTML = `
        <div class="ratio-seg-equity" style="width:${eqPct}%;"></div>
        <div class="ratio-seg-loan" style="width:${lnPct}%;"></div>
      `;
      $('fcEquityLine1').innerHTML =
        neededLoan === 0
          ? `🟢 보유 현금(${formatManwon(own)})으로 임대보증금 전액 충당 (추가 대출 불필요)`
          : `🔵 임대보증금 ${formatManwon(dep)} 중 내 현금 ${formatManwon(own)} + 보증금대출 ${formatManwon(neededLoan)} 기준`;
      $('fcEquityLine2').textContent = `보증금은 퇴거 시 반환되는 자산이며, 매달 소멸성 주거비는 ${(depInterestMonthly + mRent + liv).toFixed(1)}만 원입니다.`;

      $('fcBasisBody').innerHTML = `
        <ul>
          <li><b>임대조건 출처:</b> ${esc(fc.priceSourceNote)}</li>
          <li><b>보증금 대출이자 산식:</b> <code>보증금 부족분 ${neededLoan.toLocaleString()}만 원 × (연 ${rate.toFixed(2)}% ÷ 12개월) = 월 ${depInterestMonthly.toFixed(2)}만 원</code></li>
          <li><b>월 총지출 합산:</b> <code>보증금이자 ${depInterestMonthly.toFixed(1)}만 + 월임대료 ${mRent.toFixed(1)}만 + 관리·공과금 ${liv.toFixed(1)}만 = 월 ${totalRentMonthly.toFixed(1)}만 원</code></li>
        </ul>
      `;

      $('fcFoldedTitle').textContent = `🧮 ${fc.itemTitle}`;
      $('fcFoldedAmount').textContent = `임대 월 총지출: 월 ${totalRentMonthly.toFixed(1)}만 원 (임대료 ${mRent.toFixed(1)}만 + 이자 ${depInterestMonthly.toFixed(1)}만)`;
      renderFloatingCompareTray();
      return;
    }

    // PURCHASE MODES: SUBSCRIPTION or SALE
    const mainInputs = readCurrentCalculatorInputs();
    const effDealMode = fc.activeCardId ? fc.mode : mainInputs.dealMode;
    const effRegKey = fc.activeCardId && fc.regionKey ? fc.regionKey : mainInputs.regionKey;
    const effM2 = fc.activeCardId && fc.exclusiveM2 ? fc.exclusiveM2 : mainInputs.exclusiveM2;

    $('fcModeBadge').textContent = effDealMode === 'SUBSCRIPTION' ? '청약·분양·줍줍' : '일반 실매물 매매';
    $('fcPriceLabel').textContent = effDealMode === 'SUBSCRIPTION' ? '공식 분양가 (만원)' : '매물 매매가 (만원)';

    if (fc.activeCardId && fc.itemTitle) {
      const pTypes = fc.priceTypes || [];
      const curType = pTypes[fc.selectedTypeIdx];
      const typeSuffix = curType ? ` (${curType.shortType})` : '';
      $('fcTargetTitle').textContent = `${fc.itemTitle}${typeSuffix}`;
      $('fcTargetSub').textContent = fc.itemSub;
    } else {
      $('fcTargetTitle').textContent = '내 기본 조건 월지출 시뮬레이션 (카드를 클릭하면 단지 자동 입력)';
      $('fcTargetSub').textContent = '청약·줍줍 또는 매물 카드를 클릭하면 해당 단지 분양가·면적이 즉시 반영됩니다';
    }

    // Multi-type selector for subscriptions
    const pTypes = fc.priceTypes || [];
    if (effDealMode === 'SUBSCRIPTION' && pTypes.length > 0) {
      $('fcTypeWrap').classList.remove('hidden');
      $('fcTypeSelect').innerHTML = pTypes
        .map((pt, idx) => {
          const pTxt = pt.priceManwon > 0 ? formatManwon(pt.priceManwon) : '공고문 확인';
          const hhTxt = pt.households > 0 ? ` · ${pt.households}세대` : '';
          return `<option value="${idx}" ${idx === fc.selectedTypeIdx ? 'selected' : ''}>${esc(pt.shortType)} (전용 ${Number(pt.exclusiveM2).toFixed(2)}㎡${hhTxt}) — ${pTxt}</option>`;
        })
        .join('');
    } else {
      $('fcTypeWrap').classList.add('hidden');
    }

    const unconf = $('fcUnconfirmedBanner');
    if (fc.activeCardId && !fc.priceConfirmed) {
      unconf.classList.remove('hidden');
      unconf.innerHTML =
        `ℹ️ 공고문 HTML에 숫자 분양가 표가 없어 추측하지 않았습니다. 첨부 공고문 PDF의 분양가(만원)를 아래 칸에 입력하시면 즉시 계산됩니다.`;
    } else {
      unconf.classList.add('hidden');
    }

    const livingMonthly = getEffectiveLivingMonthlySum();

    // Sync quick controls display from main calculator inputs (without firing events)
    if (document.activeElement !== $('fcPriceInput')) $('fcPriceInput').value = mainInputs.priceManwon;
    if (document.activeElement !== $('fcOwnCashInput')) $('fcOwnCashInput').value = mainInputs.ownCashManwon;
    $('fcLoanProductSelect').value = mainInputs.loanProduct;
    if (document.activeElement !== $('fcLivingCostInput')) $('fcLivingCostInput').value = livingMonthly;
    if (document.activeElement !== $('fcRateInput')) $('fcRateInput').value = mainInputs.bankRatePct;
    $('fcTermSelect').value = String(mainInputs.loanTermYears);

    const isDidimdol = mainInputs.loanProduct === 'NEWBORN_DIDIMDOL';
    const isNoLoan = mainInputs.loanProduct === 'NO_LOAN' || mainInputs.loanProduct === 'FAM2_KEEP_NO_LOAN';
    $('fcManualRateWrap').classList.toggle('hidden', isDidimdol || isNoLoan);

    const calcArg = Object.assign({}, mainInputs, {
      dealMode: effDealMode,
      regionKey: effRegKey,
      exclusiveM2: effM2,
      regulatedOverride: fc.activeCardId ? fc.regulatedOverride : null
    });
    const res = runFullZeroGuessCalculation(calcArg);

    const totalMonthly = Number((res.firstMonthPaymentManwon + livingMonthly).toFixed(1));
    const wonTotal = Math.round(totalMonthly * 10000);

    $('fcHeroLabel').textContent =
      effDealMode === 'SUBSCRIPTION'
        ? '입주 후 매달 예상 총 지출액 (잔금대출 원리금 + 관리·세금)'
        : '매수 후 매달 예상 총 지출액 (주담대 원리금 + 관리·세금)';
    $('fcHeroMonthlyTotal').textContent = `월 ${totalMonthly.toFixed(1)}만 원`;
    $('fcHeroWonSub').textContent = `약 ${wonTotal.toLocaleString()}원 / 월 (분양/매매가 ${formatManwon(res.priceManwon)} · 전용 ${Number(res.exclusiveM2).toFixed(1)}㎡)`;

    $('fcBreakK1').textContent = '① 월 은행이자';
    $('fcBreakInterest').textContent = `${res.firstMonthInterestManwon.toFixed(1)}만`;
    $('fcBreakRateSub').textContent =
      res.actualLoanManwon > 0 ? `연 ${res.appliedRatePct.toFixed(2)}% (5년평균 ${res.avg5YrMonthlyInterestManwon.toFixed(1)}만)` : '대출 0원 (이자 0)';

    $('fcBreakK2').textContent = '② 월 원금상환';
    $('fcBreakPrincipal').textContent = `${res.firstMonthPrincipalManwon.toFixed(1)}만`;
    $('fcBreakPrinSub').textContent = `${mainInputs.loanTermYears}년 ${mainInputs.repayMethod === 'EQUAL_PRINCIPAL' ? '원금균등' : '원리금균등'}`;

    $('fcBreakK3').textContent = '③ 관리·공과·세금';
    $('fcBreakLiving').textContent = `${livingMonthly.toFixed(1)}만`;

    // Check if Didimdol / Bogeumjari statutory cap caused 0 loan on an expensive/large unit -> offer 1-click switch to commercial mortgage
    const capPrompt = $('fcCapSwitchPrompt');
    const hitDidimdolCap = isDidimdol && (res.priceManwon > 90000 || res.exclusiveM2 > 85.0);
    const hitBogeumCap = mainInputs.loanProduct === 'BOGEUMJARI' && res.priceManwon > 60000;
    if (hitDidimdolCap || hitBogeumCap) {
      const bankPreview = runFullZeroGuessCalculation(Object.assign({}, calcArg, { loanProduct: 'BANK_MORTGAGE' }));
      const bankTotalM = Number((bankPreview.firstMonthPaymentManwon + livingMonthly).toFixed(1));
      capPrompt.classList.remove('hidden');
      capPrompt.innerHTML = `
        <div>⚠️ 이 단지는 <b>${hitDidimdolCap ? '신생아 특례 디딤돌 상한(9억·전용 85㎡ 이하)' : '보금자리론 상한(6억 이하)'}</b>을 초과하여 현재 정책대출이 0원으로 계산되었습니다.</div>
        <button type="button" id="fcSwitchToBankBtn" class="btn btn-accent btn-sm" style="width:100%;">
          ⚡ 시중은행 주담대(한도 ${formatManwon(bankPreview.actualLoanManwon)} · 월 총지출 ${bankTotalM.toFixed(1)}만)로 전환 계산
        </button>
      `;
      const swBtn = $('fcSwitchToBankBtn');
      if (swBtn) {
        swBtn.addEventListener('click', () => {
          $('calcLoanProduct').value = 'BANK_MORTGAGE';
          renderCalculatorResults();
        });
      }
    } else {
      capPrompt.classList.add('hidden');
    }

    const totalNeed = Math.max(1, res.grandTotalNeededManwon);
    const covEq = Math.min(res.ownCashManwon, res.requiredOwnCashManwon);
    const eqPct = Number(((covEq / totalNeed) * 100).toFixed(1));
    const lnPct = Number(((res.actualLoanManwon / totalNeed) * 100).toFixed(1));
    const shMan = Math.max(0, res.requiredOwnCashManwon - res.ownCashManwon);
    const shPct = Number(((shMan / totalNeed) * 100).toFixed(1));

    $('fcMiniRatioBar').innerHTML = `
      <div class="ratio-seg-equity" style="width:${eqPct}%;"></div>
      <div class="ratio-seg-loan" style="width:${lnPct}%;"></div>
      ${shPct > 0 ? `<div class="ratio-seg-short" style="width:${shPct}%;"></div>` : ''}
    `;

    if (res.cashSurplusOrShortfallManwon >= 0) {
      $('fcEquityLine1').innerHTML = `🟢 <b>내 보유현금(${formatManwon(res.ownCashManwon)}) 내 매수·입주 가능!</b> (+${formatManwon(res.cashSurplusOrShortfallManwon)} 여유)`;
    } else {
      $('fcEquityLine1').innerHTML = `🔴 최대대출(${formatManwon(res.actualLoanManwon)}) 적용 후 <b>현금 ${formatManwon(Math.abs(res.cashSurplusOrShortfallManwon))} 추가 필요</b>`;
    }
    $('fcEquityLine2').textContent = `적용 대출금 ${formatManwon(res.actualLoanManwon)} + 실필요 자기자본 ${formatManwon(res.requiredOwnCashManwon)} (취득세·부대비용 ${formatManwon(res.taxes.totalAcqExtrasManwon)} 포함)`;

    if (effDealMode === 'SUBSCRIPTION') {
      $('fcSubScheduleWrap').classList.remove('hidden');
      const down10 = Math.round(res.priceManwon * 0.1);
      const mid60 = Math.round(res.priceManwon * 0.6);
      const bal30 = res.priceManwon - down10 - mid60;
      $('fcSubDown10').textContent = formatManwon(down10);
      $('fcSubMid60').textContent = formatManwon(mid60);
      $('fcSubBal30').textContent = formatManwon(bal30 + Math.round(res.taxes.totalAcqExtrasManwon));
    } else {
      $('fcSubScheduleWrap').classList.add('hidden');
    }

    $('fcBasisBody').innerHTML = `
      <ul>
        <li><b>가격·면적 근거:</b> ${esc(fc.priceSourceNote || `${res.regionMeta.shortLabel} 전용 ${res.exclusiveM2}㎡ 입력가 기준`)}</li>
        <li><b>적용 금리 근거:</b> ${esc(res.rateExplanation)}</li>
        <li><b>대출한도(${formatManwon(res.maxAllowedLoanManwon)}) 근거:</b> ${esc(res.limitBottleneckNote)} (${res.isRegulated ? '규제기준 LTV' : '비규제 LTV'} 반영)</li>
        <li><b>첫 달 월지출 산식:</b> <code>이자 ${res.firstMonthInterestManwon.toFixed(1)}만 + 원금 ${res.firstMonthPrincipalManwon.toFixed(1)}만 + 관리·공과·보유세 ${livingMonthly.toFixed(1)}만 = 월 ${totalMonthly.toFixed(1)}만 원</code></li>
        <li><b>취득세·부대비용:</b> 취득세 등 <code>${res.taxes.totalTaxManwon}만</code> (${esc(res.taxes.formulaDesc)}) + ${effDealMode === 'SUBSCRIPTION' ? '분양 직계약 복비 0원' : `중개보수 ${res.taxes.totalBrokerManwon}만`} + 인지·등기예비비 <code>${(res.taxes.stampTaxManwon + res.taxes.regLegalReserveManwon).toFixed(1)}만</code></li>
      </ul>
    `;

    const foldedLabel =
      fc.activeCardId && fc.itemTitle
        ? `🧮 ${fc.itemTitle}${pTypes[fc.selectedTypeIdx] ? ' (' + pTypes[fc.selectedTypeIdx].shortType + ')' : ''}`
        : '🧮 월지출 자동 계산기 (카드를 누르면 단지 자동 계산)';
    $('fcFoldedTitle').textContent = foldedLabel;
    $('fcFoldedAmount').textContent = `월 예상 총지출: 월 ${totalMonthly.toFixed(1)}만 원 (이자 ${res.firstMonthInterestManwon.toFixed(1)}만 + 원금·관리비 ${(res.firstMonthPrincipalManwon + livingMonthly).toFixed(1)}만)`;
    renderFloatingCompareTray();
  }

  function renderSalesTab(calcInputs) {
    const p = STATE.unlockedProfile;
    const inputs = calcInputs || readCurrentCalculatorInputs();
    const regMap = new Map((p.dataset.regions || []).map((r) => [r.key, r]));
    const activeRegs = getActiveRankedRegions();
    const allListings = p.dataset.saleListings || [];

    const prodSelect = $('calcLoanProduct');
    const prodLabel = prodSelect.options[prodSelect.selectedIndex]
      ? prodSelect.options[prodSelect.selectedIndex].text
      : inputs.loanProduct;

    $('regionalAffordSummaryBanner').innerHTML = `
      💰 <b>현재 반영된 내 조건:</b> 순수 가용 자기자본 <b>${formatManwon(inputs.ownCashManwon)}</b> · 부부 연소득 <b>${inputs.annualIncomeManwon > 0 ? formatManwon(inputs.annualIncomeManwon) : '미확인(DSR 보류)'}</b> · 대출 시나리오 <b>[${esc(prodLabel)}]</b> 기준 지역별 매수 가능 상한액 및 검색 결과입니다.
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
            <td><b style="color:var(--accent); font-size:14.5px;">${solved.maxPriceManwon > 0 ? '최대 ' + formatManwon(solved.maxPriceManwon) : '자본/대출조건 확인'}</b></td>
            <td>${solved.calc ? formatManwon(solved.calc.actualLoanManwon) : '-'}</td>
            <td>${solved.calc ? formatManwon(solved.calc.requiredOwnCashManwon) : '-'}</td>
            <td>총 ${regSales.length}건 중 <b style="color:var(--accent);">조건부합 ${withinCnt}건</b></td>
          </tr>
        `;
      })
      .join('');
    $('regionalAffordTbody').innerHTML = rowsHtml;

    const fltBar = $('salesFilterBar');
    fltBar.innerHTML =
      `<button type="button" class="chip-btn ${STATE.saleRegFilter === 'ALL' ? 'active' : ''}" data-reg="ALL">내 희망지역 전체(${activeRegs.length}개 권역)</button>` +
      activeRegs
        .map((rk, i) => {
          const meta = regMap.get(rk);
          const cap = maxByReg.get(rk) || 0;
          const cnt = $('onlyAffordableCheck').checked
            ? allListings.filter((x) => x.regionKey === rk && x.priceManwon <= cap + 2000).length
            : allListings.filter((x) => x.regionKey === rk).length;
          return `<button type="button" class="chip-btn ${STATE.saleRegFilter === rk ? 'active' : ''}" data-reg="${esc(rk)}">${i + 1}순위 ${esc(meta ? meta.shortLabel : rk)} (${cnt})</button>`;
        })
        .join('');

    fltBar.querySelectorAll('button[data-reg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.saleRegFilter = btn.getAttribute('data-reg');
        renderSalesTab(inputs);
      });
    });

    const onlyAfford = $('onlyAffordableCheck').checked;
    const onlyDidimdol = $('onlyDidimdolCheck').checked;
    const sortMode = $('saleSortSelect').value;

    const filtered = allListings.filter((item) => {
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
      grid.innerHTML = `<div class="section-box" style="grid-column:1/-1; text-align:center; color:var(--text-muted);">현재 설정하신 자금·대출 조건 이내의 물건지가 없습니다. 상단 조건창에서 처분계획/자기자본을 조정하거나 [내 현재 조건 이내 매물만 검색] 체크를 해제해 전체 시세를 확인해 보세요.</div>`;
      return;
    }

    const livingMonthlySum = getEffectiveLivingMonthlySum();

    grid.innerHTML = filtered
      .slice(0, 120)
      .map((item) => {
        const rank = getRegionRankNumber(item.regionKey);
        const sim = runFullZeroGuessCalculation(
          Object.assign({}, inputs, {
            dealMode: 'SALE',
            regionKey: item.regionKey,
            regulatedOverride: typeof item.regulated === 'boolean' ? item.regulated : null,
            priceManwon: item.priceManwon,
            exclusiveM2: item.exclusiveM2 || 84,
            customLoanOverride: 0
          })
        );
        const diff = sim.cashSurplusOrShortfallManwon;
        const affordTag =
          diff >= 0
            ? `<span class="tag-pill primary">🟢 내 조건 매수가능 (여유 ${formatManwon(diff)})</span>`
            : diff >= -2000
            ? `<span class="tag-pill info">🟡 조율 사정권 (부족 ${formatManwon(Math.abs(diff))})</span>`
            : `<span class="tag-pill urgent">⚪ 추가자본 ${formatManwon(Math.abs(diff))} 필요</span>`;

        const totalMonthly = Number((sim.firstMonthPaymentManwon + livingMonthlySum).toFixed(1));
        const isActiveCard = STATE.floatingCalc.activeCardId === item.id;

        return `
          <article class="item-card clickable-calc-card ${isActiveCard ? 'active-calc-card' : ''}" data-calcitem="${esc(item.id)}" data-calckind="SALE">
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
            <div class="card-monthly-preview">
              <div class="card-mp-left">
                <div class="card-mp-label">대출 ${formatManwon(sim.actualLoanManwon)} (연 ${sim.appliedRatePct.toFixed(2)}%)</div>
                <div class="card-mp-price">실필요현금 ${formatManwon(sim.requiredOwnCashManwon)}</div>
                <div class="card-mp-sub">클릭하면 플로팅 계산기 팝업이 열립니다</div>
              </div>
              <div class="card-mp-right">
                <span class="card-mp-pill">월 ${totalMonthly.toFixed(1)}만 원</span>
                <div class="card-mp-int">이자 ${sim.firstMonthInterestManwon.toFixed(1)}만 + 원금·관리비</div>
              </div>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:5px;">
              ${item.newbornDidimdolEligible && p.profileId === 'family1' ? '<span class="tag-pill info">👶 신생아특례 디딤돌 적격(9억·85㎡↓)</span>' : ''}
              ${item.incheon1PctEligible && p.profileId === 'family1' ? '<span class="tag-pill primary">💎 인천 1.0 이자지원 중복대상(6억↓)</span>' : ''}
            </div>
            <details class="basis-memo" style="margin-top:2px;">
              <summary>📖 이 매물 대출·취득세 판정 근거 펼치기</summary>
              <div class="basis-body" style="font-size:12px;">
                <ul>
                  <li><b>대출한도 산식:</b> ${esc(sim.limitBottleneckNote)}</li>
                  <li><b>취득세 근거:</b> ${esc(sim.taxes.formulaDesc)} (${esc(sim.taxes.exemptionNote)}) → 총 세액 ${sim.taxes.totalTaxManwon}만 원</li>
                </ul>
              </div>
            </details>
            <div class="card-actions">
              <button type="button" class="btn btn-accent btn-sm" data-loadcalc="${esc(item.id)}">🧮 월지출 계산기</button>
              <button type="button" class="btn btn-sm btn-compare-card ${isCardInCompareList(item.id) ? 'in-compare' : ''}" data-togglecmp="${esc(item.id)}">${isCardInCompareList(item.id) ? '✓ 비교담김' : '+ 비교담기'}</button>
              <a href="${esc(safeHttpUrl(item.url))}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">실매물 원문 ↗</a>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('button[data-loadcalc]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = allListings.find((x) => x.id === btn.getAttribute('data-loadcalc'));
        if (target) openFloatingCalcForSale(target);
      });
    });

    grid.querySelectorAll('button[data-togglecmp]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = allListings.find((x) => x.id === btn.getAttribute('data-togglecmp'));
        if (target) toggleCardInCompareList('SALE', target);
      });
    });

    grid.querySelectorAll('article[data-calckind="SALE"]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('a, button, details, summary, input, select')) return;
        const target = allListings.find((x) => x.id === card.getAttribute('data-calcitem'));
        if (target) openFloatingCalcForSale(target);
      });
    });
  }

  function renderSubscriptionsTab(calcInputs) {
    const p = STATE.unlockedProfile;
    const inputs = calcInputs || readCurrentCalculatorInputs();
    const livingMonthlySum = getEffectiveLivingMonthlySum();
    const subs = (p.dataset.subscriptions || []).slice();

    const evaluatedList = subs.map((s) => ({
      raw: s,
      ev: evaluateNoticeForCurrentEditedState(s)
    }));

    const filtered = evaluatedList.filter(({ raw, ev }) => {
      if (STATE.subFilter === 'ELIGIBLE') return ev.eligible;
      if (STATE.subFilter === 'ARBITRARY') return Boolean(raw.tags && raw.tags.isArbitrary);
      if (STATE.subFilter === 'MAIN_LOTTERY') return Boolean(raw.tags && (raw.tags.isPublicSale || raw.tags.isPrivateMain));
      if (STATE.subFilter === 'POST_JUPJUP') return Boolean(raw.tags && (raw.tags.isPostUnranked || raw.tags.isCancelResupply));
      return true;
    });

    filtered.sort((a, b) => {
      if (a.ev.eligible !== b.ev.eligible) return a.ev.eligible ? -1 : 1;
      const ra = getRegionRankNumber(a.raw.regionKey);
      const rb = getRegionRankNumber(b.raw.regionKey);
      if (ra !== rb) return ra - rb;
      return String(b.raw.postedDate || '').localeCompare(String(a.raw.postedDate || ''));
    });

    const eligCount = evaluatedList.filter((x) => x.ev.eligible).length;
    $('cntSubsTab').textContent = `${eligCount}/${subs.length}`;

    const grid = $('subsCardsGrid');
    if (filtered.length === 0) {
      grid.innerHTML = `<div class="section-box" style="grid-column:1/-1; text-align:center; color:var(--text-muted);">현재 필터/입력 조건에 해당하는 청약 공고가 없습니다.</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map(({ raw: s, ev }) => {
        const rank = getRegionRankNumber(s.regionKey);
        const rankTag =
          rank < 99
            ? `<span class="rank-badge ${rank <= 3 ? 'top' + rank : ''}">내 ${rank}순위 (${esc(s.region)})</span>`
            : `<span class="rank-badge">기타 수도권 (${esc(s.region)})</span>`;

        const isActiveCard = STATE.floatingCalc.activeCardId === s.id;
        let previewHtml = '';

        if (s.priceConfirmed && s.representativePriceManwon > 0) {
          const regFlag = inferSubscriptionRegulated(s);
          let sim = runFullZeroGuessCalculation(
            Object.assign({}, inputs, {
              dealMode: 'SUBSCRIPTION',
              regionKey: s.regionKey,
              regulatedOverride: regFlag,
              priceManwon: s.representativePriceManwon,
              exclusiveM2: s.representativeM2 || 84,
              customLoanOverride: 0
            })
          );
          let capFallbackLabel = '';
          if (
            (inputs.loanProduct === 'NEWBORN_DIDIMDOL' && (s.representativePriceManwon > 90000 || (s.representativeM2 || 84) > 85.0)) ||
            (inputs.loanProduct === 'BOGEUMJARI' && s.representativePriceManwon > 60000)
          ) {
            sim = runFullZeroGuessCalculation(
              Object.assign({}, inputs, {
                dealMode: 'SUBSCRIPTION',
                loanProduct: 'BANK_MORTGAGE',
                regionKey: s.regionKey,
                regulatedOverride: regFlag,
                priceManwon: s.representativePriceManwon,
                exclusiveM2: s.representativeM2 || 84,
                customLoanOverride: 0
              })
            );
            capFallbackLabel = '시중주담대 기준 · ';
          }
          const totalMonthly = Number((sim.firstMonthPaymentManwon + livingMonthlySum).toFixed(1));
          const typeCnt = Array.isArray(s.priceTypes) ? s.priceTypes.length : 1;

          previewHtml = `
            <div class="card-monthly-preview">
              <div class="card-mp-left">
                <div class="card-mp-label">공식 분양가 (${typeCnt}개 주택형 · 클릭 시 평형선택)</div>
                <div class="card-mp-price">${esc(s.priceRangeLabel)}</div>
                <div class="card-mp-sub">대표 ${esc(s.representativeType || '기본')} (${formatManwon(s.representativePriceManwon)}) 기준</div>
              </div>
              <div class="card-mp-right">
                <span class="card-mp-pill">월 ${totalMonthly.toFixed(1)}만 원</span>
                <div class="card-mp-int">${esc(capFallbackLabel)}이자 ${sim.firstMonthInterestManwon.toFixed(1)}만 + 원금·관리비</div>
              </div>
            </div>
          `;
        } else {
          previewHtml = `
            <div class="card-monthly-preview">
              <div class="card-mp-left">
                <div class="card-mp-label">공식 분양가 (첨부 공고문 PDF 전용)</div>
                <div class="card-mp-price">공고문 확인 후 즉시 계산</div>
                <div class="card-mp-sub">카드를 누르면 플로팅 계산기 팝업이 열립니다</div>
              </div>
              <div class="card-mp-right">
                <span class="card-mp-pill neutral">클릭 시 자동계산</span>
              </div>
            </div>
          `;
        }

        const primaryDocUrl = s.noticePdfUrl || s.url;
        const primaryDocLabel = s.noticePdfUrl ? '모집공고문 PDF ↗' : '청약홈/LH 공고문 ↗';

        return `
          <article class="item-card clickable-calc-card ${isActiveCard ? 'active-calc-card' : ''}" data-calcitem="${esc(s.id)}" data-calckind="SUB">
            <div class="item-card-top">
              ${rankTag}
              <span class="tag-pill info">${esc(s.supplyType)}</span>
            </div>
            <div class="item-title">${esc(s.title)}</div>
            <div class="item-sub">${esc(s.org)} ${s.builder ? '· ' + esc(s.builder) : ''}${s.supplyLocation ? ' · ' + esc(s.supplyLocation) : ''}</div>
            <div class="date-meta-line">
              공고일: <b>${esc(s.postedDate)}</b> · 청약접수: <b style="color:var(--accent);">${esc(s.applyPeriod)}</b>
            </div>
            ${previewHtml}
            <div class="elig-box">
              <div class="elig-badge">${esc(ev.badge)}</div>
              <div class="elig-detail">${esc(ev.detail)}</div>
            </div>
            <details class="basis-memo" style="margin-top:2px;">
              <summary>📖 판정 법령 근거 및 대출 연계 주의점 보기</summary>
              <div class="basis-body" style="font-size:12px;">${esc(ev.basis)}</div>
            </details>
            <div class="card-actions">
              <button type="button" class="btn btn-accent btn-sm" data-opensubcalc="${esc(s.id)}">🧮 월지출 계산기</button>
              <button type="button" class="btn btn-sm btn-compare-card ${isCardInCompareList(s.id) ? 'in-compare' : ''}" data-togglecmp="${esc(s.id)}">${isCardInCompareList(s.id) ? '✓ 비교담김' : '+ 비교담기'}</button>
              <a href="${esc(safeHttpUrl(primaryDocUrl))}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">${primaryDocLabel}</a>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('button[data-opensubcalc]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = subs.find((x) => x.id === btn.getAttribute('data-opensubcalc'));
        if (target) openFloatingCalcForSubscription(target);
      });
    });

    grid.querySelectorAll('button[data-togglecmp]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = subs.find((x) => x.id === btn.getAttribute('data-togglecmp'));
        if (target) toggleCardInCompareList('SUB', target);
      });
    });

    grid.querySelectorAll('article[data-calckind="SUB"]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('a, button, details, summary, input, select')) return;
        const target = subs.find((x) => x.id === card.getAttribute('data-calcitem'));
        if (target) openFloatingCalcForSubscription(target);
      });
    });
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
            ? '⚠️ 공공임대(행복·매입·국민임대)는 세대원 전원 무주택 요건이 필수이므로 현재 지분·빌라 보유 시 대상 외입니다. (근거: 공공주택 특별법 시행규칙)'
            : r.fam1Note;

        const isActiveCard = STATE.floatingCalc.activeCardId === r.id;
        const rt0 = Array.isArray(r.rentalTypes) && r.rentalTypes[0] ? r.rentalTypes[0] : null;
        const rentPreviewHtml =
          r.rentalPriceConfirmed && rt0
            ? `
            <div class="card-monthly-preview">
              <div class="card-mp-left">
                <div class="card-mp-label">공식 임대료 기준 (관리비 약 22만 합산 시)</div>
                <div class="card-mp-price">월 임대료 ${rt0.monthlyRentManwon.toFixed(1)}만 원${rt0.depositManwon > 0 ? ` · 보증금 ${formatManwon(rt0.depositManwon)}` : ''}</div>
                <div class="card-mp-sub">클릭하면 보증금 대출이자+관리비 팝업 계산</div>
              </div>
              <div class="card-mp-right">
                <span class="card-mp-pill">월 ${(rt0.monthlyRentManwon + 22).toFixed(1)}만 원~</span>
                <div class="card-mp-int">임대료+기본관리비 기준</div>
              </div>
            </div>
          `
            : `
            <div class="card-monthly-preview">
              <div class="card-mp-left">
                <div class="card-mp-label">임대보증금 · 월임대료 시뮬레이션</div>
                <div class="card-mp-price">공고문 단지별 보증금·월세 계산</div>
                <div class="card-mp-sub">클릭하면 임대 월지출 자동 계산기 팝업 실행</div>
              </div>
              <div class="card-mp-right">
                <span class="card-mp-pill neutral">🧮 월지출 계산</span>
              </div>
            </div>
          `;

        return `
          <article class="item-card clickable-calc-card ${isActiveCard ? 'active-calc-card' : ''}" data-calcitem="${esc(r.id)}" data-calckind="RENTAL">
            <div class="item-card-top">
              ${rankTag}
              <span class="tag-pill primary">${esc(r.category)}</span>
            </div>
            <div class="item-title">${esc(r.title)}</div>
            <div class="item-sub">${esc(r.org)} · 상태: ${esc(r.status || '공고중')}</div>
            <div class="date-meta-line">
              게시: ${esc(r.postedDate || '-')} · 마감/일정: <b style="color:var(--accent);">${esc(r.closeDate || '공고문 참조')}</b>
            </div>
            ${rentPreviewHtml}
            <div class="elig-box">
              <div class="elig-detail" style="color:var(--text-sub);">${esc(noteText)}</div>
            </div>
            <div class="card-actions">
              <button type="button" class="btn btn-accent btn-sm" data-openrentcalc="${esc(r.id)}">🧮 월지출 계산기</button>
              <button type="button" class="btn btn-sm btn-compare-card ${isCardInCompareList(r.id) ? 'in-compare' : ''}" data-togglecmp="${esc(r.id)}">${isCardInCompareList(r.id) ? '✓ 비교담김' : '+ 비교담기'}</button>
              <a href="${esc(safeHttpUrl(r.url))}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">공고 원문 ↗</a>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('button[data-openrentcalc]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = rentals.find((x) => x.id === btn.getAttribute('data-openrentcalc'));
        if (target) openFloatingCalcForRental(target);
      });
    });

    grid.querySelectorAll('button[data-togglecmp]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = rentals.find((x) => x.id === btn.getAttribute('data-togglecmp'));
        if (target) toggleCardInCompareList('RENTAL', target);
      });
    });

    grid.querySelectorAll('article[data-calckind="RENTAL"]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('a, button, details, summary, input, select')) return;
        const target = rentals.find((x) => x.id === card.getAttribute('data-calcitem'));
        if (target) openFloatingCalcForRental(target);
      });
    });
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

    const meta = STATE.selectedProfileMeta || { avatarText: 'jjh', accent: '#1b64da' };
    $('wsAvatar').textContent = meta.avatarText;
    $('wsAvatar').style.background = meta.accent;
    $('wsTitle').textContent = profileData.profileTitle;
    $('wsSubtitle').textContent = profileData.subtitle;

    const isAdmin = Boolean(profileData.auditConfig && profileData.auditConfig.isAdmin);
    $('adminLogsTabBtn').classList.toggle('hidden', !isAdmin);

    $('gateScreen').classList.add('hidden');
    closePinModal();
    $('workspaceScreen').classList.remove('hidden');

    STATE.floatingCalc.activeCardId = '';
    STATE.floatingCalc.itemTitle = '';
    STATE.floatingCalc.itemSub = '';
    STATE.floatingCalc.priceTypes = [];
    STATE.floatingCalc.rentalTypes = [];
    STATE.floatingCalc.livingMonthlyOverride = null;
    STATE.floatingCalc.mode = (profileData.calculatorDefaults && profileData.calculatorDefaults.dealMode) || 'SALE';
    resetFloatingPositionToCorner();
    setFloatingViewState('folded');

    renderNoticeBoard();
    populateCalculatorDefaults();
    renderLiveConditionEditor();
    refreshAllViews();
    switchTab('tab-sales');
    window.scrollTo({ top: 0, behavior: 'smooth' });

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
     6. EVENT WIRING & INITIALIZATION
     ======================================================================== */
  async function reloadVaultsJson() {
    const res = await fetch('./vaults.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error(`볼트 파일 로드 실패 (HTTP ${res.status})`);
    STATE.vaultsDoc = await res.json();
    renderProfileGate();
  }

  async function initPortal() {
    try {
      await reloadVaultsJson();
    } catch (e) {
      console.error(e);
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
      const guard = readPersistentPinGuard();
      const effLockUntil = Math.max(STATE.lockedUntilMs, guard.lockedUntilMs);
      if (effLockUntil > now) {
        const sec = Math.ceil((effLockUntil - now) / 1000);
        $('pinErrorBox').textContent = `비밀번호 연속 오류 보호 중입니다. ${sec}초 후 다시 시도해 주세요.`;
        return;
      }

      const meta = STATE.selectedProfileMeta;
      const effVault = meta && getEffectiveVaultObject(meta.id);
      if (!meta || !effVault) return;

      const pin = $('profilePinInput').value.trim();
      if (!pin) return;

      const btn = $('unlockSubmitBtn');
      btn.disabled = true;
      btn.textContent = '🔐 확인 중...';
      $('pinErrorBox').textContent = '';

      try {
        const res = await tryUnlockVaultWithPin(effVault, pin);
        // Immediately wipe raw PIN from DOM input
        $('profilePinInput').value = '';
        if (!res.ok) {
          const nextFail = guard.failedCount + 1;
          if (nextFail >= 5) {
            const nextStreak = Math.min(4, guard.streakLevel + 1);
            const lockDurationsMs = [30000, 30000, 120000, 300000, 600000];
            const waitMs = lockDurationsMs[nextStreak] || 300000;
            const until = Date.now() + waitMs;
            STATE.failedPinCount = 0;
            STATE.lockedUntilMs = until;
            writePersistentPinGuard({ failedCount: 0, streakLevel: nextStreak, lockedUntilMs: until });
            $('pinErrorBox').textContent = `비밀번호 5회 불일치로 ${Math.round(waitMs / 1000)}초간 잠금되었습니다.`;
          } else {
            STATE.failedPinCount = nextFail;
            writePersistentPinGuard({ failedCount: nextFail, streakLevel: guard.streakLevel, lockedUntilMs: 0 });
            $('pinErrorBox').textContent = `비밀번호가 일치하지 않습니다. (남은 시도 ${5 - nextFail}회)`;
          }
          return;
        }
        STATE.failedPinCount = 0;
        STATE.lockedUntilMs = 0;
        writePersistentPinGuard({ failedCount: 0, streakLevel: 0, lockedUntilMs: 0 });
        const autoLabel =
          res.role === 'OWNER_ADMIN'
            ? 'jjh'
            : res.role === 'OWNER_MASTER_PREVIEW'
            ? 'jjh(마스터점검)'
            : meta.id === 'family1'
            ? 'jjs'
            : 'so, ih';
        enterUnlockedWorkspace(res.profileData, res.role, autoLabel);
      } catch (err) {
        $('pinErrorBox').textContent = err.message || '복호화 중 오류가 발생했습니다.';
      } finally {
        btn.disabled = false;
        btn.textContent = '🔓 입장하기';
      }
    });

    // In-page Password Change Modal Events
    $('openChangePinBtn').addEventListener('click', openChangePinModal);
    $('closeChangePinBtn').addEventListener('click', closeChangePinModal);
    $('changePinModalBackdrop').addEventListener('click', (e) => {
      if (e.target === $('changePinModalBackdrop')) closeChangePinModal();
    });

    $('changePinForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const targetProfileId = $('changePinTargetSelect').value;
      const currentPin = $('currentPinVerifyInput').value.trim();
      const newPin = $('newPinInput').value.trim();
      const confirmPin = $('newPinConfirmInput').value.trim();
      const msgBox = $('changePinMsgBox');

      msgBox.style.color = '#b91c1c';
      if (newPin.length < 4 || newPin.length > 32) {
        msgBox.textContent = '새 비밀번호는 4자 이상 32자 이하로 입력해 주세요.';
        return;
      }
      if (newPin !== confirmPin) {
        msgBox.textContent = '새 비밀번호와 확인 입력값이 일치하지 않습니다.';
        return;
      }

      const btn = $('changePinSubmitBtn');
      btn.disabled = true;
      btn.textContent = '🔐 암호화 볼트 재래핑 중...';

      try {
        let serverChanged = false;
        const changeUrl = resolveServerApiUrl('/api/family/change-pin');
        if (changeUrl) {
          try {
            const ctrl = new AbortController();
            const tid = setTimeout(() => ctrl.abort(), 4000);
            const r = await fetch(changeUrl, {
              method: 'POST',
              mode: 'cors',
              signal: ctrl.signal,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ targetProfileId, currentPin, newPin })
            });
            clearTimeout(tid);
            const j = await r.json();
            if (!r.ok) {
              msgBox.textContent = j.error || '현재 비밀번호가 일치하지 않습니다.';
              return;
            }
            serverChanged = true;
            try {
              localStorage.removeItem(`re_family_vault_override_v1_${targetProfileId}`);
            } catch (err) {}
            await reloadVaultsJson();
          } catch (netErr) {
            // Live server unreachable (PC is OFF) -> fallback to cryptographic offline change below
          }
        }

        if (!serverChanged) {
          // Verify currentPin cryptographically against target vault in WebCrypto
          const targetVault = getEffectiveVaultObject(targetProfileId);
          const check = await tryUnlockVaultWithPin(targetVault, currentPin);
          if (!check.ok) {
            msgBox.textContent = '현재 비밀번호가 일치하지 않습니다.';
            return;
          }
          const newVault = await browserReencryptVaultWithNewPin(check.profileData, newPin, check.role);
          localStorage.setItem(
            `re_family_vault_override_v1_${targetProfileId}`,
            JSON.stringify({ overriddenAt: new Date().toISOString(), vault: newVault })
          );

          // Queue RSA-2048 encrypted sync request (with per-profile auditGrant) for when PC turns back on
          const ac = STATE.unlockedProfile && STATE.unlockedProfile.auditConfig;
          if (ac && ac.rsaPublicKeySpkiB64 && ac.auditTopic) {
            const syncEnv = await encryptAuditRecordRsaHybrid(
              {
                kind: 'PIN_CHANGE_SYNC',
                eventId: `pinsync-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                requestedAt: new Date().toISOString(),
                auditGrant: ac.auditGrant || '',
                targetProfileId,
                currentPin,
                newPin
              },
              ac.rsaPublicKeySpkiB64
            );
            fetch(`https://ntfy.sh/${encodeURIComponent(ac.auditTopic)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json; charset=utf-8', Cache: 'yes' },
              body: JSON.stringify(syncEnv)
            }).catch(() => {});
          }
          if (ac && ac.isAdmin && ac.ownerAlertTopic) {
            fetch('https://ntfy.sh/', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json; charset=utf-8' },
              body: JSON.stringify({
                topic: ac.ownerAlertTopic,
                title: `🔐 [PC꺼짐 중 비밀번호 변경] ${targetProfileId} 섹션`,
                message: '현재 기기에 즉시 암호화 반영되었으며, PC 서버 기동 시 자동 동기화됩니다.',
                priority: 4,
                tags: ['lock']
              })
            }).catch(() => {});
          }
        }

        // If the currently unlocked profile rotated its own PIN on the server, silently refresh its rotated tokens in memory
        if (serverChanged && targetProfileId === STATE.unlockedProfile.profileId) {
          const refreshedVault = getEffectiveVaultObject(targetProfileId);
          if (refreshedVault) {
            const reUnlocked = await tryUnlockVaultWithPin(refreshedVault, newPin);
            if (reUnlocked.ok) {
              STATE.unlockedProfile = reUnlocked.profileData;
            }
          }
        }
        $('currentPinVerifyInput').value = '';
        $('newPinInput').value = '';
        $('newPinConfirmInput').value = '';
        msgBox.style.color = '#1b64da';
        msgBox.textContent = serverChanged
          ? '✅ 새 비밀번호(PBKDF2 600,000회)로 서버 볼트 재암호화가 완료되었습니다!'
          : '✅ 새 비밀번호로 암호화 적용 및 서버 동기화 예약이 완료되었습니다!';
        setTimeout(closeChangePinModal, 1300);
      } catch (err) {
        msgBox.textContent = err.message || '비밀번호 변경 중 오류가 발생했습니다.';
      } finally {
        btn.disabled = false;
        btn.textContent = '🔐 새 비밀번호로 암호화 저장하기';
      }
    });

    // Admin Private NTFY Config Save & Test Button (authenticated via 256-bit vault-protected adminApiToken, zero raw PIN retention)
    $('saveAdminNtfyBtn').addEventListener('click', async () => {
      const p = STATE.unlockedProfile;
      if (!p || !p.auditConfig || !p.auditConfig.isAdmin) return;
      const topic = $('adminNtfyTopicInput').value.trim();
      const enabled = $('adminNtfyEnableCheck').checked;
      const msg = $('adminNtfyStatusMsg');
      if (!/^[A-Za-z0-9_-]{6,64}$/.test(topic)) {
        msg.style.color = '#b91c1c';
        msg.textContent = '토픽명은 영문·숫자·하이픈 6~64자로 입력해 주세요.';
        return;
      }
      msg.style.color = '#1b64da';
      msg.textContent = '전송 중...';

      const apiUrl = resolveServerApiUrl('/api/family/admin-ntfy');
      let doneOnServer = false;
      if (apiUrl && p.auditConfig.adminApiToken) {
        try {
          const r = await fetch(apiUrl, {
            method: 'POST',
            mode: 'cors',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              adminApiToken: p.auditConfig.adminApiToken,
              ntfyTopic: topic,
              enabled,
              sendTest: true
            })
          });
          if (r.ok) {
            doneOnServer = true;
            p.auditConfig.ownerPrivateNtfyTopic = topic;
            p.auditConfig.ownerAlertTopic = enabled ? topic : '';
            msg.style.color = '#1b64da';
            msg.textContent = '서버 저장 및 내 스마트폰 NTFY 테스트 푸시 발송 완료!';
          }
        } catch (e) {}
      }

      if (!doneOnServer) {
        try {
          await fetch('https://ntfy.sh/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({
              topic,
              title: '🔔 [나만 보는 NTFY 알림 테스트] 가족 포털 연결 확인!',
              message: '클라우드 고정링크(PC OFF 상태)에서도 가족 로그인 시 이 채널로만 즉시 푸시가 도착합니다.',
              priority: 4,
              tags: ['white_check_mark', 'bell']
            })
          });
          p.auditConfig.ownerAlertTopic = enabled ? topic : '';
          msg.style.color = '#1b64da';
          msg.textContent = '내 스마트폰 NTFY 테스트 푸시 발송 완료!';
        } catch (e) {
          msg.style.color = '#b91c1c';
          msg.textContent = 'NTFY 발송 실패: 네트워크를 확인해 주세요.';
        }
      }
    });

    $('resetMyConditionsBtn').addEventListener('click', () => {
      if (!STATE.unlockedProfile) return;
      STATE.condState = getDefaultConditionsForProfile(STATE.unlockedProfile.profileId);
      STATE.activeScenarioId = '';
      saveProfilePrefs();
      renderLiveConditionEditor();
      refreshAllViews();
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
        STATE.regionOrder
          .slice(STATE.unlockedProfile.enabledRegionCountDefault)
          .forEach((k) => STATE.disabledRegions.add(k));
      }
      saveProfilePrefs();
      refreshAllViews();
    });

    document.querySelectorAll('#mainTabsNav .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    document.querySelectorAll('#subsFilterBar .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.subFilter = btn.getAttribute('data-subflt');
        document.querySelectorAll('#subsFilterBar .chip-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderSubscriptionsTab();
      });
    });

    document.querySelectorAll('#rentalsFilterBar .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.rentFilter = btn.getAttribute('data-rentflt');
        document.querySelectorAll('#rentalsFilterBar .chip-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderRentalsTab();
      });
    });

    $('onlyAffordableCheck').addEventListener('change', () => renderSalesTab());
    $('onlyDidimdolCheck').addEventListener('change', () => renderSalesTab());
    $('saleSortSelect').addEventListener('change', () => renderSalesTab());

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
      const csv =
        '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `가족부동산포털_접속로그_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
    });

    // Floating Auto-Calculator & Stacked Comparison List Event Wiring
    $('fcFoldBtn').addEventListener('click', () => setFloatingViewState('folded'));
    $('fcExpandBtn').addEventListener('click', () => setFloatingViewState('expanded'));
    $('fcFoldedClickArea').addEventListener('click', () => setFloatingViewState('expanded'));
    $('fcFoldedClickArea').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setFloatingViewState('expanded');
      }
    });
    $('fcCloseBtn').addEventListener('click', () => setFloatingViewState('closed'));
    $('fcFoldedCloseBtn').addEventListener('click', () => setFloatingViewState('closed'));
    $('fcLauncherBtn').addEventListener('click', () => setFloatingViewState('folded'));
    $('fcResetPosBtn').addEventListener('click', resetFloatingPositionToCorner);

    $('fcTrayAddCurrentBtn').setAttribute('data-origlabel', '+ 현재항목 추가');
    $('fcFoldedSaveBtn').setAttribute('data-origlabel', '+ 비교저장');
    $('fcExpandedSaveBtn').setAttribute('data-origlabel', '+ 비교저장');

    $('fcTrayAddCurrentBtn').addEventListener('click', () => addCurrentFloatingToCompare($('fcTrayAddCurrentBtn')));
    $('fcFoldedSaveBtn').addEventListener('click', () => addCurrentFloatingToCompare($('fcFoldedSaveBtn')));
    $('fcExpandedSaveBtn').addEventListener('click', () => addCurrentFloatingToCompare($('fcExpandedSaveBtn')));
    $('fcTrayClearBtn').addEventListener('click', clearAllCompareEntries);
    $('fcTrayToggleBodyBtn').addEventListener('click', () => {
      STATE.compareTrayCollapsed = !STATE.compareTrayCollapsed;
      saveProfilePrefs();
      renderFloatingCompareTray();
    });

    $('fcOpenFullCalcBtn').addEventListener('click', () => {
      setFloatingViewState('folded');
      switchTab('tab-calc');
      $('tab-calc').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    $('fcTypeSelect').addEventListener('change', () => {
      const idx = Number($('fcTypeSelect').value) || 0;
      const fc = STATE.floatingCalc;
      fc.selectedTypeIdx = idx;
      if (fc.mode === 'RENTAL') {
        const rt = (fc.rentalTypes || [])[idx];
        if (rt) {
          $('fcRentDepositInput').value = rt.depositManwon || 0;
          $('fcRentMonthlyInput').value = rt.monthlyRentManwon || 0;
          refreshFloatingCalcDisplay();
        }
        return;
      }
      const pt = (fc.priceTypes || [])[idx];
      if (pt) {
        fc.exclusiveM2 = pt.exclusiveM2 || 84;
        $('calcExclusiveM2').value = Number(fc.exclusiveM2.toFixed(2));
        if (pt.priceManwon > 0) {
          $('calcPriceManwon').value = pt.priceManwon;
        }
        renderCalculatorResults();
      }
    });

    $('fcPriceInput').addEventListener('input', () => {
      const v = Number($('fcPriceInput').value) || 0;
      if (v > 0) {
        $('calcPriceManwon').value = v;
        renderCalculatorResults();
      }
    });
    $('fcOwnCashInput').addEventListener('input', () => {
      $('calcOwnCashManwon').value = Math.max(0, Number($('fcOwnCashInput').value) || 0);
      renderCalculatorResults();
    });
    $('fcLoanProductSelect').addEventListener('change', () => {
      $('calcLoanProduct').value = $('fcLoanProductSelect').value;
      renderCalculatorResults();
    });
    $('fcRateInput').addEventListener('input', () => {
      const r = Number($('fcRateInput').value);
      if (r > 0) {
        $('calcBankRatePct').value = r;
        renderCalculatorResults();
      }
    });
    $('fcTermSelect').addEventListener('change', () => {
      $('calcLoanTermYears').value = $('fcTermSelect').value;
      renderCalculatorResults();
    });
    $('fcLivingCostInput').addEventListener('input', () => {
      STATE.floatingCalc.livingMonthlyOverride = Math.max(0, Number($('fcLivingCostInput').value) || 0);
      renderSalesTab();
      renderSubscriptionsTab();
      refreshFloatingCalcDisplay();
    });

    ['fcRentDepositInput', 'fcRentOwnCashInput', 'fcRentMonthlyInput', 'fcRentRateInput', 'fcRentLivingInput'].forEach(
      (rid) => {
        const el = $(rid);
        if (el) {
          el.addEventListener('input', refreshFloatingCalcDisplay);
          el.addEventListener('change', refreshFloatingCalcDisplay);
        }
      }
    );

    // Drag-to-move header for desktop screens (while remaining position:fixed to follow scroll)
    (function setupFloatingDrag() {
      const header = $('fcDragHeader');
      const dock = $('floatingCalcDock');
      if (!header || !dock) return;
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let origLeft = 0;
      let origTop = 0;

      header.addEventListener('pointerdown', (e) => {
        if (window.innerWidth <= 600) return;
        if (e.button !== 0) return;
        if (e.target.closest('button, a, input, select')) return;
        const rect = dock.getBoundingClientRect();
        dragging = true;
        startX = e.clientX;
        startY = e.clientY;
        origLeft = rect.left;
        origTop = rect.top;
        try {
          header.setPointerCapture(e.pointerId);
        } catch (err) {}
      });

      header.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        applyFloatingCustomPosition(origLeft + dx, origTop + dy);
      });

      const stopDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        try {
          header.releasePointerCapture(e.pointerId);
        } catch (err) {}
      };
      header.addEventListener('pointerup', stopDrag);
      header.addEventListener('pointercancel', stopDrag);

      window.addEventListener('resize', () => {
        if (window.innerWidth <= 600) {
          resetFloatingPositionToCorner();
        } else if (STATE.floatingCalc.customPos && STATE.floatingCalc.viewState === 'expanded') {
          applyFloatingCustomPosition(STATE.floatingCalc.customPos.left, STATE.floatingCalc.customPos.top);
        }
      });
    })();
  }

  document.addEventListener('DOMContentLoaded', initPortal);
})();
