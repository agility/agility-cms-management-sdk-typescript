/**
 * Every error the SDK's methods throw. The message says what the SDK was doing and, when the API answered, its
 * status and message: "Unable to save the container (HTTP 409): <the API's message>".
 *
 * An error from the API is one of the subclasses below, picked by its status, so a caller can write
 * `if (err instanceof NotFoundError)` instead of comparing numbers. `err instanceof Exception` stays true for all.
 */
export class Exception extends Error {

	constructor(message: string, inner?: Error) {
		const anyErr = inner as any
		const status = anyErr?.response?.status ?? anyErr?.statusCode
		const data = anyErr?.response?.data ?? anyErr?.responseData
		const detail = data
			? (typeof data === "string"
				? data
				: (data.exceptionMessage ?? data.message ?? data.error ?? JSON.stringify(data)))
			: anyErr?.message

		// Surface the server's status + response body in the message. Callers mostly read Error.message,
		// so folding the response detail in here turns an opaque "Unable to save the container" into
		// "Unable to save the container (HTTP 500): <server message>".
		super(detail ? `${message}${status ? ` (HTTP ${status})` : ""}: ${detail}` : message)

		// The class: the one the caller constructed, or, for a plain Exception wrapping an API error, the one for its
		// status. Set by hand because the SDK compiles to ES5, where `extends Error` loses the prototype.
		// A plain Exception wrapping one of ours (a method wrapping a BatchTimeoutError or BatchFailedException) keeps
		// that class and its details, so `instanceof` still finds it.
		const wrapsOurs = inner instanceof Exception && inner.constructor !== Exception
		const target: ExceptionClass = new.target && new.target !== Exception ? new.target as any
			: wrapsOurs ? inner.constructor as any
			: classForStatus(status, anyErr)
		Object.setPrototypeOf(this, target.prototype)
		this.name = Object.prototype.hasOwnProperty.call(target, "errorName") ? target.errorName : (target as any).name

		this.innerError = inner
		this.statusCode = status
		this.responseData = data
		if (wrapsOurs) {
			for (const key of Object.keys(inner)) {
				if (!(key in this)) (this as any)[key] = (inner as any)[key]
			}
		}
		this.apiMessage = data ? (typeof data === "string" ? data : (data.exceptionMessage ?? data.message ?? data.error)) : undefined
	}

	static errorName = "Exception"

	innerError?: Error
	/** HTTP status code from the API's answer, when there was one. */
	statusCode?: number
	/** Raw response body from the API's answer, when there was one. */
	responseData?: unknown
	/** The API's own message, when it gave one. */
	apiMessage?: string
}

/** 400: the API refused the request as malformed or invalid (a missing field, a bad value). */
export class BadRequestError extends Exception { static errorName = "BadRequestError" }
/** 401: the token is missing, expired or not valid for this API. */
export class AuthenticationError extends Exception { static errorName = "AuthenticationError" }
/** 403: the token's user may not do this on this instance. */
export class PermissionDeniedError extends Exception { static errorName = "PermissionDeniedError" }
/** 404: the item, page, model or route doesn't exist. */
export class NotFoundError extends Exception { static errorName = "NotFoundError" }
/**
 * 409: the request conflicts with the instance's state: something in use, a key or GUID already taken, or the wrong
 * API version for the instance's data model (which the client's default `apiVersion: "auto"` handles itself).
 */
export class ConflictError extends Exception { static errorName = "ConflictError" }
/** 429: too many requests. Wait and try again. */
export class RateLimitError extends Exception { static errorName = "RateLimitError" }
/** 500 and above: the API failed. Safe to retry a read; check before retrying a write. */
export class InternalServerError extends Exception { static errorName = "InternalServerError" }
/**
 * The method is for instances on the new data model (API v3 only) and the instance is on the Classic data model.
 * Thrown before any request is sent for the call itself. `statusCode` is not set.
 */
export class NewDataModelRequiredError extends Exception { static errorName = "NewDataModelRequiredError" }
/**
 * The Management API version asked for isn't one that exists for this use: `apiVersion` is pinned to a retired
 * version, or the Management API answers with one (it is older than this SDK). Thrown by the SDK itself before the
 * call is sent, so `statusCode` is not set.
 */
export class UnsupportedApiVersionError extends Exception { static errorName = "UnsupportedApiVersionError" }
/** No answer from the API: the connection failed, was reset, or timed out. */
export class ConnectionError extends Exception { static errorName = "ConnectionError" }

type ExceptionClass = (new (message: string, inner?: Error) => Exception) & { errorName: string }

function classForStatus(status: number | undefined, inner: any): ExceptionClass {
	switch (status) {
		case 400: return BadRequestError
		case 401: return AuthenticationError
		case 403: return PermissionDeniedError
		case 404: return NotFoundError
		case 409: return ConflictError
		case 429: return RateLimitError
	}
	if (status && status >= 500) return InternalServerError
	if (!status && inner?.isAxiosError && inner?.request) return ConnectionError
	return Exception
}
