const assert = require('node:assert/strict');
const { test } = require('node:test');

const { Steadyprint } = require('../dist/nodes/Steadyprint/Steadyprint.node.js');

const PDF = { statusCode: 200, headers: {}, body: Buffer.from('%PDF-1.7') };
const refusal = (statusCode, body, headers = {}) => ({ statusCode, headers, body: Buffer.from(body) });

/** The defaults of the parameters, as n8n fills them in. */
const DEFAULTS = Object.fromEntries(new Steadyprint().description.properties.map(({ name, default: value }) => [name, value]));

/** Runs the node on `items`, each the parameters that are not the default, against `answers` in turn. */
async function run(items, answers, { continueOnFail = false, files = {} } = {}) {
  const requests = [];
  const context = {
    getInputData: () => items.map(() => ({ json: {} })),
    getNodeParameter: (name, i) => ({ ...DEFAULTS, ...items[i] })[name],
    getNode: () => ({ id: '1', name: 'Steadyprint', type: 'steadyprint', typeVersion: 1, position: [0, 0], parameters: {} }),
    continueOnFail: () => continueOnFail,
    helpers: {
      async httpRequestWithAuthentication(credential, options) {
        requests.push({ credential, ...options, text: options.body.toString() });
        return answers[Math.min(requests.length, answers.length) - 1];
      },
      getBinaryDataBuffer: async (_, field) => files[field],
      prepareBinaryData: async (data, fileName, mimeType) => ({ data: data.toString(), fileName, mimeType }),
    },
  };
  const error = await new Steadyprint().execute.call(context).then(([output]) => ({ output }), (failure) => ({ failure }));
  return { requests, ...error };
}

test('makes a PDF of the HTML', async () => {
  const { requests, output } = await run([{ html: '<p>Blåbær</p>' }], [PDF]);
  assert.deepEqual(output, [{
    json: { fileName: 'document.pdf', fileSize: 8 },
    binary: { data: { data: '%PDF-1.7', fileName: 'document.pdf', mimeType: 'application/pdf' } },
    pairedItem: { item: 0 },
  }]);
  assert.equal(requests[0].credential, 'steadyprintApi');
  assert.equal(requests[0].text, '<p>Blåbær</p>');
  assert.deepEqual(requests[0].qs, { version: '1.7' });
});

test('takes the format, the HTML of a file, and the names the user chose', async () => {
  const item = { htmlSource: 'file', htmlBinaryPropertyName: 'page', format: 'variant=a-2b', binaryPropertyName: 'pdf', options: { fileName: 'a.pdf' } };
  const { requests, output } = await run([item], [PDF], { files: { page: Buffer.from('<p>File</p>') } });
  assert.equal(requests[0].text, '<p>File</p>');
  assert.deepEqual(requests[0].qs, { variant: 'a-2b' });
  assert.equal(output[0].binary.pdf.fileName, 'a.pdf');
});

test('sends an invoice as the two parts of a form', async () => {
  const item = { operation: 'createInvoice', html: '<p>1</p>', xml: '<x/>', profile: 'xrechnung' };
  const { requests } = await run([item], [PDF]);
  assert.deepEqual(requests[0].qs, { invoice: 'xrechnung' });
  const boundary = requests[0].headers['Content-Type'].split('boundary=')[1];
  const parts = requests[0].text.split(`--${boundary}`);
  assert.match(parts[1], /name="html"[\s\S]*\r\n\r\n<p>1<\/p>\r\n$/);
  assert.match(parts[2], /name="xml"[\s\S]*\r\n\r\n<x\/>\r\n$/);
  assert.equal(parts[3], '--\r\n');
});

test('says what the HTML lacks for an accessible PDF', async () => {
  const headers = { 'x-accessibility': 'failed', 'x-accessibility-findings': 'language=1; alt=30 (2, 5, ...)' };
  const { requests, output } = await run([{ operation: 'createAccessiblePdf', html: 'x' }], [{ ...PDF, headers }]);
  assert.deepEqual(requests[0].qs, { variant: 'ua-1' });
  assert.deepEqual(output[0].json.accessibility, {
    verdict: 'failed',
    findings: [{ check: 'language', count: 1, places: [] }, { check: 'alt', count: 30, places: [2, 5] }],
  });
  const strict = await run([{ operation: 'createAccessiblePdf', html: 'x', strict: true }], [refusal(422, 'lacks a title')]);
  assert.deepEqual(strict.requests[0].qs, { variant: 'ua-1', strict: 'true' });
  assert.equal(strict.failure.message, 'lacks a title');
});

test('a refusal of the gateway is its sentence, with what to do about it', async () => {
  const { failure } = await run([{ html: 'x' }], [refusal(401, '{"statusCode": 401, "message": "Access denied."}')]);
  assert.equal(failure.name, 'NodeApiError');
  assert.equal(failure.message, 'Access denied.');
  assert.equal(failure.httpCode, '401');
  assert.match(failure.description, /API Key/);
  assert.equal(failure.context.itemIndex, 0);
});

test('a refusal without a text still says something', async () => {
  const { failure } = await run([{ html: 'x' }], [refusal(502, '')]);
  assert.match(failure.message, /502/);
});

test('an empty document is not sent', async () => {
  const { requests, failure } = await run([{ html: ' ' }], [PDF]);
  assert.equal(requests.length, 0);
  assert.equal(failure.name, 'NodeOperationError');
  assert.match(failure.message, /'HTML' is empty/);
});

test('goes on with the other items when told to', async () => {
  const { output } = await run([{ html: '' }, { html: 'x' }], [PDF], { continueOnFail: true });
  assert.match(output[0].json.error, /empty/);
  assert.deepEqual(output[1].pairedItem, { item: 1 });
  assert.ok(output[1].binary.data);
});

test('sends again when the service is full, gives up after the retries, and does not wait for long', async () => {
  const full = refusal(503, 'full', { 'retry-after': '0' });
  assert.equal((await run([{ html: 'x' }], [full, full, PDF])).requests.length, 3);
  const { requests, failure } = await run([{ html: 'x' }], [full]);
  assert.equal(requests.length, 3);
  assert.equal(failure.httpCode, '503');
  assert.equal((await run([{ html: 'x' }], [refusal(429, 'later', { 'retry-after': '3600' })])).requests.length, 1);
});
