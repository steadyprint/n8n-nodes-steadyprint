import { randomBytes } from 'crypto';
import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	IN8nHttpFullResponse,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, sleep } from 'n8n-workflow';

const URL = 'https://api.steadyprint.eu/v1/render';

/** How many times a 429 or 503 is sent again. */
const RETRIES = 2;

/** The longest wait before a retry, in seconds. An answer that asks for more is given to the user. */
const LONGEST_WAIT = 30;

/** What the user can do about a refusal, by its status. */
const ADVICE: Record<number, string> = {
	400: 'Check that the HTML is text in UTF-8, and the parameters of this node.',
	401: "Check the 'API Key' of the Steadyprint credential. It is in the developer portal, under My account.",
	403: 'The renders of your plan are used up. They come back the next day, or choose a larger plan at https://developers.steadyprint.eu. Those of Trial do not come back.',
	413: 'The document is larger than your plan allows. Make the images in it smaller, or choose a larger plan.',
	422: 'Steadyprint could not make the PDF from this HTML.',
	429: "Too many documents in a minute, or at the same time. Turn on 'Retry On Fail' in the settings of this node, or send fewer at a time.",
	503: 'Steadyprint is full right now. Try again in a little while.',
	504: 'The document took too long. Split it into smaller ones.',
};

export interface Document {
	qs: IDataObject;
	contentType: string;
	body: Buffer;
}

export interface Rendered {
	pdf: Buffer;
	accessibility?: IDataObject;
}

/** The two parts of an invoice as a form. */
export function form(html: Buffer, xml: Buffer): Pick<Document, 'contentType' | 'body'> {
	const boundary = randomBytes(16).toString('hex');
	const part = (name: string, type: string, content: Buffer) => [
		Buffer.from(
			`--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="invoice.${name}"\r\n` +
				`Content-Type: ${type}\r\n\r\n`,
		),
		content,
		Buffer.from('\r\n'),
	];
	return {
		contentType: `multipart/form-data; boundary=${boundary}`,
		body: Buffer.concat([
			...part('html', 'text/html', html),
			...part('xml', 'application/xml', xml),
			Buffer.from(`--${boundary}--\r\n`),
		]),
	};
}

/** Sends one document, and sends it again when the service is full or the plan's rate is reached. */
export async function render(
	this: IExecuteFunctions,
	document: Document,
	itemIndex: number,
): Promise<Rendered> {
	const options: IHttpRequestOptions = {
		url: URL,
		method: 'POST',
		qs: document.qs,
		headers: { 'Content-Type': document.contentType },
		body: document.body,
		encoding: 'arraybuffer',
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
		timeout: 90_000,
	};
	for (let attempt = 0; ; attempt++) {
		const answer = (await this.helpers.httpRequestWithAuthentication.call(
			this,
			'steadyprintApi',
			options,
		)) as IN8nHttpFullResponse;
		const body = Buffer.from(answer.body as unknown as ArrayBuffer);
		const accessibility = readAccessibility(answer.headers);
		if (answer.statusCode === 200) return { pdf: body, accessibility };

		const wait = Number(answer.headers['retry-after'] ?? 1);
		const full = answer.statusCode === 429 || answer.statusCode === 503;
		if (!full || attempt >= RETRIES || !(wait <= LONGEST_WAIT)) {
			const message = readMessage(body.toString('utf8'));
			throw new NodeApiError(this.getNode(), { message, accessibility } as JsonObject, {
				message: message || `Steadyprint answered with status ${answer.statusCode}`,
				description: ADVICE[answer.statusCode],
				httpCode: String(answer.statusCode),
				itemIndex,
			});
		}
		await sleep(wait * 1000);
	}
}

/** The sentence in a refusal: the service answers with it as it is, the gateway before it as `{"message": ...}`. */
export function readMessage(body: string): string {
	try {
		const message = (JSON.parse(body) as IDataObject | null)?.message;
		return typeof message === 'string' ? message : body;
	} catch {
		return body;
	}
}

/** Reads `X-Accessibility` and `X-Accessibility-Findings`, as in `alt=3 (2, 5, 9); tables=1 (4)`. */
export function readAccessibility(headers: IDataObject): IDataObject | undefined {
	const verdict = headers['x-accessibility'];
	if (!verdict) return undefined;
	const found = String(headers['x-accessibility-findings'] ?? '');
	const findings = [...found.matchAll(/([a-z]+)=(\d+)(?: \(([^)]*)\))?/g)];
	return {
		verdict,
		findings: findings.map(([, check, count, places = '']) => ({
			check,
			count: Number(count),
			places: (places.match(/\d+/g) ?? []).map(Number),
		})),
	};
}
