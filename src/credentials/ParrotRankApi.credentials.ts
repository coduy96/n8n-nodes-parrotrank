import type {
  IAuthenticateGeneric,
  ICredentialTestRequest,
  ICredentialType,
  INodeProperties,
} from '../types.js';

export interface ParrotRankApiCredentials {
  baseUrl: string;
  apiKey: string;
}

export class ParrotRankApi implements ICredentialType {
  name = 'parrotRankApi';
  displayName = 'ParrotRank API';
  documentationUrl = 'https://github.com/coduy96/n8n-nodes-parrotrank#readme';

  properties: INodeProperties[] = [
    {
      displayName: 'Base URL',
      name: 'baseUrl',
      type: 'string',
      default: 'https://parrotrank.com',
      required: true,
      description: 'Base URL of the ParrotRank API server',
    },
    {
      displayName: 'API Key',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      default: '',
      required: true,
      placeholder: 'pr_live_...',
      description: 'ParrotRank API key or OAuth 2.1 Bearer access token',
    },
  ];

  authenticate: IAuthenticateGeneric = {
    type: 'generic',
    properties: {
      headers: {
        Authorization: '=Bearer {{$credentials.apiKey}}',
      },
    },
  };

  test: ICredentialTestRequest = {
    request: {
      baseURL: '={{$credentials.baseUrl}}',
      url: '/api/me',
      method: 'GET',
    },
  };
}
