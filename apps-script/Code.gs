/**
 * Game Development Studio — Server-Gated Email Approval Gateway
 * Deploy as a Google Apps Script Web App:
 *   Execute as: Me (dreadcomrade@gmail.com)
 *   Who has access: Anyone
 *
 * ZERO real secrets are stored in this repository template.
 * Run `npx tsx scripts/setup-access-gateway.ts` locally to generate
 * `.vault-source/StudioAccessGateway.gs` (gitignored) with your secrets injected.
 */

var PLACEHOLDER_CONFIG = {
  VAULT_MASTER_KEY: '__VAULT_MASTER_KEY__',
  ADMIN_PASSWORD_SALT: '__ADMIN_PASSWORD_SALT__',
  ADMIN_PASSWORD_HASH: '__ADMIN_PASSWORD_HASH__',
  ADMIN_EMAIL: 'dreadcomrade@gmail.com',
  PORTAL_URL: 'https://dread-comrade.github.io/black-tigers-wing/',
  SHIELD_ICON_URL: 'https://dread-comrade.github.io/black-tigers-wing/icons/auth-shield.png',
  STUDIO_LABEL: 'GAME DEVELOPMENT STUDIO',
};

var DEFAULT_POLICY = {
  adminEmail: PLACEHOLDER_CONFIG.ADMIN_EMAIL,
  allowPasswordlessRequest: true,
  requireApprovalForPassword: true,
  alertOnFailedPassword: true,
  requestTtlSeconds: 600,
};

var SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
var MAX_AUDIT_ENTRIES = 40;
var MAX_PENDING_ENTRIES = 25;
var FAILED_ALERT_COOLDOWN_MS = 60 * 1000; // 1 alert per 60 seconds

/**
 * Run this function ONCE inside the Apps Script editor after pasting.
 */
function initializeProperties() {
  var props = PropertiesService.getScriptProperties();
  if (
    !PLACEHOLDER_CONFIG.VAULT_MASTER_KEY ||
    PLACEHOLDER_CONFIG.VAULT_MASTER_KEY.indexOf('__') === 0
  ) {
    throw new Error(
      'Placeholders not injected! Use the generated .vault-source/StudioAccessGateway.gs file.',
    );
  }
  props.setProperty('VAULT_MASTER_KEY', PLACEHOLDER_CONFIG.VAULT_MASTER_KEY);
  props.setProperty('ADMIN_PASSWORD_SALT', PLACEHOLDER_CONFIG.ADMIN_PASSWORD_SALT);
  props.setProperty('ADMIN_PASSWORD_HASH', PLACEHOLDER_CONFIG.ADMIN_PASSWORD_HASH);
  props.setProperty('ADMIN_EMAIL', PLACEHOLDER_CONFIG.ADMIN_EMAIL);
  props.setProperty('PORTAL_URL', PLACEHOLDER_CONFIG.PORTAL_URL);
  props.setProperty('SHIELD_ICON_URL', PLACEHOLDER_CONFIG.SHIELD_ICON_URL);
  props.setProperty('STUDIO_LABEL', PLACEHOLDER_CONFIG.STUDIO_LABEL);
  if (!props.getProperty('POLICY_JSON')) {
    props.setProperty('POLICY_JSON', JSON.stringify(DEFAULT_POLICY));
  }
  if (!props.getProperty('AUTH_SEQ')) {
    props.setProperty('AUTH_SEQ', '0');
  }
  if (!props.getProperty('PENDING_REQUESTS_JSON')) {
    props.setProperty('PENDING_REQUESTS_JSON', '[]');
  }
  if (!props.getProperty('AUDIT_LOG_JSON')) {
    props.setProperty('AUDIT_LOG_JSON', '[]');
  }
  if (!props.getProperty('ADMIN_SESSIONS_JSON')) {
    props.setProperty('ADMIN_SESSIONS_JSON', '[]');
  }
  Logger.log('Studio Access Gateway initialized for ' + PLACEHOLDER_CONFIG.ADMIN_EMAIL);
}

/* -------------------------------------------------------------------------- */
/* HTTP Handlers                                                              */
/* -------------------------------------------------------------------------- */

