import { consoleLog } from '@incloodsolutions/toolkit/utility';

/**
 * Logs a synth-time message when a construct or stack has `enableDebug` switched on, and does
 * nothing otherwise. Keeps the `if (enableDebug)` check out of every call site.
 *
 * @param enabled The construct's or stack's `enableDebug` flag.
 * @param context Name shown in brackets before the message, usually `ClassName.name`.
 * @param message What happened.
 * @param data Optional extra values to print next to the message.
 */
export function debugLog(
	enabled: boolean | undefined,
	context: string,
	message: string,
	data?: unknown,
): void {
	if (!enabled) return;
	consoleLog({ context, message, data });
}
