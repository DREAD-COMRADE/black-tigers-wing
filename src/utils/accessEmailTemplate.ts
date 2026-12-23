export type AccessMethod = 'ADMIN REQ [NO PWD]' | 'PWD ENTRY' | 'PWD ENTRY [FAILED]';

export interface AccessEmailParams {
  authCode: string;
  station: string;
  method: AccessMethod;
  timeZ: string;
  timeIst?: string;
  device?: string;
  note?: string;
  requestId: string;
  ttlMinutes: number;
  approveUrl?: string;
  denyUrl?: string;
  shieldIconUrl?: string;
  isTest?: boolean;
  studioLabel?: string;
}

export interface AccessEmailOutput {
  subject: string;
  html: string;
  text: string;
}

export interface AccessDecisionPageParams {
  outcome: 'approved' | 'denied' | 'expired' | 'invalid';
  authCode: string;
  station: string;
  method: string;
  timeZ: string;
  message?: string;
  studioLabel?: string;
}

export const DEFAULT_SHIELD_ICON_URL =
  'https://dread-comrade.github.io/black-tigers-wing/icons/auth-shield.png';

export function formatUtcZTime(date: Date = new Date()): string {
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${hh}${mm}Z`;
}

export function formatIstTime(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
    return `${parts} IST`;
  } catch {
    return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  }
}

export function formatAuthSecTag(seq: number): string {
  const safe = Number.isFinite(seq) && seq >= 0 ? Math.floor(seq) : 1;
  return `AUTH-SEC // ${String(safe).padStart(2, '0')}`;
}