function doGet(e) {
  var params = (e && e.parameter) || {};
  var action = String(params.action || '').trim().toLowerCase();

  if (action === 'approve' || action === 'deny') {
    return handleDecisionLink(action, String(params.id || ''), String(params.token || ''));
  }

  return jsonResponse({
    ok: true,
    service: 'studio-access-gateway',
    status: 'online',
    message: 'Game Development Studio Email Approval Gateway is active.',
  });
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(raw);
    var action = String(body.action || '').trim();

    if (action === 'ping') {
      var policy = getPolicy();
      return jsonResponse({
        ok: true,
        service: 'studio-access-gateway',
        adminEmail: policy.adminEmail,
        policy: {
          adminEmail: policy.adminEmail,
          allowPasswordlessRequest: policy.allowPasswordlessRequest,
          requireApprovalForPassword: policy.requireApprovalForPassword,
          alertOnFailedPassword: policy.alertOnFailedPassword,
          requestTtlSeconds: policy.requestTtlSeconds,
        },
      });
    }

    if (action === 'request') {
      return handleAccessRequest(body);
    }

    if (action === 'poll') {
      return handlePoll(body);
    }

    if (action === 'cancel') {
      return handleCancel(body);
    }

    if (action === 'decide') {
      var decisionAction = String(body.decision || '').trim().toLowerCase();
      if (decisionAction !== 'approve' && decisionAction !== 'deny') {
        return jsonResponse({ ok: false, outcome: 'invalid', error: 'Invalid decision action.' });
      }
      var outcomeRes = processDecision(
        decisionAction,
        String(body.requestId || ''),
        String(body.token || ''),
      );
      return jsonResponse({
        ok: true,
        outcome: outcomeRes.outcome,
        authCode: outcomeRes.authCode,
        station: outcomeRes.station,
        method: outcomeRes.method,
        timeZ: outcomeRes.timeZ,
        message: outcomeRes.message,
      });
    }

    if (action === 'get_admin_access_state') {
      return handleGetAdminState(body);
    }

    if (action === 'update_policy') {
      return handleUpdatePolicy(body);
    }

    if (action === 'resolve_pending') {
      return handleResolvePending(body);
    }

    if (action === 'send_test_email') {
      return handleSendTestEmail(body);
    }

    return jsonResponse({ ok: false, error: 'Unknown action.' });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : 'Internal gateway error.',
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Core Request / Poll / Cancel / Decision Logic                              */
/* -------------------------------------------------------------------------- */

function handleAccessRequest(body) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var props = PropertiesService.getScriptProperties();
    var policy = getPolicy();
    var now = Date.now();
    var kind = String(body.kind || 'passwordless').toLowerCase();
    var station = sanitizeShort(body.station || 'TERMINAL-01', 40).toUpperCase();
    var device = sanitizeShort(body.device || '', 80);
    var note = sanitizeShort(body.note || '', 120);
    var timeZ = formatUtcZTime(new Date(now));
    var timeIst = formatIstTime(new Date(now));

    var methodLabel = 'ADMIN REQ [NO PWD]';

    if (kind === 'password') {
      methodLabel = 'PWD ENTRY';
      var password = String(body.password || '');
      if (!password) {
        return jsonResponse({ ok: false, code: 'INVALID_PASSWORD', error: 'Password is required.' });
      }
      var salt = props.getProperty('ADMIN_PASSWORD_SALT') || '';
      var expectedHash = props.getProperty('ADMIN_PASSWORD_HASH') || '';
      var actualHash = sha256Hex(salt + ':' + password);
      if (!salt || !expectedHash || !constantTimeEqual(actualHash, expectedHash)) {
        var failedSeq = nextAuthSeq(props);
        var failedCode = formatAuthSecTag(failedSeq);
        appendAudit({
          id: 'FAIL-' + shortId(),
          authCode: failedCode,
          time: new Date(now).toISOString(),
          timeZ: timeZ,
          station: station,
          device: device,
          method: 'PWD ENTRY [FAILED]',
          status: 'blocked',
        });

        if (policy.alertOnFailedPassword) {
          var lastAlert = Number(props.getProperty('LAST_FAILED_ALERT_AT') || '0');
          if (now - lastAlert >= FAILED_ALERT_COOLDOWN_MS) {
            props.setProperty('LAST_FAILED_ALERT_AT', String(now));
            sendAccessEmail({
              to: policy.adminEmail,
              authCode: failedCode,
              station: station,
              device: device,
              note: note,
              method: 'PWD ENTRY [FAILED]',
              timeZ: timeZ,
              timeIst: timeIst,
              requestId: 'ALERT-' + shortId(),
              ttlMinutes: Math.max(1, Math.round(policy.requestTtlSeconds / 60)),
            });
          }
        }

        return jsonResponse({
          ok: false,
          code: 'INVALID_PASSWORD',
          error: 'Incorrect admin password.',
        });
      }

      // If admin explicitly disabled email confirmation for PWD ENTRY
      if (policy.requireApprovalForPassword === false) {
        var directSeq = nextAuthSeq(props);
        var directCode = formatAuthSecTag(directSeq);
        var directSession = mintAdminSession(props, station, 'PWD ENTRY');
        appendAudit({
          id: 'PWD-' + shortId(),
          authCode: directCode,
          time: new Date(now).toISOString(),
          timeZ: timeZ,
          station: station,
          device: device,
          method: 'PWD ENTRY',
          status: 'approved',
        });
        return jsonResponse({
          ok: true,
          status: 'approved',
          authCode: directCode,
          station: station,
          method: 'PWD ENTRY',
          timeZ: timeZ,
          vaultKey: props.getProperty('VAULT_MASTER_KEY'),
          adminSessionToken: directSession,
        });
      }
    } else {
      if (policy.allowPasswordlessRequest === false) {
        return jsonResponse({
          ok: false,
          code: 'DISABLED',
          error: 'Passwordless admin requests are disabled by studio policy.',
        });
      }
      methodLabel = 'ADMIN REQ [NO PWD]';
    }

    var seq = nextAuthSeq(props);
    var authCode = formatAuthSecTag(seq);
    var requestId = 'REQ-' + shortId();
    var ttlMs = Math.max(60, Number(policy.requestTtlSeconds) || 600) * 1000;
    var expiresAt = now + ttlMs;
    var pollSecret = secureToken();
    var approveToken = secureToken();
    var denyToken = secureToken();

    var pending = loadPending(props, now);
    pending.unshift({
      requestId: requestId,
      authCode: authCode,
      station: station,
      device: device,
      note: note,
      method: methodLabel,
      status: 'pending',
      createdAt: now,
      timeZ: timeZ,
      expiresAt: expiresAt,
      pollSecret: pollSecret,
      approveToken: approveToken,
      denyToken: denyToken,
      keyDelivered: false,
    });
    if (pending.length > MAX_PENDING_ENTRIES) {
      pending = pending.slice(0, MAX_PENDING_ENTRIES);
    }
    props.setProperty('PENDING_REQUESTS_JSON', JSON.stringify(pending));

    var portalUrl = props.getProperty('PORTAL_URL') || PLACEHOLDER_CONFIG.PORTAL_URL;
    if (portalUrl.charAt(portalUrl.length - 1) !== '/') portalUrl += '/';
    var approveUrl =
      portalUrl +
      '#access-decision?action=approve&id=' +
      encodeURIComponent(requestId) +
      '&token=' +
      encodeURIComponent(approveToken);
    var denyUrl =
      portalUrl +
      '#access-decision?action=deny&id=' +
      encodeURIComponent(requestId) +
      '&token=' +
      encodeURIComponent(denyToken);

    sendAccessEmail({
      to: policy.adminEmail,
      authCode: authCode,
      station: station,
      device: device,
      note: note,
      method: methodLabel,
      timeZ: timeZ,
      timeIst: timeIst,
      requestId: requestId,
      ttlMinutes: Math.max(1, Math.round(ttlMs / 60000)),
      approveUrl: approveUrl,
      denyUrl: denyUrl,
    });

    return jsonResponse({
      ok: true,
      status: 'pending',
      requestId: requestId,
      authCode: authCode,
      station: station,
      method: methodLabel,
      timeZ: timeZ,
      expiresAt: expiresAt,
      pollSecret: pollSecret,
    });
  } finally {
    lock.releaseLock();
  }
}

