import { portalConfig } from "@/config/portal.config";
import { NoopSubscriptionProvider } from "./NoopSubscriptionProvider";
import type { SubscriptionProvider } from "./SubscriptionProvider";

export function getSubscriptionProvider(): SubscriptionProvider {
  switch (portalConfig.providers.subscription) {
    case "noop":
    default:
      return new NoopSubscriptionProvider();
  }
}

export type { SubscriptionProvider };
