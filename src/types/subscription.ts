export type SubscriptionStatus = "active" | "inactive" | "pending" | "cancelled";

export type SubscriptionProviderKind = "noop" | "mock-jazz" | "jazz-dcb";

export interface SubscriptionSession {
  status: SubscriptionStatus;
  msisdn?: string;
  planLabel?: string;
  expiresAt?: string;
  provider: SubscriptionProviderKind;
}

export interface OtpRequestResult {
  sent: boolean;
  referenceId: string;
  message: string;
}

export interface OtpVerifyResult {
  verified: boolean;
  session: SubscriptionSession;
  message: string;
}