function handlePoll(body) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var props = PropertiesService.getScriptProperties();
    var now = Date.now();
    var requestId = String(body.requestId || '');
    var pollSecret = String(body.pollSecret || '');
    var pending = loadPending(props, now);
    var item = findByRequestId(pending, requestId);

    if (!item || !pollSecret || !constantTimeEqual(item.pollSecret, pollSecret)) {
      return jsonResponse({ ok: false, status: 'expired', error: 'Request not found or expired.' });
    }

    if (item.status === 'pending' && now > item.expiresAt) {
      item.status = 'expired';
      props.setProperty('PENDING_REQUESTS_JSON', JSON.stringify(pending));
      appendAudit({
        id: item.requestId,
        authCode: item.authCode,
        time: new Date(now).toISOString(),
        timeZ: item.timeZ,
        station: item.station,
        device: item.device,
        method: item.method,
        status: 'expired',
      });
      return jsonResponse({ ok: true, status: 'expired' });
    }

    if (item.status === 'approved') {
      if (item.keyDelivered) {
        return jsonResponse({ ok: true, status: 'consumed' });
      }
      item.keyDelivered = true;
      props.setProperty('PENDING_REQUESTS_JSON', JSON.stringify(pending));
      var sessionToken = mintAdminSession(props, item.station, item.method);
      return jsonResponse({
        ok: true,
        status: 'approved',
        vaultKey: props.getProperty('VAULT_MASTER_KEY'),
        adminSessionToken: sessionToken,
        method: item.method,
        station: item.station,
      });
    }

    return jsonResponse({
      ok: true,
      status: item.status,
      expiresAt: item.expiresAt,
    });
  } finally {
    lock.releaseLock();
  }
}

function handleCancel(body) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var props = PropertiesService.getScriptProperties();
    var now = Date.now();
    var requestId = String(body.requestId || '');
    var pollSecret = String(body.pollSecret || '');
    var pending = loadPending(props, now);
    var item = findByRequestId(pending, requestId);

    if (item && pollSecret && constantTimeEqual(item.pollSecret, pollSecret) && item.status === 'pending') {
      item.status = 'cancelled';
      props.setProperty('PENDING_REQUESTS_JSON', JSON.stringify(pending));
      appendAudit({
        id: item.requestId,
        authCode: item.authCode,
        time: new Date(now).toISOString(),
        timeZ: item.timeZ,
        station: item.station,
        device: item.device,
        method: item.method,
        status: 'cancelled',
      });
    }
    return jsonResponse({ ok: true, status: 'cancelled' });
  } finally {
    lock.releaseLock();
  }
}

