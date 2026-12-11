import type {
  OtpRequestResult,
  OtpVerifyResult,
  SubscriptionSession,
} from "@/types/subscription";
import type { SubscriptionProvider } from "./SubscriptionProvider";

/**
 * Phase 1 open-demo provider: grants instant access when billing is disabled.
 * Replaced via config in Phase 2 (MockJazzProvider) and Phase 3 (JazzDcbProvider).
 */
export class NoopSubscriptionProvider implements SubscriptionProvider {
  async requestOtp(): Promise<OtpRequestResult> {
    return {
      sent: false,
      referenceId: "demo-open-access",
      message: "Subscription gate is disabled in Phase 1 open demo mode.",
    };
  }

  async verifyOtp(): Promise<OtpVerifyResult> {
    const session = await this.getStatus();
    return {
      verified: true,
      session,
      message: "Open demo access active.",
    };
  }

  async getStatus(): Promise<SubscriptionSession> {
    return {
      status: "active",
      planLabel: "Open Demo Mode",
      provider: "noop",
    };
  }

  async unsubscribe(): Promise<SubscriptionSession> {
    return {
      status: "inactive",
      provider: "noop",
    };
  }
}
