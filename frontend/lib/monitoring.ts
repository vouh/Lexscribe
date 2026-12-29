import * as Sentry from "@sentry/nextjs";

/** Whitelist error structure; request bodies, identifiers and case content never enter telemetry. */
export function startMonitoring() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN ?? process.env.SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn, tracesSampleRate: 0,
    beforeSend: event => ({
      type: event.type, event_id: event.event_id, timestamp: event.timestamp, level: event.level, platform: event.platform,
      exception: { values: event.exception?.values?.map(value => ({
        type: value.type, value: "Error details withheld",
        stacktrace: { frames: value.stacktrace?.frames?.map(frame => ({
          filename: frame.filename?.split("?")[0]?.split("/").pop(), function: frame.function,
        })) },
      })) },
    }),
    beforeBreadcrumb: () => null,
  });
}
