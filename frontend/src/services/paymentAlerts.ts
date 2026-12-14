import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { api } from './api.js';
import { readAlert } from './alertText.js';

/*
 * Live payments: Google Pay, PhonePe and Paytm notifications, read on this phone after the user turns it on.
 * The notification's text stays on the phone. Only the app, amount, payee, time and UPI reference are sent.
 */

export type UpiAppName = 'Google Pay' | 'PhonePe' | 'Paytm';

/** A notification as the phone kept it. */
export interface RawAlert {
  id: string;
  app: UpiAppName;
  title: string;
  text: string;
  at: number;
}

interface PaymentAlertsPlugin {
  status(): Promise<{ owner?: string | null; allowed: boolean }>;
  enable(options: { owner: string }): Promise<void>;
  disable(): Promise<void>;
  openSettings(): Promise<void>;
  waiting(): Promise<{ alerts: RawAlert[] }>;
  remove(options: { ids: string[] }): Promise<void>;
  addListener(event: 'newAlert', fn: () => void): Promise<PluginListenerHandle>;
}

const plugin = registerPlugin<PaymentAlertsPlugin>('PaymentAlerts');

/** Only the Android app can read notifications; the website can't. */
export const alertsSupported = (): boolean => Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('PaymentAlerts');

export interface AlertStatus {
  /** The user turned alerts on in Traceit Money */
  on: boolean;
  /** Android lets Traceit Money see notifications */
  allowed: boolean;
}

export async function alertStatus(userId: number): Promise<AlertStatus> {
  if (!alertsSupported()) return { on: false, allowed: false };
  const { owner, allowed } = await plugin.status();
  return { on: owner === String(userId), allowed };
}

export const turnOnAlerts = (userId: number): Promise<void> => plugin.enable({ owner: String(userId) });
export const openAlertSettings = (): Promise<void> => plugin.openSettings();
/** Turning alerts off also forgets everything still waiting on the phone. */
export const turnOffAlerts = (): Promise<void> => (alertsSupported() ? plugin.disable() : Promise.resolve());
export const dismissAlert = (id: string): Promise<void> => plugin.remove({ ids: [id] });
export const onNewAlert = (fn: () => void): Promise<PluginListenerHandle> => plugin.addListener('newAlert', fn);

/** Alerts that mention money but could not be read; they never leave the phone. */
export async function unreadAlerts(): Promise<RawAlert[]> {
  if (!alertsSupported()) return [];
  const { alerts } = await plugin.waiting();
  return alerts.filter((a) => readAlert(a.title, a.text) === null).reverse();
}

let running: Promise<number> | null = null;

/** Sends the payments waiting on this phone and returns how many were new. An alert is forgotten only once it is saved. */
export function syncAlerts(userId: number): Promise<number> {
  running ??= (async () => {
    if (!alertsSupported()) return 0;
    const { owner } = await plugin.status();
    if (!owner) return 0;
    if (owner !== String(userId)) {
      await plugin.disable(); // another person's payments must never reach this account
      return 0;
    }
    const { alerts } = await plugin.waiting();
    const read = alerts.map((alert) => ({ alert, result: readAlert(alert.title, alert.text) }));
    const ignored = read.filter((r) => r.result === 'ignore').map((r) => r.alert.id);
    if (ignored.length > 0) await plugin.remove({ ids: ignored });

    const payments = read.flatMap(({ alert, result }) => (result && result !== 'ignore' ? [{ id: alert.id, app: alert.app, at: alert.at, ...result }] : []));
    let added = 0;
    for (let i = 0; i < payments.length; i += 100) {
      const batch = payments.slice(i, i + 100);
      const saved = await api.addPaymentAlerts(batch.map(({ id: _id, ...payment }) => payment));
      await plugin.remove({ ids: batch.map((p) => p.id) });
      added += saved.insertedCount + saved.skippedDuplicates;
    }
    return added;
  })().finally(() => {
    running = null;
  });
  return running;
}