export function escapeEmailHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildAccessRequestEmail(params: AccessEmailParams): AccessEmailOutput {
  const studio = params.studioLabel || 'GAME DEVELOPMENT STUDIO';
  const authCode = params.authCode || 'AUTH-SEC // 01';
  const station = params.station || 'TERMINAL-01';
  const method = params.method;
  const timeZ = params.timeZ || formatUtcZTime();
  const timeIst = params.timeIst || '';
  const device = params.device || '';
  const note = params.note || '';
  const requestId = params.requestId || 'REQ-LOCAL';
  const ttlMinutes = Math.max(1, Math.round(params.ttlMinutes || 10));
  const shieldUrl = params.shieldIconUrl || DEFAULT_SHIELD_ICON_URL;
  const isFailedAlert = method === 'PWD ENTRY [FAILED]';
  const testPrefix = params.isTest ? '[TEST] ' : '';

  const subject = isFailedAlert
    ? `${testPrefix}[${authCode}] ALERT: Failed Password Entry (${station})`
    : `${testPrefix}[${authCode}] ACCESS REQUEST — ${method} (${station})`;

  const heading = isFailedAlert ? 'ACCESS BLOCKED' : 'ACCESS REQUEST';
  const subtitle = isFailedAlert
    ? 'FAILED PASSWORD ATTEMPT DETECTED'
    : 'ADMIN CONSOLE VERIFICATION';

  const eStudio = escapeEmailHtml(studio);
  const eAuthCode = escapeEmailHtml(authCode);
  const eStation = escapeEmailHtml(station);
  const eMethod = escapeEmailHtml(method);
  const eTimeZ = escapeEmailHtml(timeZ);
  const eTimeIst = escapeEmailHtml(timeIst);
  const eDevice = escapeEmailHtml(device);
  const eNote = escapeEmailHtml(note);
  const eRequestId = escapeEmailHtml(requestId);
  const eShieldUrl = escapeEmailHtml(shieldUrl);
  const eApproveUrl = escapeEmailHtml(params.approveUrl || '#');
  const eDenyUrl = escapeEmailHtml(params.denyUrl || '#');

  const metaSubline = [eDevice, eNote].filter(Boolean).join(' &middot; ');
  const timeDisplay = eTimeIst
    ? `${eTimeZ} <span style="color:#71717A;font-size:11px;">(${eTimeIst})</span>`
    : eTimeZ;

  const badgeHtml = params.isTest
    ? `<div style="margin-top:8px;display:inline-block;padding:2px 8px;border:1px solid #3F444E;color:#A1A1AA;font-family:'Courier New',Courier,monospace;font-size:10px;letter-spacing:1.5px;">TEST PREVIEW</div>`
    : '';

  const actionSectionHtml = isFailedAlert
    ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:26px;">
        <tr>
          <td align="center" style="border:1px solid #52525B;background-color:#121418;padding:13px 16px;font-family:'Courier New',Courier,monospace;font-size:11px;font-weight:700;letter-spacing:2px;color:#E4E4E7;">
            SECURITY ALERT // ACCESS BLOCKED
          </td>
        </tr>
      </table>`
    : `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;">
        <tr>
          <td width="48%" valign="top" style="padding-right:6px;">
            <a href="${eApproveUrl}" target="_blank" rel="noopener noreferrer" style="display:block;width:100%;box-sizing:border-box;background-color:#F4F4F5;color:#0A0C0F;border:1px solid #F4F4F5;text-decoration:none;text-align:center;padding:13px 8px;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">AUTHORIZE</a>
          </td>
          <td width="4%" style="font-size:0;line-height:0;">&nbsp;</td>
          <td width="48%" valign="top" style="padding-left:6px;">
            <a href="${eDenyUrl}" target="_blank" rel="noopener noreferrer" style="display:block;width:100%;box-sizing:border-box;background-color:#181A1F;color:#E4E4E7;border:1px solid #4A4F59;text-decoration:none;text-align:center;padding:13px 8px;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">DENY</a>
          </td>
        </tr>
      </table>`;

  const footerText = isFailedAlert
    ? `REQ ${eRequestId} &nbsp;&middot;&nbsp; VAULT SEALED &nbsp;&middot;&nbsp; ${eStudio}`
    : `REQ ${eRequestId} &nbsp;&middot;&nbsp; EXPIRES IN ${ttlMinutes} MIN &nbsp;&middot;&nbsp; ${eStudio}`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeEmailHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#0A0C0F;color:#F4F4F5;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0A0C0F;padding:36px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;background-color:#181A1F;border:1px solid #2E333B;">
          <!-- Top corner bracket rule -->
          <tr>
            <td style="padding:14px 20px 0 20px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="top" width="16" style="border-top:2px solid #71717A;border-left:2px solid #71717A;font-size:0;line-height:0;height:14px;">&nbsp;</td>
                  <td align="right" valign="top" style="font-family:'Courier New',Courier,monospace;font-size:10px;letter-spacing:1.4px;color:#71717A;padding-right:10px;">${eAuthCode}</td>
                  <td align="right" valign="top" width="16" style="border-top:2px solid #71717A;border-right:2px solid #71717A;font-size:0;line-height:0;height:14px;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main card body -->
          <tr>
            <td style="padding:10px 34px 16px 34px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="padding-bottom:14px;">
                    <img src="${eShieldUrl}" width="54" height="54" alt="[SHIELD]" style="display:block;border:0;outline:none;margin:0 auto;color:#D4D6DC;font-family:'Courier New',Courier,monospace;font-size:10px;letter-spacing:1px;" />
                  </td>
                </tr>
                <tr>
                  <td align="center" style="font-family:Arial,Helvetica,sans-serif;font-size:24px;font-weight:800;letter-spacing:2.4px;color:#F4F4F5;line-height:1.15;">
                    ${heading}
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding-top:6px;font-family:'Courier New',Courier,monospace;font-size:11px;letter-spacing:2px;color:#8A9099;">
                    ${subtitle}
                    ${badgeHtml}
                  </td>
                </tr>
              </table>

              <!-- Spec rows -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:26px;border-top:1px solid #2A2E36;">
                <tr>
                  <td style="padding:14px 4px;border-bottom:1px solid #2A2E36;font-family:'Courier New',Courier,monospace;font-size:12px;line-height:1.5;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td width="112" valign="top" style="color:#8A9099;letter-spacing:1.2px;font-size:11px;">&bull; STATION:</td>
                        <td valign="top" style="color:#F4F4F5;letter-spacing:1px;font-weight:700;">
                          ${eStation}
                          ${metaSubline ? `<div style="font-weight:400;font-size:10px;color:#71717A;margin-top:3px;letter-spacing:0.6px;">${metaSubline}</div>` : ''}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 4px;border-bottom:1px solid #2A2E36;font-family:'Courier New',Courier,monospace;font-size:12px;line-height:1.5;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td width="112" valign="top" style="color:#8A9099;letter-spacing:1.2px;font-size:11px;">&bull; METHOD:</td>
                        <td valign="top" style="color:#F4F4F5;letter-spacing:1px;font-weight:700;">${eMethod}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 4px;border-bottom:1px solid #2A2E36;font-family:'Courier New',Courier,monospace;font-size:12px;line-height:1.5;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td width="112" valign="top" style="color:#8A9099;letter-spacing:1.2px;font-size:11px;">&bull; TIME:</td>
                        <td valign="top" style="color:#F4F4F5;letter-spacing:1px;font-weight:700;">${timeDisplay}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              ${actionSectionHtml}

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;">
                <tr>
                  <td align="center" style="font-family:'Courier New',Courier,monospace;font-size:10px;letter-spacing:1.2px;color:#666B75;line-height:1.6;">
                    ${footerText}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Bottom corner bracket rule -->
          <tr>
            <td style="padding:0 20px 14px 20px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="bottom" width="16" style="border-bottom:2px solid #71717A;border-left:2px solid #71717A;font-size:0;line-height:0;height:14px;">&nbsp;</td>
                  <td align="center" valign="bottom" style="font-size:0;line-height:0;">&nbsp;</td>
                  <td align="right" valign="bottom" width="16" style="border-bottom:2px solid #71717A;border-right:2px solid #71717A;font-size:0;line-height:0;height:14px;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    `${authCode} — ${studio}`,
    `${heading} (${subtitle})`,
    '----------------------------------------',
    `• STATION: ${station}${device ? ` (${device})` : ''}`,
    ...(note ? [`• NOTE: ${note}`] : []),
    `• METHOD: ${method}`,
    `• TIME: ${timeZ}${timeIst ? ` (${timeIst})` : ''}`,
    `• REQUEST ID: ${requestId}`,
    '----------------------------------------',
    ...(isFailedAlert
      ? ['SECURITY ALERT // ACCESS BLOCKED. The vault remains encrypted and locked.']
      : [
          `Expires in ${ttlMinutes} minutes.`,
          `AUTHORIZE: ${params.approveUrl || ''}`,
          `DENY: ${params.denyUrl || ''}`,
        ]),
  ];

  return {
    subject,
    html,
    text: textLines.join('\n'),
  };
}

export function buildAccessDecisionPageHtml(params: AccessDecisionPageParams): string {
  const studio = escapeEmailHtml(params.studioLabel || 'GAME DEVELOPMENT STUDIO');
  const authCode = escapeEmailHtml(params.authCode || 'AUTH-SEC // 00');
  const station = escapeEmailHtml(params.station || 'UNKNOWN');
  const method = escapeEmailHtml(params.method || 'UNKNOWN');
  const timeZ = escapeEmailHtml(params.timeZ || formatUtcZTime());

  let title = 'REQUEST EXPIRED';
  let subtitle = 'VERIFICATION WINDOW CLOSED';
  let statusLine = 'STATUS: EXPIRED // NO KEY RELEASED';
  let accentColor = '#A1A1AA';
  let defaultMessage = 'This approval link has expired or was already processed. Ask the requester to submit a new access request.';

  if (params.outcome === 'approved') {
    title = 'ACCESS AUTHORIZED';
    subtitle = 'ONE-TIME VAULT KEY RELEASED';
    statusLine = 'STATUS: APPROVED // SESSION ACTIVE';
    accentColor = '#6EE7B7';
    defaultMessage = 'Authorization recorded. The waiting terminal will decrypt and unlock automatically within a few seconds. You may close this tab.';
  } else if (params.outcome === 'denied') {
    title = 'ACCESS DENIED';
    subtitle = 'VERIFICATION REJECTED';
    statusLine = 'STATUS: DENIED // VAULT SEALED';
    accentColor = '#E4E4E7';
    defaultMessage = 'Request rejected. No decryption key was released and the waiting terminal has been blocked.';
  } else if (params.outcome === 'invalid') {
    title = 'INVALID REQUEST';
    subtitle = 'TOKEN VERIFICATION FAILED';
    statusLine = 'STATUS: REJECTED // CHECK LINK';
    accentColor = '#A1A1AA';
    defaultMessage = 'This verification link is invalid or was already consumed.';
  }

  const message = escapeEmailHtml(params.message || defaultMessage);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${title} — ${studio}</title>
</head>
<body style="margin:0;padding:24px;min-height:100vh;box-sizing:border-box;background:#0A0C0F;color:#F4F4F5;display:flex;align-items:center;justify-content:center;font-family:Arial,Helvetica,sans-serif;">
  <div style="width:100%;max-width:440px;background:#181A1F;border:1px solid #2E333B;padding:24px 28px;box-sizing:border-box;position:relative;">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;font-family:'Courier New',Courier,monospace;font-size:10px;letter-spacing:1.4px;color:#71717A;">
      <span>${studio}</span>
      <span>${authCode}</span>
    </div>
    <div style="text-align:center;">
      <img src="${DEFAULT_SHIELD_ICON_URL}" width="52" height="52" alt="[SHIELD]" style="display:block;margin:0 auto 14px auto;border:0;" />
      <h1 style="margin:0;font-size:22px;font-weight:800;letter-spacing:2.4px;">${title}</h1>
      <p style="margin:6px 0 0 0;font-family:'Courier New',Courier,monospace;font-size:11px;letter-spacing:1.8px;color:#8A9099;">${subtitle}</p>
    </div>
    <div style="margin-top:22px;border-top:1px solid #2A2E36;border-bottom:1px solid #2A2E36;padding:12px 0;font-family:'Courier New',Courier,monospace;font-size:12px;line-height:1.8;">
      <div><span style="color:#8A9099;">&bull; STATION:</span> <strong>${station}</strong></div>
      <div><span style="color:#8A9099;">&bull; METHOD:</span> <strong>${method}</strong></div>
      <div><span style="color:#8A9099;">&bull; TIME:</span> <strong>${timeZ}</strong></div>
    </div>
    <div style="margin-top:16px;padding:10px 12px;border:1px solid #2E333B;background:#121418;font-family:'Courier New',Courier,monospace;font-size:10px;letter-spacing:1.4px;text-align:center;color:${accentColor};">
      ${statusLine}
    </div>
    <p style="margin:16px 0 0 0;font-size:12px;line-height:1.6;color:#A1A1AA;text-align:center;">${message}</p>
  </div>
</body>
</html>`;
}