function processDecision(action, requestId, token) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var props = PropertiesService.getScriptProperties();
    var now = Date.now();
    var pending = loadPending(props, now);
    var item = findByRequestId(pending, requestId);

    if (!item || !token) {
      return {
        outcome: 'invalid',
        authCode: 'AUTH-SEC // 00',
        station: 'UNKNOWN',
        method: 'UNKNOWN',
        timeZ: formatUtcZTime(new Date(now)),
        message: 'This verification link is invalid or was already consumed.',
      };
    }

    var expectedToken = action === 'approve' ? item.approveToken : item.denyToken;
    if (!expectedToken || !constantTimeEqual(expectedToken, token)) {
      return {
        outcome: 'invalid',
        authCode: item.authCode,
        station: item.station,
        method: item.method,
        timeZ: item.timeZ,
        message: 'This verification link is invalid or was already consumed.',
      };
    }

    if (item.status !== 'pending') {
      var prevOutcome = item.status === 'approved' ? 'approved' : item.status === 'denied' ? 'denied' : 'expired';
      return {
        outcome: prevOutcome,
        authCode: item.authCode,
        station: item.station,
        method: item.method,
        timeZ: item.timeZ,
        message: 'This request was already processed as ' + item.status.toUpperCase() + '.',
      };
    }

    if (now > item.expiresAt) {
      item.status = 'expired';
      props.setProperty('PENDING_REQUESTS_JSON', JSON.stringify(pending));
      appendAudit({
        id: item.requestId,
        authCode: item.authCode,
        time: new Date(now).toISOString(),
        timeZ: item.timeZ,
        station: item.station,
        device: item.device,
        method: item.method,
        status: 'expired',
      });
      return {
        outcome: 'expired',
        authCode: item.authCode,
        station: item.station,
        method: item.method,
        timeZ: item.timeZ,
        message: 'This approval link has expired. Ask the requester to submit a new request.',
      };
    }

    item.status = action === 'approve' ? 'approved' : 'denied';
    item.resolvedAt = now;
    props.setProperty('PENDING_REQUESTS_JSON', JSON.stringify(pending));
    appendAudit({
      id: item.requestId,
      authCode: item.authCode,
      time: new Date(now).toISOString(),
      timeZ: item.timeZ,
      station: item.station,
      device: item.device,
      method: item.method,
      status: item.status,
    });

    return {
      outcome: item.status,
      authCode: item.authCode,
      station: item.station,
      method: item.method,
      timeZ: item.timeZ,
      message:
        item.status === 'approved'
          ? 'Authorization recorded. The waiting terminal will decrypt and unlock automatically.'
          : 'Request rejected. No decryption key was released.',
    };
  } finally {
    lock.releaseLock();
  }
}

function handleDecisionLink(action, requestId, token) {
  var result = processDecision(action, requestId, token);
  return htmlDecisionOutput(
    result.outcome,
    result.authCode,
    result.station,
    result.method,
    result.timeZ,
    result.message,
  );
}

/* -------------------------------------------------------------------------- */
/* Admin-Authenticated Actions                                                */
/* -------------------------------------------------------------------------- */

function handleGetAdminState(body) {
  if (!verifyAdminSession(String(body.adminSessionToken || ''))) {
    return jsonResponse({ ok: false, code: 'UNAUTHORIZED', error: 'Admin session expired or invalid.' });
  }
  var props = PropertiesService.getScriptProperties();
  var now = Date.now();
  var pending = loadPending(props, now)
    .filter(function (p) {
      return p.status === 'pending' && now <= p.expiresAt;
    })
    .map(function (p) {
      return {
        requestId: p.requestId,
        authCode: p.authCode,
        station: p.station,
        device: p.device,
        note: p.note,
        method: p.method,
        status: p.status,
        timeZ: p.timeZ,
        createdAt: p.createdAt,
        expiresAt: p.expiresAt,
      };
    });

  return jsonResponse({
    ok: true,
    policy: getPolicy(),
    pendingRequests: pending,
    auditLog: loadAudit(props),
  });
}

function handleUpdatePolicy(body) {
  if (!verifyAdminSession(String(body.adminSessionToken || ''))) {
    return jsonResponse({ ok: false, code: 'UNAUTHORIZED', error: 'Admin session expired or invalid.' });
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var next = body.policy || {};
    var current = getPolicy();
    var email = sanitizeShort(next.adminEmail || current.adminEmail, 120).toLowerCase();
    if (email.indexOf('@') < 1 || email.indexOf('.') < 3) {
      return jsonResponse({ ok: false, error: 'Please enter a valid admin email address.' });
    }
    var ttl = Number(next.requestTtlSeconds || current.requestTtlSeconds);
    if (!isFinite(ttl) || ttl < 120 || ttl > 1800) {
      ttl = 600;
    }
    var updated = {
      adminEmail: email,
      allowPasswordlessRequest: Boolean(next.allowPasswordlessRequest),
      requireApprovalForPassword: Boolean(next.requireApprovalForPassword),
      alertOnFailedPassword: Boolean(next.alertOnFailedPassword),
      requestTtlSeconds: Math.round(ttl),
    };
    var props = PropertiesService.getScriptProperties();
    props.setProperty('POLICY_JSON', JSON.stringify(updated));
    props.setProperty('ADMIN_EMAIL', updated.adminEmail);
    return jsonResponse({ ok: true, policy: updated });
  } finally {
    lock.releaseLock();
  }
}

