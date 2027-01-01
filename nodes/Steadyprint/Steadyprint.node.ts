import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { form, render, type Document } from './api';
import { properties } from './description';

export class Steadyprint implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Steadyprint',
		name: 'steadyprint',
		icon: {
			light: 'file:../../icons/steadyprint.svg',
			dark: 'file:../../icons/steadyprint.dark.svg',
		},
		group: ['transform'],
		version: 1,
		subtitle:
			'={{ { createPdf: "Create PDF", createInvoice: "Create E-Invoice", createAccessiblePdf: "Create Accessible PDF" }[$parameter["operation"]] }}',
		description: 'Turn HTML into PDF, PDF/A, accessible PDF/UA and e-invoices',
		defaults: { name: 'Steadyprint' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'steadyprintApi', required: true }],
		properties,
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const { pdf, accessibility } = await render.call(this, await read.call(this, i), i);
				const field = this.getNodeParameter('binaryPropertyName', i) as string;
				const options = this.getNodeParameter('options', i) as IDataObject;
				const fileName = (options.fileName as string) || 'document.pdf';
				returnData.push({
					json: { fileName, fileSize: pdf.length, ...(accessibility && { accessibility }) },
					binary: {
						[field]: await this.helpers.prepareBinaryData(pdf, fileName, 'application/pdf'),
					},
					pairedItem: { item: i },
				});
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error, { itemIndex: i });
				}
				throw new NodeApiError(this.getNode(), error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

/** What the parameters of an item ask for, as a request. */
async function read(this: IExecuteFunctions, i: number): Promise<Document> {
	const operation = this.getNodeParameter('operation', i) as string;
	const html = await content.call(this, 'html', 'HTML', i);
	const page = { contentType: 'text/html; charset=utf-8', body: html };
	switch (operation) {
		case 'createPdf': {
			const [name, value] = (this.getNodeParameter('format', i) as string).split('=');
			return { qs: { [name]: value }, ...page };
		}
		case 'createAccessiblePdf': {
			const strict = this.getNodeParameter('strict', i) as boolean;
			const variant = this.getNodeParameter('standard', i) as string;
			return { qs: { variant, ...(strict && { strict: 'true' }) }, ...page };
		}
		case 'createInvoice': {
			const xml = await content.call(this, 'xml', 'XML', i);
			return { qs: { invoice: this.getNodeParameter('profile', i) as string }, ...form(html, xml) };
		}
		default:
			throw new NodeOperationError(this.getNode(), `There is no operation '${operation}'`, {
				itemIndex: i,
			});
	}
}

/** The bytes of a document that is a text or a file of the item. */
async function content(
	this: IExecuteFunctions,
	name: string,
	title: string,
	i: number,
): Promise<Buffer> {
	if (this.getNodeParameter(`${name}Source`, i) === 'file') {
		const field = this.getNodeParameter(`${name}BinaryPropertyName`, i) as string;
		return await this.helpers.getBinaryDataBuffer(i, field);
	}
	const text = this.getNodeParameter(name, i) as string;
	if (typeof text !== 'string' || !text.trim()) {
		throw new NodeOperationError(this.getNode(), `The parameter '${title}' is empty`, {
			description: `Write the ${title}, or use an expression that gives it. For a file, set '${title} Source' to 'File'.`,
			itemIndex: i,
		});
	}
	return Buffer.from(text, 'utf8');
}
