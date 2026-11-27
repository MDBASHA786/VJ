export type NotificationChannel = 'IN_APP' | 'EMAIL' | 'SMS' | 'PUSH' | 'DISPLAY';

export interface NotificationDeliveryRequest {
  notificationId: string;
  channel: NotificationChannel;
  recipientMasked: string;
  subject: string;
  messageBody: string;
  simulateFailure?: boolean;
}

export interface NotificationDeliveryResponse {
  delivered: boolean;
  status: 'DELIVERED' | 'SENT' | 'FAILED';
  providerName: string;
  isSimulated: boolean;
  providerMessageId: string | null;
  error: string | null;
  rawResponse: Record<string, unknown>;
}

/**
 * Modular multi-channel notification provider adapter.
 * - IN_APP delivers directly to the passenger self-service portal.
 * - EMAIL and SMS use configurable simulated providers for the demo (never exposing credentials).
 */
export const notificationProviderService = {
  async send(req: NotificationDeliveryRequest): Promise<NotificationDeliveryResponse> {
    if (req.simulateFailure) {
      return {
        delivered: false,
        status: 'FAILED',
        providerName: req.channel === 'IN_APP' ? 'in-app' : `simulated-${req.channel.toLowerCase()}`,
        isSimulated: req.channel !== 'IN_APP',
        providerMessageId: null,
        error: `Simulated ${req.channel} gateway timeout`,
        rawResponse: { ok: false, reason: 'SIMULATED_PROVIDER_FAILURE' },
      };
    }

    switch (req.channel) {
      case 'IN_APP':
        return {
          delivered: true,
          status: 'DELIVERED',
          providerName: 'in-app-portal',
          isSimulated: false,
          providerMessageId: `INAPP-${req.notificationId.slice(-8).toUpperCase()}`,
          error: null,
          rawResponse: { ok: true, channel: 'IN_APP', mode: 'LIVE_PORTAL' },
        };

      case 'EMAIL':
        return {
          delivered: true,
          status: 'SENT',
          providerName: process.env.EMAIL_PROVIDER ?? 'simulated-smtp',
          isSimulated: true,
          providerMessageId: `SIM-EMAIL-${req.notificationId.slice(-8).toUpperCase()}`,
          error: null,
          rawResponse: { ok: true, channel: 'EMAIL', simulatedDelivery: true, recipient: req.recipientMasked },
        };

      case 'SMS':
        return {
          delivered: true,
          status: 'SENT',
          providerName: process.env.SMS_PROVIDER ?? 'simulated-sms-gateway',
          isSimulated: true,
          providerMessageId: `SIM-SMS-${req.notificationId.slice(-8).toUpperCase()}`,
          error: null,
          rawResponse: { ok: true, channel: 'SMS', simulatedDelivery: true, recipient: req.recipientMasked },
        };

      default:
        return {
          delivered: true,
          status: 'SENT',
          providerName: 'simulated-display',
          isSimulated: true,
          providerMessageId: `SIM-GEN-${req.notificationId.slice(-8).toUpperCase()}`,
          error: null,
          rawResponse: { ok: true, channel: req.channel, simulatedDelivery: true },
        };
    }
  },
};