function handleResolvePending(body) {
  if (!verifyAdminSession(String(body.adminSessionToken || ''))) {
    return jsonResponse({ ok: false, code: 'UNAUTHORIZED', error: 'Admin session expired or invalid.' });
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var props = PropertiesService.getScriptProperties();
    var now = Date.now();
    var requestId = String(body.requestId || '');
    var decision = body.decision === 'approve' ? 'approved' : 'denied';
    var pending = loadPending(props, now);
    var item = findByRequestId(pending, requestId);
    if (!item || item.status !== 'pending') {
      return jsonResponse({ ok: false, error: 'Pending request not found or already resolved.' });
    }
    item.status = decision;
    item.resolvedAt = now;
    props.setProperty('PENDING_REQUESTS_JSON', JSON.stringify(pending));
    appendAudit({
      id: item.requestId,
      authCode: item.authCode,
      time: new Date(now).toISOString(),
      timeZ: item.timeZ,
      station: item.station,
      device: item.device,
      method: item.method,
      status: decision,
    });
    return jsonResponse({ ok: true, status: decision });
  } finally {
    lock.releaseLock();
  }
}

function handleSendTestEmail(body) {
  if (!verifyAdminSession(String(body.adminSessionToken || ''))) {
    return jsonResponse({ ok: false, code: 'UNAUTHORIZED', error: 'Admin session expired or invalid.' });
  }
  var props = PropertiesService.getScriptProperties();
  var policy = getPolicy();
  var now = new Date();
  var method =
    body.method === 'PWD ENTRY'
      ? 'PWD ENTRY'
      : body.method === 'PWD ENTRY [FAILED]'
        ? 'PWD ENTRY [FAILED]'
        : 'ADMIN REQ [NO PWD]';
  var seq = nextAuthSeq(props);
  var authCode = formatAuthSecTag(seq);
  var portalUrl = props.getProperty('PORTAL_URL') || PLACEHOLDER_CONFIG.PORTAL_URL;
  if (portalUrl.charAt(portalUrl.length - 1) !== '/') portalUrl += '/';

  sendAccessEmail({
    to: policy.adminEmail,
    authCode: authCode,
    station: 'TERMINAL-04',
    device: 'Settings Test Preview',
    note: 'Simulated dispatch from Access Settings',
    method: method,
    timeZ: formatUtcZTime(now),
    timeIst: formatIstTime(now),
    requestId: 'TEST-' + shortId(),
    ttlMinutes: Math.max(1, Math.round(policy.requestTtlSeconds / 60)),
    approveUrl: portalUrl + '#access-decision?action=approve&test=1',
    denyUrl: portalUrl + '#access-decision?action=deny&test=1',
    isTest: true,
  });

  return jsonResponse({ ok: true, sentTo: policy.adminEmail, method: method });
}

/* -------------------------------------------------------------------------- */
/* Helpers & Tactical Dark HUD Email Renderer                                 */
/* -------------------------------------------------------------------------- */

function getPolicy() {
  var props = PropertiesService.getScriptProperties();
  var raw = props.getProperty('POLICY_JSON');
  var fallbackEmail = props.getProperty('ADMIN_EMAIL') || PLACEHOLDER_CONFIG.ADMIN_EMAIL;
  try {
    var parsed = raw ? JSON.parse(raw) : {};
    return {
      adminEmail: parsed.adminEmail || fallbackEmail,
      allowPasswordlessRequest:
        typeof parsed.allowPasswordlessRequest === 'boolean'
          ? parsed.allowPasswordlessRequest
          : DEFAULT_POLICY.allowPasswordlessRequest,
      requireApprovalForPassword:
        typeof parsed.requireApprovalForPassword === 'boolean'
          ? parsed.requireApprovalForPassword
          : DEFAULT_POLICY.requireApprovalForPassword,
      alertOnFailedPassword:
        typeof parsed.alertOnFailedPassword === 'boolean'
          ? parsed.alertOnFailedPassword
          : DEFAULT_POLICY.alertOnFailedPassword,
      requestTtlSeconds: Number(parsed.requestTtlSeconds) || DEFAULT_POLICY.requestTtlSeconds,
    };
  } catch (err) {
    return {
      adminEmail: fallbackEmail,
      allowPasswordlessRequest: true,
      requireApprovalForPassword: true,
      alertOnFailedPassword: true,
      requestTtlSeconds: 600,
    };
  }
}

function loadPending(props, now) {
  try {
    var list = JSON.parse(props.getProperty('PENDING_REQUESTS_JSON') || '[]');
    var cutoff = now - 24 * 60 * 60 * 1000;
    return Array.isArray(list)
      ? list.filter(function (item) {
          return item && item.createdAt > cutoff;
        })
      : [];
  } catch (err) {
    return [];
  }
}

function loadAudit(props) {
  try {
    var list = JSON.parse(props.getProperty('AUDIT_LOG_JSON') || '[]');
    return Array.isArray(list) ? list : [];
  } catch (err) {
    return [];
  }
}

