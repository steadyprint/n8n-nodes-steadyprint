import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class SteadyprintApi implements ICredentialType {
	name = 'steadyprintApi';

	displayName = 'Steadyprint API';

	icon: Icon = {
		light: 'file:../icons/steadyprint.svg',
		dark: 'file:../icons/steadyprint.dark.svg',
	};

	documentationUrl =
		'https://github.com/steadyprint/n8n-nodes-steadyprint?tab=readme-ov-file#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Your key from the <a href="https://developers.steadyprint.eu">developer portal</a>, under My account',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { 'X-Api-Key': '={{$credentials.apiKey}}' } },
	};

	/**
	 * Asks for a kind of PDF that does not exist. A wrong key is refused by the gateway with 401, as JSON. With
	 * a valid one the service refuses the request with 400, which makes no PDF and uses no render of the plan.
	 */
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.steadyprint.eu/v1',
			url: '/render',
			method: 'POST',
			qs: { variant: 'key-test' },
			headers: { 'Content-Type': 'text/html' },
			body: '<p>Key test</p>',
			ignoreHttpStatusErrors: true,
		},
		rules: [
			{
				type: 'responseSuccessBody',
				properties: {
					key: 'statusCode',
					value: 401,
					message: 'Steadyprint does not know this key. Copy it again from the developer portal.',
				},
			},
		],
	};
}
