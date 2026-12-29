import { randomBytes } from 'node:crypto';
import { type Result, err, ok } from '@lanternfall/contracts';

export type DeviceRole = 'player-control' | 'display-only';

export interface PairingCodeRecord {
  readonly code: string;
  readonly role: DeviceRole;
  readonly label: string;
  readonly expiresAtMs: number;
  readonly redeemed: boolean;
}

export interface DeviceSession {
  readonly token: string;
  readonly deviceId: string;
  readonly role: DeviceRole;
  readonly label: string;
  readonly issuedAtMs: number;
  readonly expiresAtMs: number;
  readonly revoked: boolean;
}

/**
 * Local LAN device pairing and authorization registry (Phase 10 · F02 LAN):
 * - Expiring one-use pairing codes
 * - Display-only sessions cannot submit commands (403 FORBIDDEN)
 * - Revocable sessions with immediate effect
 * - Enforces single controlling human authority
 */
export class DevicePairingRegistry {
  private readonly codes = new Map<string, PairingCodeRecord>();
  private readonly sessions = new Map<string, DeviceSession>();
  private readonly now: () => number;

  constructor(options?: { readonly now?: () => number }) {
    this.now = options?.now ?? (() => Date.now());
  }

  createPairingCode(role: DeviceRole, label: string, ttlMs = 120_000): PairingCodeRecord {
    const code = randomBytes(4).toString('hex').toUpperCase();
    const rec: PairingCodeRecord = {
      code,
      role,
      label: label.trim() || role,
      expiresAtMs: this.now() + ttlMs,
      revoked: false,
      redeemed: false,
    } as PairingCodeRecord;
    this.codes.set(code, rec);
    return rec;
  }

  redeemPairingCode(code: string, sessionTtlMs = 8 * 3600_000): Result<DeviceSession> {
    const normalized = code.trim().toUpperCase();
    const rec = this.codes.get(normalized);
    if (!rec) {
      return err({ code: 'FORBIDDEN', message: 'Unknown pairing code.' });
    }
    if (rec.redeemed) {
      return err({ code: 'FORBIDDEN', message: 'Pairing code has already been used.' });
    }
    if (this.now() > rec.expiresAtMs) {
      return err({ code: 'FORBIDDEN', message: 'Pairing code has expired.' });
    }

    this.codes.set(normalized, { ...rec, redeemed: true });
    const token = randomBytes(24).toString('hex');
    const deviceId = `dev-${randomBytes(4).toString('hex')}`;
    const session: DeviceSession = {
      token,
      deviceId,
      role: rec.role,
      label: rec.label,
      issuedAtMs: this.now(),
      expiresAtMs: this.now() + sessionTtlMs,
      revoked: false,
    };
    this.sessions.set(token, session);
    return ok(session);
  }

  revokeDevice(deviceId: string): Result<DeviceSession> {
    for (const [token, session] of this.sessions.entries()) {
      if (session.deviceId === deviceId) {
        const updated: DeviceSession = { ...session, revoked: true };
        this.sessions.set(token, updated);
        return ok(updated);
      }
    }
    return err({ code: 'NOT_FOUND', message: `Device "${deviceId}" not found.` });
  }

  authorizeRequest(token: string, requiredAccess: 'view' | 'command'): Result<DeviceSession> {
    const session = this.sessions.get(token);
    if (!session) {
      return err({ code: 'FORBIDDEN', message: 'Unrecognized device session token.' });
    }
    if (session.revoked) {
      return err({ code: 'FORBIDDEN', message: 'Device session has been revoked by host.' });
    }
    if (this.now() > session.expiresAtMs) {
      return err({ code: 'FORBIDDEN', message: 'Device session has expired.' });
    }
    if (requiredAccess === 'command' && session.role !== 'player-control') {
      return err({
        code: 'FORBIDDEN',
        message: 'Display-only companion devices cannot submit gameplay commands.',
      });
    }
    return ok(session);
  }

  listDevices(): readonly Omit<DeviceSession, 'token'>[] {
    return [...this.sessions.values()].map(({ token: _omit, ...safe }) => safe);
  }
}