function appendAudit(entry) {
  var props = PropertiesService.getScriptProperties();
  var log = loadAudit(props);
  log.unshift(entry);
  if (log.length > MAX_AUDIT_ENTRIES) {
    log = log.slice(0, MAX_AUDIT_ENTRIES);
  }
  props.setProperty('AUDIT_LOG_JSON', JSON.stringify(log));
}

function mintAdminSession(props, station, method) {
  var now = Date.now();
  var sessions = [];
  try {
    sessions = JSON.parse(props.getProperty('ADMIN_SESSIONS_JSON') || '[]');
  } catch (err) {
    sessions = [];
  }
  sessions = sessions.filter(function (s) {
    return s && s.expiresAt > now;
  });
  var token = secureToken();
  sessions.unshift({
    token: token,
    station: station,
    method: method,
    expiresAt: now + SESSION_TTL_MS,
  });
  if (sessions.length > 10) sessions = sessions.slice(0, 10);
  props.setProperty('ADMIN_SESSIONS_JSON', JSON.stringify(sessions));
  return token;
}

function verifyAdminSession(token) {
  if (!token) return false;
  var props = PropertiesService.getScriptProperties();
  var now = Date.now();
  try {
    var sessions = JSON.parse(props.getProperty('ADMIN_SESSIONS_JSON') || '[]');
    for (var i = 0; i < sessions.length; i++) {
      var s = sessions[i];
      if (s && s.expiresAt > now && constantTimeEqual(s.token, token)) {
        return true;
      }
    }
  } catch (err) {
    return false;
  }
  return false;
}

function findByRequestId(list, requestId) {
  for (var i = 0; i < list.length; i++) {
    if (list[i] && list[i].requestId === requestId) return list[i];
  }
  return null;
}

function nextAuthSeq(props) {
  var seq = Number(props.getProperty('AUTH_SEQ') || '0') + 1;
  props.setProperty('AUTH_SEQ', String(seq));
  return seq;
}

function formatAuthSecTag(seq) {
  var s = String(seq);
  while (s.length < 2) s = '0' + s;
  return 'AUTH-SEC // ' + s;
}

function formatUtcZTime(date) {
  var hh = String(date.getUTCHours());
  var mm = String(date.getUTCMinutes());
  if (hh.length < 2) hh = '0' + hh;
  if (mm.length < 2) mm = '0' + mm;
  return hh + mm + 'Z';
}

function formatIstTime(date) {
  try {
    return Utilities.formatDate(date, 'Asia/Kolkata', 'dd MMM HH:mm') + ' IST';
  } catch (err) {
    return date.toISOString().slice(11, 16) + ' UTC';
  }
}

function secureToken() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function shortId() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase();
}

