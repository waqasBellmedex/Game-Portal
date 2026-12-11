import type {
  OtpRequestResult,
  OtpVerifyResult,
  SubscriptionSession,
} from "@/types/subscription";

export interface SubscriptionProvider {
  requestOtp(msisdn: string): Promise<OtpRequestResult>;
  verifyOtp(msisdn: string, otp: string): Promise<OtpVerifyResult>;
  getStatus(sessionToken?: string): Promise<SubscriptionSession>;
  unsubscribe(sessionToken?: string): Promise<SubscriptionSession>;
}