function sha256Hex(input) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    input,
    Utilities.Charset.UTF_8,
  );
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var v = bytes[i] & 0xff;
    var h = v.toString(16);
    if (h.length < 2) h = '0' + h;
    hex += h;
  }
  return hex;
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function sanitizeShort(value, maxLen) {
  return String(value || '')
    .replace(/[\r\n<>]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function sendAccessEmail(p) {
  var props = PropertiesService.getScriptProperties();
  var studio = props.getProperty('STUDIO_LABEL') || PLACEHOLDER_CONFIG.STUDIO_LABEL;
  var shieldUrl = props.getProperty('SHIELD_ICON_URL') || PLACEHOLDER_CONFIG.SHIELD_ICON_URL;
  var isFailed = p.method === 'PWD ENTRY [FAILED]';
  var testPrefix = p.isTest ? '[TEST] ' : '';
  var subject = isFailed
    ? testPrefix + '[' + p.authCode + '] ALERT: Failed Password Entry (' + p.station + ')'
    : testPrefix + '[' + p.authCode + '] ACCESS REQUEST — ' + p.method + ' (' + p.station + ')';

  var heading = isFailed ? 'ACCESS BLOCKED' : 'ACCESS REQUEST';
  var subtitle = isFailed ? 'FAILED PASSWORD ATTEMPT DETECTED' : 'ADMIN CONSOLE VERIFICATION';
  var meta = [p.device, p.note].filter(Boolean).map(escapeHtml).join(' &middot; ');
  var timeHtml = p.timeIst
    ? escapeHtml(p.timeZ) + ' <span style="color:#71717A;font-size:11px;">(' + escapeHtml(p.timeIst) + ')</span>'
    : escapeHtml(p.timeZ);

  var actionHtml = isFailed
    ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:26px;"><tr><td align="center" style="border:1px solid #52525B;background-color:#121418;padding:13px 16px;font-family:\'Courier New\',Courier,monospace;font-size:11px;font-weight:700;letter-spacing:2px;color:#E4E4E7;">SECURITY ALERT // ACCESS BLOCKED</td></tr></table>'
    : '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;"><tr>' +
      '<td width="48%" valign="top" style="padding-right:6px;"><a href="' + escapeHtml(p.approveUrl || '#') + '" target="_blank" rel="noopener noreferrer" style="display:block;width:100%;box-sizing:border-box;background-color:#F4F4F5;color:#0A0C0F;border:1px solid #F4F4F5;text-decoration:none;text-align:center;padding:13px 8px;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">AUTHORIZE</a></td>' +
      '<td width="4%" style="font-size:0;line-height:0;">&nbsp;</td>' +
      '<td width="48%" valign="top" style="padding-left:6px;"><a href="' + escapeHtml(p.denyUrl || '#') + '" target="_blank" rel="noopener noreferrer" style="display:block;width:100%;box-sizing:border-box;background-color:#181A1F;color:#E4E4E7;border:1px solid #4A4F59;text-decoration:none;text-align:center;padding:13px 8px;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">DENY</a></td>' +
      '</tr></table>';

  var footer = isFailed
    ? 'REQ ' + escapeHtml(p.requestId) + ' &nbsp;&middot;&nbsp; VAULT SEALED &nbsp;&middot;&nbsp; ' + escapeHtml(studio)
    : 'REQ ' + escapeHtml(p.requestId) + ' &nbsp;&middot;&nbsp; EXPIRES IN ' + p.ttlMinutes + ' MIN &nbsp;&middot;&nbsp; ' + escapeHtml(studio);

  var html =
    '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>' +
    '<body style="margin:0;padding:0;background-color:#0A0C0F;color:#F4F4F5;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0A0C0F;padding:36px 14px;"><tr><td align="center">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;background-color:#181A1F;border:1px solid #2E333B;">' +
    '<tr><td style="padding:14px 20px 0 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
    '<td align="left" valign="top" width="16" style="border-top:2px solid #71717A;border-left:2px solid #71717A;font-size:0;line-height:0;height:14px;">&nbsp;</td>' +
    '<td align="right" valign="top" style="font-family:\'Courier New\',Courier,monospace;font-size:10px;letter-spacing:1.4px;color:#71717A;padding-right:10px;">' + escapeHtml(p.authCode) + '</td>' +
    '<td align="right" valign="top" width="16" style="border-top:2px solid #71717A;border-right:2px solid #71717A;font-size:0;line-height:0;height:14px;">&nbsp;</td>' +
    '</tr></table></td></tr>' +
    '<tr><td style="padding:10px 34px 16px 34px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
    '<tr><td align="center" style="padding-bottom:14px;"><img src="' + escapeHtml(shieldUrl) + '" width="54" height="54" alt="[SHIELD]" style="display:block;border:0;margin:0 auto;" /></td></tr>' +
    '<tr><td align="center" style="font-family:Arial,Helvetica,sans-serif;font-size:24px;font-weight:800;letter-spacing:2.4px;color:#F4F4F5;">' + heading + '</td></tr>' +
    '<tr><td align="center" style="padding-top:6px;font-family:\'Courier New\',Courier,monospace;font-size:11px;letter-spacing:2px;color:#8A9099;">' + subtitle + (p.isTest ? '<div style="margin-top:8px;display:inline-block;padding:2px 8px;border:1px solid #3F444E;color:#A1A1AA;font-size:10px;letter-spacing:1.5px;">TEST PREVIEW</div>' : '') + '</td></tr>' +
    '</table>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:26px;border-top:1px solid #2A2E36;">' +
    '<tr><td style="padding:14px 4px;border-bottom:1px solid #2A2E36;font-family:\'Courier New\',Courier,monospace;font-size:12px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="112" valign="top" style="color:#8A9099;letter-spacing:1.2px;font-size:11px;">&bull; STATION:</td><td valign="top" style="color:#F4F4F5;font-weight:700;">' + escapeHtml(p.station) + (meta ? '<div style="font-weight:400;font-size:10px;color:#71717A;margin-top:3px;">' + meta + '</div>' : '') + '</td></tr></table></td></tr>' +
    '<tr><td style="padding:14px 4px;border-bottom:1px solid #2A2E36;font-family:\'Courier New\',Courier,monospace;font-size:12px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="112" valign="top" style="color:#8A9099;letter-spacing:1.2px;font-size:11px;">&bull; METHOD:</td><td valign="top" style="color:#F4F4F5;font-weight:700;">' + escapeHtml(p.method) + '</td></tr></table></td></tr>' +
    '<tr><td style="padding:14px 4px;border-bottom:1px solid #2A2E36;font-family:\'Courier New\',Courier,monospace;font-size:12px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="112" valign="top" style="color:#8A9099;letter-spacing:1.2px;font-size:11px;">&bull; TIME:</td><td valign="top" style="color:#F4F4F5;font-weight:700;">' + timeHtml + '</td></tr></table></td></tr>' +
    '</table>' + actionHtml +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;"><tr><td align="center" style="font-family:\'Courier New\',Courier,monospace;font-size:10px;letter-spacing:1.2px;color:#666B75;">' + footer + '</td></tr></table>' +
    '</td></tr>' +
    '<tr><td style="padding:0 20px 14px 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
    '<td align="left" valign="bottom" width="16" style="border-bottom:2px solid #71717A;border-left:2px solid #71717A;font-size:0;line-height:0;height:14px;">&nbsp;</td>' +
    '<td>&nbsp;</td>' +
    '<td align="right" valign="bottom" width="16" style="border-bottom:2px solid #71717A;border-right:2px solid #71717A;font-size:0;line-height:0;height:14px;">&nbsp;</td>' +
    '</tr></table></td></tr></table></td></tr></table></body></html>';

  var text =
    p.authCode + ' — ' + studio + '\n' +
    heading + ' (' + subtitle + ')\n' +
    '• STATION: ' + p.station + (p.device ? ' (' + p.device + ')' : '') + '\n' +
    '• METHOD: ' + p.method + '\n' +
    '• TIME: ' + p.timeZ + (p.timeIst ? ' (' + p.timeIst + ')' : '') + '\n' +
    '• REQUEST ID: ' + p.requestId + '\n' +
    (isFailed
      ? 'SECURITY ALERT // ACCESS BLOCKED. Vault remains encrypted.'
      : 'AUTHORIZE: ' + (p.approveUrl || '') + '\nDENY: ' + (p.denyUrl || ''));

  MailApp.sendEmail({
    to: p.to,
    subject: subject,
    body: text,
    htmlBody: html,
    name: studio + ' Security',
  });
}

function htmlDecisionOutput(outcome, authCode, station, method, timeZ, customMsg) {
  var props = PropertiesService.getScriptProperties();
  var studio = escapeHtml(props.getProperty('STUDIO_LABEL') || PLACEHOLDER_CONFIG.STUDIO_LABEL);
  var shieldUrl = escapeHtml(props.getProperty('SHIELD_ICON_URL') || PLACEHOLDER_CONFIG.SHIELD_ICON_URL);

  var title = 'REQUEST EXPIRED';
  var subtitle = 'VERIFICATION WINDOW CLOSED';
  var statusLine = 'STATUS: EXPIRED // NO KEY RELEASED';
  var accent = '#A1A1AA';
  var message = customMsg || 'This approval link has expired or was already processed.';

  if (outcome === 'approved') {
    title = 'ACCESS AUTHORIZED';
    subtitle = 'ONE-TIME VAULT KEY RELEASED';
    statusLine = 'STATUS: APPROVED // SESSION ACTIVE';
    accent = '#6EE7B7';
    message = customMsg || 'Authorization recorded. The waiting terminal will decrypt and unlock automatically.';
  } else if (outcome === 'denied') {
    title = 'ACCESS DENIED';
    subtitle = 'VERIFICATION REJECTED';
    statusLine = 'STATUS: DENIED // VAULT SEALED';
    accent = '#E4E4E7';
    message = customMsg || 'Request rejected. No decryption key was released.';
  } else if (outcome === 'invalid') {
    title = 'INVALID REQUEST';
    subtitle = 'TOKEN VERIFICATION FAILED';
    statusLine = 'STATUS: REJECTED // CHECK LINK';
    accent = '#A1A1AA';
    message = customMsg || 'This verification link is invalid or was already consumed.';
  }

  var html =
    '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>' + title + '</title></head>' +
    '<body style="margin:0;padding:24px;min-height:100vh;box-sizing:border-box;background:#0A0C0F;color:#F4F4F5;display:flex;align-items:center;justify-content:center;font-family:Arial,Helvetica,sans-serif;">' +
    '<div style="width:100%;max-width:440px;background:#181A1F;border:1px solid #2E333B;padding:24px 28px;box-sizing:border-box;">' +
    '<div style="display:flex;justify-content:space-between;margin-bottom:20px;font-family:\'Courier New\',Courier,monospace;font-size:10px;letter-spacing:1.4px;color:#71717A;"><span>' + studio + '</span><span>' + escapeHtml(authCode) + '</span></div>' +
    '<div style="text-align:center;"><img src="' + shieldUrl + '" width="52" height="52" alt="[SHIELD]" style="display:block;margin:0 auto 14px auto;" />' +
    '<h1 style="margin:0;font-size:22px;font-weight:800;letter-spacing:2.4px;">' + title + '</h1>' +
    '<p style="margin:6px 0 0 0;font-family:\'Courier New\',Courier,monospace;font-size:11px;letter-spacing:1.8px;color:#8A9099;">' + subtitle + '</p></div>' +
    '<div style="margin-top:22px;border-top:1px solid #2A2E36;border-bottom:1px solid #2A2E36;padding:12px 0;font-family:\'Courier New\',Courier,monospace;font-size:12px;line-height:1.8;">' +
    '<div><span style="color:#8A9099;">&bull; STATION:</span> <strong>' + escapeHtml(station) + '</strong></div>' +
    '<div><span style="color:#8A9099;">&bull; METHOD:</span> <strong>' + escapeHtml(method) + '</strong></div>' +
    '<div><span style="color:#8A9099;">&bull; TIME:</span> <strong>' + escapeHtml(timeZ) + '</strong></div></div>' +
    '<div style="margin-top:16px;padding:10px 12px;border:1px solid #2E333B;background:#121418;font-family:\'Courier New\',Courier,monospace;font-size:10px;letter-spacing:1.4px;text-align:center;color:' + accent + ';">' + statusLine + '</div>' +
    '<p style="margin:16px 0 0 0;font-size:12px;line-height:1.6;color:#A1A1AA;text-align:center;">' + escapeHtml(message) + '</p></div></body></html>';

  return HtmlService.createHtmlOutput(html).setTitle(title + ' — ' + studio);
}
